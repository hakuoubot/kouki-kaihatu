// 管理者だけが見られる「市や町に返す集計」の API
// 管理画面（/admin/）にログインした運営スタッフのうち、役割が管理者・オーナーの人だけ（server/staff.js）。
// どの画面でも、人数が5人未満の地区・時間帯の数字は出さない（だれか分かってしまわないように）。
const express = require('express');
const db = require('../db');
const stats = require('../stats');
const { QUESTIONS, ORDER, isActive } = require('../survey');

const router = express.Router();
const staff = require('../staff');
router.use(staff.need('stats')); // 運営スタッフ（管理者以上）だけ

// 期間（指定がなければ直近7日）。日付の形だけ受けつける
function range(q) {
  const ok = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
  const to = ok(q.to) ? q.to : stats.today();
  const from = ok(q.from) ? q.from : stats.ymd(stats.dayStart(to) - 6 * 86400000);
  if (stats.dayStart(from) > stats.dayStart(to)) return null;
  if ((stats.dayStart(to) - stats.dayStart(from)) / 86400000 > 366) return null;
  return { from, to };
}

// 学生の種類ごとに分ける（学年の番号は public/js/grades.js。人数が少ないので学年ではなく種類でまとめる。その他は分けない）
const Grades = require('../../public/js/grades.js');
const GRADES = { jh: '中学生', hs: '高校生', un: '大学生', vc: '専門学生', rn: '浪人生' };
const groupOf = (grade) => { const k = Grades.KIND_OF[grade]; return GRADES[k] ? k : null; };
const DOW = ['日', '月', '火', '水', '木', '金', '土'];

// 答えの数をまとめる。答えが5件未満か、答えた人が5人未満なら数字を出さない
// （週1回聞く質問は1人が何回も答えるので、件数だけでなく人数も見る）
const cell = (counts, people, MIN) => {
  const total = counts ? counts.reduce((x, y) => x + y, 0) : 0;
  return total >= MIN && people >= MIN ? { total, counts } : { total: null, counts: null };
};
// 近くの自習場所が閉まってから、この時刻までに家で勉強した人を数える（「この時間まで開けたら来るかもしれない人」の目安）
const NIGHT_END = 21;
// 平日（月〜金）1日あたりの勉強時間の区切り（分）。全国学力・学習状況調査の「平日の勉強時間」と同じ区切り。
// 会津若松市の教育行政推進プランは、中学3年生で「平日2時間以上」の割合を目標にしている
const DAY_BINS = [30, 60, 120, 180];
const DAY_LABELS = ['30分未満', '30分〜1時間', '1〜2時間', '2〜3時間', '3時間以上'];
const LONG_DAY = 120; // 「2時間以上」
const binOf = (m) => { let i = 0; while (i < DAY_BINS.length && m >= DAY_BINS[i]) i++; return i; };

