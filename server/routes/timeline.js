// 勉強の記録の「教科・内容」と、タイムライン（同じ目標の人・友だち）の API
//  POST /api/records/:id/subject   {subject, memo}  自分の記録に教科と内容をつける（勉強おわりの画面から）
//  GET  /api/timeline?kind=goal&goal=ID   同じ目標の人の記録（goal なしなら、自分の目標のどれかが同じ人ぜんぶ）
//  GET  /api/timeline?kind=friends        友だちの記録
//  POST /api/timeline/:id/cheer           記録に「がんばれ」（もう一度押すと取り消し）
// タイムラインに出るのは、この7日間の、本人が「タイムラインに出す」にしている記録だけ。
// ブロックした人・された人の記録は出ない。住んでいる市町村は出さない。教科と内容は市町への集計には使わない。
const express = require('express');
const db = require('../db');
const avatarLib = require('../avatar');
const fr = require('../friends');
const { mask } = require('../filter');
const Subjects = require('../../public/js/subjects.js');

const router = express.Router();
const need = (req, res, next) => (req.session.userId ? next() : res.status(401).json({ error: 'ログインしていません' }));
const DAYS = 7, LIMIT = 40;

// 教科は選択肢のどれか（なしもOK）、内容は20文字まで・連絡先とNGワードは＊＊＊に
function clean(body) {
  const subject = body?.subject ? String(body.subject) : null;
  if (subject && !Subjects.LIST.includes(subject)) return null;
  const memo = mask(String(body?.memo || '').slice(0, Subjects.MEMO_MAX)).slice(0, Subjects.MEMO_MAX) || null;
  return { subject, memo };
}
async function setSubject(userId, sessionId, body) {
  const v = clean(body);
  if (!v) return null;
  const [r] = await db.query('UPDATE study_session_table SET subject = ?, memo = ? WHERE session_id = ? AND user_id = ?',
    [v.subject, v.memo, sessionId, userId]);
  return r.affectedRows ? v : null;
}

// 勉強おわり：記録に残すか。残すなら時間（へらすだけ）・教科・内容・タイムラインに出すか
//  POST /api/records/:id/finish  {keep:false}  → 記録を消し、もらったチケットももどす
//                                {keep:true, minutes, subject, memo, share}
// 直せるのは、終わってから2時間以内の自分の記録だけ
const TICKET_MIN = 30;
router.post('/records/:id/finish', need, async (req, res) => {
  const uid = req.session.userId, sid = Number(req.params.id), b = req.body || {};
  const [[rec]] = await db.query(
    `SELECT session_id, study_minutes AS minutes, tickets_earned AS tickets FROM study_session_table
      WHERE session_id = ? AND user_id = ? AND ended_at IS NOT NULL AND ended_at >= NOW() - INTERVAL 2 HOUR`, [sid, uid]);
  if (!rec) return res.status(404).json({ error: '記録が見つかりません（終わってから時間がたっています）' });
  const giveBack = async (n) => {
    if (n) await db.query('UPDATE wallet_table SET ticket_count = GREATEST(0, CAST(ticket_count AS SIGNED) + ?) WHERE user_id = ?', [n, uid]);
  };
  if (!b.keep) {
    await db.query('DELETE FROM cheer_table WHERE session_id = ?', [sid]);
    await db.query('DELETE FROM study_session_table WHERE session_id = ?', [sid]);
    await giveBack(-rec.tickets);
    return res.json({ kept: false, tickets: 0 });
  }
  const v = clean(b);
  if (!v) return res.status(400).json({ error: '教科がちがいます' });
  let minutes = Math.floor(Number(b.minutes));
  if (!Number.isFinite(minutes)) minutes = rec.minutes;
  minutes = Math.max(1, Math.min(rec.minutes, minutes)); // 時間はへらすだけ（ふやせない）
  const tickets = Math.min(rec.tickets, Math.floor(minutes / TICKET_MIN));
  await db.query('UPDATE study_session_table SET study_minutes = ?, tickets_earned = ?, subject = ?, memo = ?, is_shared = ? WHERE session_id = ?',
    [minutes, tickets, v.subject, v.memo, b.share ? 1 : 0, sid]);
  await giveBack(tickets - rec.tickets);
  res.json({ kept: true, minutes, tickets, shared: !!b.share, ...v });
});

// タイムラインから自分の投稿を消す（勉強の記録そのものは残す。がんばれも消す）
router.post('/records/:id/unshare', need, async (req, res) => {
  const uid = req.session.userId, sid = Number(req.params.id);
  const [r] = await db.query('UPDATE study_session_table SET is_shared = FALSE WHERE session_id = ? AND user_id = ?', [sid, uid]);
  if (!r.affectedRows) return res.status(404).json({ error: '記録が見つかりません' });
  await db.query('DELETE FROM cheer_table WHERE session_id = ?', [sid]);
  res.json({ ok: true });
});

router.post('/records/:id/subject', need, async (req, res) => {
  const v = await setSubject(req.session.userId, Number(req.params.id), req.body);
  if (!v) return res.status(400).json({ error: '記録が見つからないか、教科がちがいます' });
  res.json(v);
});

