// 地区の陣取りマップの API
// 今週（月曜0時から）の勉強時間を、住んでいる地区ごとに合計する。
// 参加者が5人未満の地区は、だれか分かってしまわないように数字を出さない。
const express = require('express');
const db = require('../db');
const { QUESTIONS } = require('../survey');

const router = express.Router();
const MIN_PEOPLE = 5;

router.get('/map', async (req, res) => {
  if (!req.session.userId) return res.status(401).json({ error: 'ログインしていません' });
  const weekStart = `DATE_SUB(CURDATE(), INTERVAL WEEKDAY(CURDATE()) DAY)`;
  const [areas] = await db.query(
    `SELECT a.area_code, a.area_name,
            COUNT(DISTINCT s.user_id) AS people, COALESCE(SUM(s.study_minutes), 0) AS minutes
       FROM area_table a
       LEFT JOIN user_table u ON u.area_code = a.area_code
       LEFT JOIN study_session_table s ON s.user_id = u.user_id AND s.started_at >= ${weekStart} AND s.study_minutes > 0
      GROUP BY a.area_code, a.area_name ORDER BY a.area_code`);
  // いちばん勉強されている時間帯（開始時刻の「時」で数える）
  const [hours] = await db.query(
    `SELECT u.area_code, HOUR(s.started_at) AS h, SUM(s.study_minutes) AS m
       FROM study_session_table s JOIN user_table u USING (user_id)
      WHERE s.started_at >= ${weekStart} AND s.study_minutes > 0
      GROUP BY u.area_code, h ORDER BY m DESC`);
  const topHour = {};
  hours.forEach((r) => { if (topHour[r.area_code] == null) topHour[r.area_code] = r.h; });
  // 家で勉強する理由（質問1）の1位。回答が5件以上の地区だけ
  const [why] = await db.query(
    `SELECT area_code, answer_no, COUNT(*) AS n, SUM(COUNT(*)) OVER (PARTITION BY area_code) AS total
       FROM survey_answer_table WHERE question_no = 1 AND answered_at >= ${weekStart}
      GROUP BY area_code, answer_no ORDER BY n DESC`);
  const topWhy = {};
  why.forEach((r) => { if (topWhy[r.area_code] == null && r.total >= MIN_PEOPLE) topWhy[r.area_code] = QUESTIONS[1].options[r.answer_no - 1]; });
  const [[me]] = await db.query('SELECT area_code FROM user_table WHERE user_id = ?', [req.session.userId]);
  const [[mine]] = await db.query(
    `SELECT COALESCE(SUM(study_minutes), 0) AS m FROM study_session_table WHERE user_id = ? AND started_at >= ${weekStart}`, [req.session.userId]);
  res.json({
    myArea: me?.area_code || null,
    myMinutes: Number(mine.m),
    minPeople: MIN_PEOPLE,
    areas: areas.map((a) => {
      const open = a.people >= MIN_PEOPLE;
      return { code: a.area_code, name: a.area_name, open,
        people: open ? a.people : null, minutes: open ? Number(a.minutes) : null, topHour: open ? topHour[a.area_code] ?? null : null, topWhy: open ? topWhy[a.area_code] || null : null };
    }),
  });
});

// 月ごとの地区ランキング（記録 →「町の順位」）
// 町の大きさがちがうので、合計ではなく「1人あたりの勉強時間」（町の合計 ÷ その月に勉強した人数）でくらべる。
// 勉強した人が5人未満の町は、順位も数字も出さない（だれか分かってしまうので）。個人の名前や順位は出さない。
//   GET /api/ranking?month=YYYY-MM   なければ今月。先月までは「確定」
const pad2 = (n) => String(n).padStart(2, '0');
function monthOf(q) {
  const now = new Date(Date.now() + 9 * 3600000); // 日本時間
  const cur = `${now.getUTCFullYear()}-${pad2(now.getUTCMonth() + 1)}`;
  const m = /^(\d{4})-(\d{2})$/.exec(String(q || ''));
  const month = m && Number(m[2]) >= 1 && Number(m[2]) <= 12 && `${m[1]}-${m[2]}` <= cur ? `${m[1]}-${m[2]}` : cur;
  const [y, mo] = month.split('-').map(Number);
  const next = mo === 12 ? `${y + 1}-01` : `${y}-${pad2(mo + 1)}`;
  const prev = mo === 1 ? `${y - 1}-12` : `${y}-${pad2(mo - 1)}`;
  return { month, from: `${month}-01`, to: `${next}-01`, prev, next: month < cur ? next : null, final: month < cur, label: `${y}年${mo}月` };
}
async function ranking(q, userId) {
  const M = monthOf(q);
  const [rows] = await db.query(
    `SELECT a.area_code, a.area_name, COUNT(DISTINCT s.user_id) AS people, COALESCE(SUM(s.study_minutes), 0) AS minutes
       FROM area_table a
       LEFT JOIN user_table u ON u.area_code = a.area_code
       LEFT JOIN study_session_table s ON s.user_id = u.user_id AND s.study_minutes > 0 AND s.started_at >= ? AND s.started_at < ?
      GROUP BY a.area_code, a.area_name`, [M.from, M.to]);
  const open = rows.filter((r) => r.people >= MIN_PEOPLE)
    .map((r) => ({ code: r.area_code, name: r.area_name, people: Number(r.people), minutes: Number(r.minutes), perPerson: Math.round(Number(r.minutes) / Number(r.people)) }))
    .sort((a, b) => b.perPerson - a.perPerson || b.minutes - a.minutes || a.code.localeCompare(b.code));
  // 同じ「1人あたり」なら同じ順位
  open.forEach((r, i) => { r.rank = i && r.perPerson === open[i - 1].perPerson ? open[i - 1].rank : i + 1; });
  const hidden = rows.filter((r) => r.people > 0 && r.people < MIN_PEOPLE).map((r) => ({ code: r.area_code, name: r.area_name })).sort((a, b) => a.code.localeCompare(b.code));
  const [[me]] = userId ? await db.query('SELECT area_code FROM user_table WHERE user_id = ?', [userId]) : [[null]];
  const myArea = me?.area_code || null;
  const myName = (rows.find((r) => r.area_code === myArea) || {}).area_name || null;
  const i = open.findIndex((r) => r.code === myArea);
  let mine = { code: myArea, name: myName, ranked: false };
  if (i >= 0) {
    // 1つ上の順位の町まで、1人あたりあと何分か（いちばん上なら null）
    const above = open.slice(0, i).reverse().find((r) => r.perPerson > open[i].perPerson);
    mine = { code: myArea, name: myName, ranked: true, rank: open[i].rank, of: open.length, gap: above ? above.perPerson - open[i].perPerson + 1 : null, aboveName: above ? above.name : null };
  }
  return { ...M, minPeople: MIN_PEOPLE, ranked: open, hidden, mine };
}
router.get('/ranking', async (req, res) => {
  if (!req.session.userId) return res.status(401).json({ error: 'ログインしていません' });
  res.json(await ranking(req.query.month, req.session.userId));
});

module.exports = router;
module.exports.ranking = ranking;