async function summary(from, to) {
  const MIN = stats.MIN_PEOPLE;
  const days = Math.round((stats.dayStart(to) - stats.dayStart(from)) / 86400000) + 1;
  const weeks = Math.max(1, days / 7);
  const [areas] = await db.query(
    `SELECT a.area_code, a.area_name, a.is_target_area, f.facility_name, TIME_FORMAT(f.close_time, '%H:%i') AS close_time
       FROM area_table a LEFT JOIN facility_table f ON f.facility_id = a.nearest_facility_id ORDER BY a.area_code`);

  // 1人ずつの「勉強した日数と時間」（学生の種類・習慣を出すため。外には1人ずつの数字は出さない）
  const [users] = await db.query(
    `SELECT u.area_code, u.grade, s.user_id, COUNT(DISTINCT DATE(s.started_at)) AS days, SUM(s.study_minutes) AS m
       FROM study_session_table s JOIN user_table u USING (user_id)
      WHERE s.study_minutes > 0 AND s.started_at >= ? AND s.started_at < ? + INTERVAL 1 DAY
      GROUP BY u.area_code, u.grade, s.user_id`, [from, to]);
  // 平日に勉強した日の、1人ずつの1日あたり（期間全体と、週ごと・月ごと）。外には1人ずつの数字は出さない
  const [wdays] = await db.query(
    `SELECT s.user_id, DATE_FORMAT(s.started_at, '%Y-%m-%d') AS d, SUM(s.study_minutes) AS m
       FROM study_session_table s
      WHERE s.study_minutes > 0 AND s.started_at >= ? AND s.started_at < ? + INTERVAL 1 DAY
        AND DAYOFWEEK(s.started_at) BETWEEN 2 AND 6
      GROUP BY s.user_id, d`, [from, to]);
  // 変化は、9週までは週ごと（月曜はじまり）、それより長い期間は月ごとに見る
  const weekly = days <= 63;
  const bucketOf = (d) => {
    if (!weekly) return d.slice(0, 7);
    const t = stats.dayStart(d);
    return stats.ymd(t - ((new Date(t + 9 * 3600000).getUTCDay() + 6) % 7) * 86400000);
  };
  const buckets = []; // 期間の中に平日がある週（月）だけ
  for (let t = stats.dayStart(from); t <= stats.dayStart(to); t += 86400000) {
    const b = bucketOf(stats.ymd(t)), w = new Date(t + 9 * 3600000).getUTCDay();
    if (w >= 1 && w <= 5 && buckets[buckets.length - 1] !== b) buckets.push(b);
  }
  const wdOf = {}; // user_id → { m: 平日の合計, n: 平日に勉強した日数, b: { 週や月: { m, n } } }
  wdays.forEach((r) => {
    const w = (wdOf[r.user_id] ||= { m: 0, n: 0, b: {} }), m = Number(r.m), b = (w.b[bucketOf(r.d)] ||= { m: 0, n: 0 });
    w.m += m; w.n++; b.m += m; b.n++;
  });
  // 町ごと・学生の種類ごとに、人数・合計時間・週3日以上勉強した人数・平日1日あたりの区切りごとの人数を数える
  const grp = {};
  const add = (k, u) => {
    const g = (grp[k] ||= { people: 0, minutes: 0, habit: 0, wdPeople: 0, wd: Array(DAY_LABELS.length).fill(0), tr: {} });
    g.people++; g.minutes += Number(u.m); if (u.days / weeks >= 3) g.habit++;
    const w = wdOf[u.user_id];
    if (!w) return;
    g.wdPeople++; g.wd[binOf(w.m / w.n)]++;
    Object.entries(w.b).forEach(([bk, b]) => { const t = (g.tr[bk] ||= { people: 0, long: 0 }); t.people++; if (b.m / b.n >= LONG_DAY) t.long++; });
  };
  users.forEach((u) => {
    add(u.area_code, u); add('all', u);
    const g = groupOf(u.grade);
    if (g) { add(`${u.area_code}|${g}`, u); add(`all|${g}`, u); }
  });
  // day = 平日1日あたり（平日に勉強した人を、その人の平均で区切りに分けた人数）。longPct = 2時間以上の人の割合
  // trend = 週ごと（月ごと）の 2時間以上の人の割合。どれも5人未満なら出さない
  const study = (k) => {
    const g = grp[k];
    if (!g || g.people < MIN) return null;
    const pct = (a, b) => Math.round(a / b * 100);
    return {
      people: g.people, minutes: g.minutes, perWeek: Math.round(g.minutes / g.people / weeks), habitPct: pct(g.habit, g.people),
      day: g.wdPeople >= MIN ? { people: g.wdPeople, counts: g.wd, longPct: pct(g.wd[3] + g.wd[4], g.wdPeople) } : null,
      trend: buckets.map((b) => { const t = g.tr[b]; return t && t.people >= MIN ? pct(t.long, t.people) : null; }),
    };
  };
  // 5人未満の町は、町ごとには出さずに「その他の町（合計）」としてまとめる（合計も5人未満なら出さない）
  const hiddenCodes = new Set(areas.filter((a) => !study(a.area_code)).map((a) => a.area_code));
  users.forEach((u) => hiddenCodes.has(u.area_code) && add('rest', u));
  const studyRow = (k) => ({ all: study(k), grades: Object.fromEntries(Object.keys(GRADES).map((gr) => [gr, study(`${k}|${gr}`)])) });

  const [sums] = await db.query(
    `SELECT area_code, SUM(total_minutes) AS m, SUM(after_close_minutes) AS a FROM area_stat_table
      WHERE stat_date BETWEEN ? AND ? GROUP BY area_code`, [from, to]);
  const sumBy = Object.fromEntries(sums.map((r) => [r.area_code, r]));
  // 時間帯ごと（5人以上いた時間帯だけ）
  const [hours] = await db.query(
    `SELECT area_code, hour, SUM(total_minutes) AS m FROM area_stat_table
      WHERE stat_date BETWEEN ? AND ? AND is_public = TRUE GROUP BY area_code, hour`, [from, to]);
  const hourBy = {};
  hours.forEach((r) => ((hourBy[r.area_code] ||= Array(24).fill(null))[r.hour] = Number(r.m)));
  // 曜日×時間帯（5人以上いたマスだけを足す。曜日の数でならして「1日あたり」にする）
  const [wk] = await db.query(
    `SELECT DAYOFWEEK(stat_date) - 1 AS dow, hour, SUM(total_minutes) AS m, COUNT(DISTINCT stat_date) AS nd FROM area_stat_table
      WHERE stat_date BETWEEN ? AND ? AND is_public = TRUE GROUP BY dow, hour`, [from, to]);
  const weekday = DOW.map(() => Array(24).fill(null));
  wk.forEach((r) => (weekday[r.dow][r.hour] = Math.round(Number(r.m) / Number(r.nd))));

  // 近くの自習場所が閉まってから21時までに、家で勉強した人（町ごと。何日勉強しても1人）。21時以降まで開いている町は数えない
  const [nights] = await db.query(
    `SELECT u.area_code, COUNT(DISTINCT s.user_id) AS n
       FROM study_session_table s JOIN user_table u USING (user_id)
       JOIN area_table a ON a.area_code = u.area_code JOIN facility_table f ON f.facility_id = a.nearest_facility_id
      WHERE s.study_minutes > 0 AND s.started_at >= ? AND s.started_at < ? + INTERVAL 1 DAY
        AND f.close_time < ?
        AND s.started_at < DATE(s.started_at) + INTERVAL ? HOUR
        AND s.ended_at > DATE(s.started_at) + INTERVAL TIME_TO_SEC(f.close_time) SECOND
      GROUP BY u.area_code`, [from, to, `${NIGHT_END}:00:00`, NIGHT_END]);
  const nightBy = Object.fromEntries(nights.map((r) => [r.area_code, Number(r.n)]));
  const nightOf = (codes) => { const n = codes.reduce((s, c) => s + (nightBy[c] || 0), 0); return n >= MIN ? n : null; };

  // ワンタップ調査の答え（町ごと・学生の種類ごと。それぞれ5件以上のときだけ）
  const [ans] = await db.query(
    `SELECT a.area_code, u.grade, a.question_no, a.answer_no, COUNT(*) AS n
       FROM survey_answer_table a JOIN user_table u USING (user_id)
      WHERE a.answered_at >= ? AND a.answered_at < ? + INTERVAL 1 DAY
      GROUP BY a.area_code, u.grade, a.question_no, a.answer_no`, [from, to]);
  const raw = {}; // raw[q][key] = counts。key は 町コード / 町コード|種類 / all / all|種類
  // 会津地域全体（all）はどの質問も学生の種類で分ける。町ごとに種類で分けるのは byGrade の質問だけ
  const keysOf = (r, Q) => { const g = groupOf(r.grade); return [r.area_code, 'all', ...(g ? [`all|${g}`] : []), ...(Q.byGrade && g ? [`${r.area_code}|${g}`] : [])]; };
  ans.forEach((r) => {
    const Q = QUESTIONS[r.question_no];
    if (!Q) return;
    keysOf(r, Q).forEach((k) => { const c = ((raw[r.question_no] ||= {})[k] ||= Array(Q.options.length).fill(0)); c[r.answer_no - 1] += Number(r.n); });
  });
  // 答えた人（人数を数えるためだけに使う。外には出さない）
  const [who] = await db.query(
    `SELECT DISTINCT a.area_code, u.grade, a.question_no, a.user_id
       FROM survey_answer_table a JOIN user_table u USING (user_id)
      WHERE a.answered_at >= ? AND a.answered_at < ? + INTERVAL 1 DAY`, [from, to]);
  const ppl = {}; // ppl[q][key] = Set(user_id)
  const answered = {}; // どれかの質問に答えた人（町ごと・全体）
  who.forEach((r) => {
    const Q = QUESTIONS[r.question_no];
    if (!Q) return;
    keysOf(r, Q).forEach((k) => ((ppl[r.question_no] ||= {})[k] ||= new Set()).add(r.user_id));
    [r.area_code, 'all'].forEach((k) => (answered[k] ||= new Set()).add(r.user_id));
  });
  const answeredOf = (k) => { const n = answered[k]?.size || 0; return n >= MIN ? n : null; };
  const surveyRow = (q, k) => {
    const c = (key) => cell(raw[q]?.[key] || null, ppl[q]?.[key]?.size || 0, MIN);
    return { all: c(k), grades: QUESTIONS[q].byGrade || k === 'all' ? Object.fromEntries(Object.keys(GRADES).map((g) => [g, c(`${k}|${g}`)])) : null };
  };
  // 町ごとには出せなかった町の答えを合わせたもの（「その他の町（合計）」）
  const restSurvey = (q) => {
    const counts = Array(QUESTIONS[q].options.length).fill(0), people = new Set();
    areas.forEach((a) => {
      if (surveyRow(q, a.area_code).all.counts) return;
      (raw[q]?.[a.area_code] || []).forEach((n, i) => (counts[i] += n));
      ppl[q]?.[a.area_code]?.forEach((id) => people.add(id));
    });
    return { all: cell(counts, people.size, MIN), grades: null };
  };
  const questions = ORDER.filter(isActive).map((no) => {
    const { text, options, rank, theme, freq, byGrade, compare, use, ref } = QUESTIONS[no];
    return { no, text, options, rank, theme, freq, byGrade, compare: compare || null, use: use || null, ref: ref || null };
  });

  const list = areas.map((a) => {
    const st = studyRow(a.area_code), open = !!st.all, s = sumBy[a.area_code];
    const nightNa = !a.close_time || a.close_time >= `${NIGHT_END}:00`; // 近くの自習場所が21時以降まで開いている
    return {
      code: a.area_code, name: a.area_name, target: !!a.is_target_area, facility: a.facility_name, closeTime: a.close_time,
      open, people: open ? st.all.people : null,
      night: open && !nightNa ? nightOf([a.area_code]) : null, nightNa, answered: answeredOf(a.area_code),
      minutes: open && s ? Number(s.m) : open ? 0 : null,
      afterClose: open && s ? Number(s.a) : open ? 0 : null,
      hours: open ? hourBy[a.area_code] || Array(24).fill(null) : null,
      study: st,
      survey: Object.fromEntries(questions.map((q) => [q.no, surveyRow(q.no, a.area_code)])),
    };
  });
  return {
    from, to, days, minPeople: MIN, grades: GRADES, questions, areas: list, weekday, dow: DOW, nightEnd: NIGHT_END,
    dayBins: DAY_LABELS, longDay: LONG_DAY, trend: { unit: weekly ? 'week' : 'month', buckets },
    total: { study: studyRow('all'), night: nightOf(Object.keys(nightBy)), answered: answeredOf('all'), survey: Object.fromEntries(questions.map((q) => [q.no, surveyRow(q.no, 'all')])) },
    rest: {
      names: list.filter((a) => !a.open).map((a) => a.name), study: study('rest'), night: nightOf([...hiddenCodes]),
      survey: Object.fromEntries(questions.map((q) => [q.no, restSurvey(q.no)])),
    },
  };
}