// 見てよい記録の条件（? は順に: 自分, 自分）。タイムラインに出すかは記録ごと（勉強おわりの画面でえらぶ）
const VISIBLE = `s.is_shared = TRUE AND u.is_deleted = FALSE AND s.study_minutes > 0
  AND s.started_at >= NOW() - INTERVAL ${DAYS} DAY
  AND NOT EXISTS (SELECT 1 FROM block_table b WHERE (b.blocker_user_id = ? AND b.blocked_user_id = s.user_id)
                                                 OR (b.blocker_user_id = s.user_id AND b.blocked_user_id = ?))`;

async function myGoals(uid) {
  const [rows] = await db.query(
    `SELECT g.goal_id AS id, g.goal_name AS name FROM user_goal_table ug JOIN goal_table g USING (goal_id)
      WHERE ug.user_id = ? ORDER BY g.sort_order, g.goal_id`, [uid]);
  return rows;
}

router.get('/timeline', need, async (req, res) => {
  const uid = req.session.userId;
  const kind = req.query.kind === 'friends' ? 'friends' : 'goal';
  const goals = await myGoals(uid);
  let who, whoParams, noFriends = false;
  if (kind === 'friends') {
    const ids = await fr.friendIds(uid);
    // 友だちがいなくても、自分の記録は出す
    if (ids.length) { who = 's.user_id IN (?)'; whoParams = [ids]; } else { who = 'FALSE'; whoParams = []; noFriends = true; }
  } else {
    let gids = goals.map((g) => g.id);
    const one = Number(req.query.goal);
    if (one) gids = gids.filter((g) => g === one);
    if (gids.length) { who = 's.user_id IN (SELECT user_id FROM user_goal_table WHERE goal_id IN (?))'; whoParams = [gids]; }
    else { who = 'FALSE'; whoParams = []; }
  }
  const [rows] = await db.query(
    `SELECT s.session_id AS id, s.user_id AS userId, u.nickname, s.study_minutes AS minutes, s.subject, s.memo, DATE_FORMAT(COALESCE(s.ended_at, s.started_at), '%Y-%m-%d %H:%i') AS at
       FROM study_session_table s JOIN user_table u USING (user_id)
      WHERE ${VISIBLE} AND (${who} OR s.user_id = ?)
      ORDER BY s.started_at DESC LIMIT ${LIMIT}`, [uid, uid, ...whoParams, uid]); // 自分の記録も出す
  if (!rows.length) return res.json({ kind, goals, items: [], noFriends });

  const sids = rows.map((r) => r.id), users = [...new Set(rows.map((r) => r.userId))];
  const [cheers] = await db.query(
    `SELECT session_id AS id, COUNT(*) AS n, SUM(from_user_id = ?) AS mine FROM cheer_table WHERE session_id IN (?) GROUP BY session_id`,
    [uid, sids]);
  const ch = new Map(cheers.map((c) => [c.id, c]));
  // 同じ目標のタグ（自分の目標と重なっているもの）
  const tags = new Map();
  if (goals.length) {
    const [ug] = await db.query('SELECT user_id, goal_id FROM user_goal_table WHERE user_id IN (?) AND goal_id IN (?)',
      [users, goals.map((g) => g.id)]);
    const name = new Map(goals.map((g) => [g.id, g.name]));
    const one = Number(req.query.goal);
    for (const r of ug) {
      if (kind === 'goal' && one && r.goal_id !== one) continue;
      if (!tags.has(r.user_id)) tags.set(r.user_id, []);
      tags.get(r.user_id).push(name.get(r.goal_id));
    }
  }
  const avs = await avatarLib.loadMany(users);
  res.json({
    kind, goals,
    items: rows.map((r) => ({
      ...r, mine: r.userId === uid, avatar: avs.get(r.userId) || null, goals: (tags.get(r.userId) || []).slice(0, 2),
      cheers: Number(ch.get(r.id)?.n || 0), cheered: Number(ch.get(r.id)?.mine || 0) > 0,
    })),
  });
});

// がんばれ: 見えている記録（友だちか、目標が1つでも同じ人）にだけ送れる
router.post('/timeline/:id/cheer', need, async (req, res) => {
  const uid = req.session.userId, sid = Number(req.params.id);
  const ids = await fr.friendIds(uid);
  const [[row]] = await db.query(
    `SELECT s.session_id FROM study_session_table s JOIN user_table u USING (user_id)
      WHERE s.session_id = ? AND s.user_id <> ? AND ${VISIBLE}
        AND (s.user_id IN (?) OR EXISTS (SELECT 1 FROM user_goal_table a JOIN user_goal_table b USING (goal_id)
                                          WHERE a.user_id = ? AND b.user_id = s.user_id))`,
    [sid, uid, uid, uid, ids.length ? ids : [0], uid]); // 自分の記録には送れない
  if (!row) return res.status(404).json({ error: 'その記録は見られません' });
  const [[had]] = await db.query('SELECT cheer_id FROM cheer_table WHERE from_user_id = ? AND session_id = ?', [uid, sid]);
  if (had) await db.query('DELETE FROM cheer_table WHERE cheer_id = ?', [had.cheer_id]);
  else await db.query('INSERT INTO cheer_table (from_user_id, session_id) VALUES (?, ?)', [uid, sid]);
  const [[c]] = await db.query('SELECT COUNT(*) AS n FROM cheer_table WHERE session_id = ?', [sid]);
  res.json({ cheered: !had, cheers: Number(c.n) });
});

module.exports = router;
module.exports.setSubject = setSubject;
