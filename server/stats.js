// 市や町に返す集計（area_stat_table）をつくる
// 1日ぶんを「地区 × 時間帯(0〜23時)」にまとめる。だれが勉強したかは残さない。
//   user_count      その時間帯に勉強した人数
//   total_minutes   勉強時間の合計（座って画面を開いていた時間。記録の study_minutes を時間帯に割りふる）
//   after_close_minutes  その地区の自習場所（area_table.nearest_facility_id）が閉まったあとの勉強時間
//   answer_count    その時間帯に答えたワンタップ調査の数
//   is_public       人数が5人未満なら FALSE（市や町にも出さない）
// サーバーを起動したときと、1時間ごとに「きのう」と「きょう」を作りなおす。
const db = require('./db');

const MIN_PEOPLE = 5;
const JST = 9 * 3600000;
const pad = (n) => String(n).padStart(2, '0');
// 'YYYY-MM-DD' の日本時間0時（ミリ秒）
const dayStart = (date) => Date.parse(date + 'T00:00:00+09:00');
const ymd = (ms) => new Date(ms + JST).toISOString().slice(0, 10);
const toMs = (v) => (v instanceof Date ? v.getTime() : Date.parse(String(v).replace(' ', 'T') + '+09:00'));

async function buildDay(date) {
  const d0 = dayStart(date), d1 = d0 + 86400000;
  const [sessions] = await db.query(
    `SELECT s.user_id, u.area_code, s.started_at, s.ended_at, s.study_minutes, f.close_time
       FROM study_session_table s
       JOIN user_table u USING (user_id)
       LEFT JOIN area_table a ON a.area_code = u.area_code
       LEFT JOIN facility_table f ON f.facility_id = a.nearest_facility_id
      WHERE s.ended_at IS NOT NULL AND s.study_minutes > 0 AND s.started_at < ? AND s.ended_at > ?`,
    [new Date(d1), new Date(d0)]);
  const [answers] = await db.query(
    'SELECT area_code, HOUR(answered_at) AS h, COUNT(*) AS n FROM survey_answer_table WHERE answered_at >= ? AND answered_at < ? GROUP BY area_code, h',
    [new Date(d0), new Date(d1)]);

  const cells = new Map(); // `${area}|${hour}` -> {users:Set, minutes, after}
  const cell = (area, h) => {
    const k = area + '|' + h;
    if (!cells.has(k)) cells.set(k, { area, h, users: new Set(), minutes: 0, after: 0, answers: 0 });
    return cells.get(k);
  };
  for (const s of sessions) {
    const st = toMs(s.started_at), en = toMs(s.ended_at);
    const wall = Math.max(1, (en - st) / 60000);
    const k = Math.min(1, s.study_minutes / wall); // 離席していた分を、時間帯にならして引く
    const close = s.close_time ? d0 + (Number(String(s.close_time).slice(0, 2)) * 60 + Number(String(s.close_time).slice(3, 5))) * 60000 : null;
    for (let h = 0; h < 24; h++) {
      const a = Math.max(st, d0 + h * 3600000), b = Math.min(en, d0 + (h + 1) * 3600000);
      if (b <= a) continue;
      const c = cell(s.area_code, h);
      c.users.add(s.user_id);
      c.minutes += (b - a) / 60000 * k;
      if (close != null) { const a2 = Math.max(a, close); if (b > a2) c.after += (b - a2) / 60000 * k; }
    }
  }
  answers.forEach((r) => (cell(r.area_code, r.h).answers += Number(r.n)));

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query('DELETE FROM area_stat_table WHERE stat_date = ?', [date]);
    const rows = [...cells.values()].map((c) => [c.area, date, c.h, c.users.size, Math.round(c.minutes), Math.round(c.after), c.answers, c.users.size >= MIN_PEOPLE]);
    if (rows.length) {
      await conn.query(
        `INSERT INTO area_stat_table (area_code, stat_date, hour, user_count, total_minutes, after_close_minutes, answer_count, is_public) VALUES ?`, [rows]);
    }
    await conn.commit();
    return rows.length;
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
}

// from〜to（'YYYY-MM-DD'）を1日ずつ作りなおす
async function buildRange(from, to) {
  let n = 0;
  for (let t = dayStart(from); t <= dayStart(to); t += 86400000) n += await buildDay(ymd(t));
  return n;
}
const today = () => ymd(Date.now());
const yesterday = () => ymd(Date.now() - 86400000);

function startSchedule() {
  const run = () => buildRange(yesterday(), today()).catch((e) => console.error('集計エラー:', e.message));
  run();
  setInterval(run, 3600000);
}

module.exports = { buildDay, buildRange, startSchedule, MIN_PEOPLE, today, ymd, dayStart, pad };