// GET /api/admin/summary?from=YYYY-MM-DD&to=YYYY-MM-DD
router.get('/summary', async (req, res) => {
  const r = range(req.query);
  if (!r) return res.status(400).json({ error: '期間が正しくありません（1年以内）' });
  res.json(await summary(r.from, r.to));
});

// POST /api/admin/rebuild  {from, to}  集計を今すぐ作りなおす
router.post('/rebuild', async (req, res) => {
  const r = range(req.body || {});
  if (!r) return res.status(400).json({ error: '期間が正しくありません（1年以内）' });
  const rows = await stats.buildRange(r.from, r.to);
  res.json({ ok: true, rows });
});

// CSV（Excel で開けるように BOM つき UTF-8）
const csvCell = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
function sendCsv(res, name, header, rows) {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`);
  res.send('﻿' + [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n');
}

// GET /api/admin/area_stat.csv  地区×日×時間帯（5人以上の行だけ）
router.get('/area_stat.csv', async (req, res) => {
  const r = range(req.query);
  if (!r) return res.status(400).json({ error: '期間が正しくありません' });
  const [rows] = await db.query(
    `SELECT s.area_code, a.area_name, DATE_FORMAT(s.stat_date, '%Y-%m-%d') AS d, s.hour, s.user_count, s.total_minutes, s.after_close_minutes, s.answer_count
       FROM area_stat_table s JOIN area_table a USING (area_code)
      WHERE s.stat_date BETWEEN ? AND ? AND s.is_public = TRUE ORDER BY s.area_code, s.stat_date, s.hour`, [r.from, r.to]);
  sendCsv(res, `地区別_時間帯別_勉強時間_${r.from}_${r.to}.csv`,
    ['地区コード', '地区名', '日付', '時間帯(時)', '人数', '勉強時間(分)', '閉館後の勉強時間(分)', '調査の回答数'],
    rows.map((x) => [x.area_code, x.area_name, x.d, x.hour, x.user_count, x.total_minutes, x.after_close_minutes, x.answer_count]));
});

// GET /api/admin/study.csv  町×学生の種類の勉強時間と習慣（5人以上の行だけ）
router.get('/study.csv', async (req, res) => {
  const r = range(req.query);
  if (!r) return res.status(400).json({ error: '期間が正しくありません' });
  const s = await summary(r.from, r.to);
  const rows = [];
  const push = (code, name, label, v) => v && rows.push([code, name, label, v.people, v.minutes, v.perWeek, v.habitPct, v.day ? v.day.people : '', v.day ? v.day.longPct : '']);
  [...s.areas.map((a) => [a.code, a.name, a.study]), ['', '全体', s.total.study]].forEach(([code, name, st]) => {
    push(code, name, '全体', st.all);
    Object.entries(s.grades).forEach(([g, label]) => push(code, name, label, st.grades[g]));
  });
  sendCsv(res, `町別_学生の種類別_勉強時間_${r.from}_${r.to}.csv`,
    ['地区コード', '地区名', '区分', '勉強した人数', '勉強時間の合計(分)', '1人あたり1週間の勉強時間(分)', '週3日以上勉強した人の割合(%)',
      '平日に勉強した人数', '平日1日あたり2時間以上の人の割合(%)'], rows);
});

// GET /api/admin/survey.csv  町×学生の種類×質問×答え（回答5件以上だけ）
router.get('/survey.csv', async (req, res) => {
  const r = range(req.query);
  if (!r) return res.status(400).json({ error: '期間が正しくありません' });
  const s = await summary(r.from, r.to);
  const rows = [];
  const push = (code, name, label, q, v) => v.counts && v.counts.forEach((n, i) => rows.push(
    [code, name, label, q.rank, q.theme, q.no, q.text, q.options[i], n, v.total, Math.round(n / v.total * 1000) / 10, q.compare || '']));
  [...s.areas.map((a) => [a.code, a.name, a.survey]), ['', '全体', s.total.survey]].forEach(([code, name, sv]) => {
    s.questions.forEach((q) => {
      push(code, name, '全体', q, sv[q.no].all);
      if (sv[q.no].grades) Object.entries(s.grades).forEach(([g, label]) => push(code, name, label, q, sv[q.no].grades[g]));
    });
  });
  sendCsv(res, `町別_調査の答え_${r.from}_${r.to}.csv`,
    ['地区コード', '地区名', '区分', '順位', 'テーマ', '質問番号', '質問', '答え', '回答数', '回答数の合計', '割合(%)', 'くらべられる調査'], rows);
});

module.exports = { router };
