// 管理者だけが見られる「市や町に返す集計」の API
// 管理者は .env の ADMIN_USERNAMES に書いたユーザー名（カンマ区切り）。
// どの画面でも、人数が5人未満の地区・時間帯の数字は出さない（だれか分かってしまわないように）。
const express = require('express');
const db = require('../db');
const stats = require('../stats');
const { QUESTIONS } = require('../survey');

const router = express.Router();
const admins = () => new Set((process.env.ADMIN_USERNAMES || '').split(',').map((s) => s.trim()).filter(Boolean));

async function isAdmin(userId) {
  if (!userId) return false;
  const [[u]] = await db.query('SELECT username FROM user_table WHERE user_id = ? AND is_deleted = FALSE', [userId]);
  return !!u && admins().has(u.username);
}
router.use('/admin', async (req, res, next) => {
  if (!(await isAdmin(req.session.userId))) return res.status(403).json({ error: '管理者だけが見られます' });
  next();
});

// 期間（指定がなければ直近7日）。日付の形だけ受けつける
function range(q) {
  const ok = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
  const to = ok(q.to) ? q.to : stats.today();
  const from = ok(q.from) ? q.from : stats.ymd(stats.dayStart(to) - 6 * 86400000);
  if (stats.dayStart(from) > stats.dayStart(to)) return null;
  if ((stats.dayStart(to) - stats.dayStart(from)) / 86400000 > 366) return null;
  return { from, to };
}

async function summary(from, to) {
  const MIN = stats.MIN_PEOPLE;
  const [areas] = await db.query(
    `SELECT a.area_code, a.area_name, a.is_target_area, f.facility_name, TIME_FORMAT(f.close_time, '%H:%i') AS close_time
       FROM area_table a LEFT JOIN facility_table f ON f.facility_id = a.nearest_facility_id ORDER BY a.area_code`);
  // 期間中に勉強した人数（ちがう人の数）
  const [people] = await db.query(
    `SELECT u.area_code, COUNT(DISTINCT s.user_id) AS n FROM study_session_table s JOIN user_table u USING (user_id)
      WHERE s.study_minutes > 0 AND s.started_at >= ? AND s.started_at < ? + INTERVAL 1 DAY GROUP BY u.area_code`, [from, to]);
  const peopleBy = Object.fromEntries(people.map((r) => [r.area_code, Number(r.n)]));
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
  // ワンタップ調査の答え（地区ごとに5件以上のときだけ）
  const [ans] = await db.query(
    `SELECT area_code, question_no, answer_no, COUNT(*) AS n FROM survey_answer_table
      WHERE answered_at >= ? AND answered_at < ? + INTERVAL 1 DAY GROUP BY area_code, question_no, answer_no`, [from, to]);
  const ansBy = {};
  ans.forEach((r) => { const q = ((ansBy[r.area_code] ||= {})[r.question_no] ||= Array(QUESTIONS[r.question_no].options.length).fill(0)); q[r.answer_no - 1] = Number(r.n); });

  const list = areas.map((a) => {
    const n = peopleBy[a.area_code] || 0, open = n >= MIN, s = sumBy[a.area_code];
    const survey = {};
    for (const q of Object.keys(QUESTIONS)) {
      const counts = ansBy[a.area_code]?.[q] || null, total = counts ? counts.reduce((x, y) => x + y, 0) : 0;
      survey[q] = total >= MIN ? { total, counts } : { total: null, counts: null };
    }
    return {
      code: a.area_code, name: a.area_name, target: !!a.is_target_area, facility: a.facility_name, closeTime: a.close_time,
      open, people: open ? n : null,
      minutes: open && s ? Number(s.m) : open ? 0 : null,
      afterClose: open && s ? Number(s.a) : open ? 0 : null,
      hours: open ? hourBy[a.area_code] || Array(24).fill(null) : null,
      survey,
    };
  });
  return { from, to, minPeople: MIN, questions: QUESTIONS, areas: list };
}

// GET /api/admin/summary?from=YYYY-MM-DD&to=YYYY-MM-DD
router.get('/admin/summary', async (req, res) => {
  const r = range(req.query);
  if (!r) return res.status(400).json({ error: '期間が正しくありません（1年以内）' });
  res.json(await summary(r.from, r.to));
});

// POST /api/admin/rebuild  {from, to}  集計を今すぐ作りなおす
router.post('/admin/rebuild', async (req, res) => {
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
router.get('/admin/area_stat.csv', async (req, res) => {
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

// GET /api/admin/survey.csv  地区×質問×答え（回答5件以上の地区・質問だけ）
router.get('/admin/survey.csv', async (req, res) => {
  const r = range(req.query);
  if (!r) return res.status(400).json({ error: '期間が正しくありません' });
  const s = await summary(r.from, r.to);
  const rows = [];
  s.areas.forEach((a) => Object.entries(a.survey).forEach(([q, v]) => {
    if (!v.counts) return;
    v.counts.forEach((n, i) => rows.push([a.code, a.name, q, QUESTIONS[q].text, QUESTIONS[q].options[i], n, v.total, Math.round(n / v.total * 1000) / 10]));
  }));
  sendCsv(res, `地区別_調査の答え_${r.from}_${r.to}.csv`, ['地区コード', '地区名', '質問番号', '質問', '答え', '回答数', '地区の回答数', '割合(%)'], rows);
});

module.exports = { router, isAdmin };
