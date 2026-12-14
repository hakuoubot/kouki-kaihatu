// プロフィールの丸アイコン（キャラの顔 / なし / 写真）の API
//  POST /api/me/icon              {type: 'chara'|'none'|'photo', image?: 'data:image/jpeg;base64,...'}  自分のアイコンをかえる
//  GET  /api/icon/:userId?v=...   写真（ログインしている人だけ。写真にしていなければ 404）
//  POST /api/icon/:userId/report  {detail?}  写真を通報する（ちがう3人から通報されたら自動ではずす）
//  GET  /api/admin/icons          管理者: 通報された写真の一覧
//  POST /api/admin/icons/:userId/remove | /ok  管理者: 写真を消す / 問題なし
const express = require('express');
const db = require('../db');
const icon = require('../icon');
const staff = require('../staff');
const { mask } = require('../filter');

const router = express.Router();
const adminRouter = express.Router(); // 管理画面（運営スタッフ）用。/api/admin に置く
const need = (req, res, next) => (req.session.userId ? next() : res.status(401).json({ error: 'ログインしていません' }));
const wrap = (fn) => async (req, res) => {
  try { await fn(req, res); } catch (e) { if (!e.status) console.error(e); res.status(e.status || 500).json({ error: e.status ? e.message : 'エラーが起きました' }); }
};
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const lastChange = new Map(); // userId -> 時刻（写真を何度も送れないように、10秒に1回まで）

router.post('/me/icon', need, express.json({ limit: '200kb' }), wrap(async (req, res) => {
  const uid = req.session.userId;
  const type = icon.TYPES.indexOf(String((req.body || {}).type));
  if (type < 0) throw bad('えらべないアイコンです');
  if (type === 2) {
    if (Date.now() - (lastChange.get(uid) || 0) < 10000) throw bad('少し待ってからもう一度えらんでください', 429);
    const buf = icon.parseJpeg(req.body.image);
    if (!buf) throw bad('写真を読みこめませんでした。べつの写真をえらんでください');
    lastChange.set(uid, Date.now());
    await db.query('REPLACE INTO user_icon_table (user_id, image, created_at) VALUES (?, ?, NOW())', [uid, buf]);
  } else {
    await db.query('DELETE FROM user_icon_table WHERE user_id = ?', [uid]);
  }
  await db.query('UPDATE user_table SET icon_type = ? WHERE user_id = ?', [type, uid]);
  res.json({ icon: (await icon.loadMany([uid])).get(uid) });
}));

router.get('/icon/:id', need, wrap(async (req, res) => {
  const [[r]] = await db.query(
    `SELECT i.image FROM user_icon_table i JOIN user_table u USING (user_id)
      WHERE i.user_id = ? AND u.icon_type = 2 AND u.is_deleted = FALSE`, [Number(req.params.id) || 0]);
  if (!r) throw bad('写真がありません', 404);
  res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=604800', 'X-Content-Type-Options': 'nosniff' });
  res.send(r.image);
}));

router.post('/icon/:id/report', need, wrap(async (req, res) => {
  const me = req.session.userId, to = Number(req.params.id) || 0;
  if (to === me) throw bad('自分の写真は通報できません');
  const [[p]] = await db.query(
    'SELECT i.created_at FROM user_icon_table i JOIN user_table u USING (user_id) WHERE i.user_id = ? AND u.icon_type = 2', [to]);
  if (!p) return res.json({ ok: true }); // もう写真ではない
  const detail = mask(String((req.body || {}).detail || '').trim().slice(0, 100)) || null;
  // 同じ写真への通報は1人1回まで（写真をかえたら数えなおし）
  const [[dup]] = await db.query(
    `SELECT 1 AS x FROM report_table WHERE reporter_user_id = ? AND target_user_id = ? AND reason = ? AND created_at >= ? LIMIT 1`,
    [me, to, icon.REPORT_REASON, p.created_at]);
  if (!dup) {
    await db.query(
      `INSERT INTO report_table (reporter_user_id, target_user_id, room_id, reason, detail, also_blocked, status)
       VALUES (?, ?, NULL, ?, ?, FALSE, 1)`, [me, to, icon.REPORT_REASON, detail]);
  }
  const [[n]] = await db.query(
    `SELECT COUNT(DISTINCT reporter_user_id) AS n FROM report_table
      WHERE target_user_id = ? AND reason = ? AND status = 1 AND created_at >= ?`, [to, icon.REPORT_REASON, p.created_at]);
  if (Number(n.n) >= icon.AUTO_REMOVE) await icon.removePhoto(to);
  res.json({ ok: true });
}));

adminRouter.get('/icons', staff.need('moderation'), wrap(async (req, res) => {
  const [rows] = await db.query(
    `SELECT r.target_user_id AS userId, u.nickname, u.username, UNIX_TIMESTAMP(i.created_at) AS v, u.icon_type,
            COUNT(DISTINCT r.reporter_user_id) AS reporters, MAX(r.created_at) AS lastAt,
            SUBSTRING_INDEX(GROUP_CONCAT(r.detail ORDER BY r.report_id DESC SEPARATOR '\n'), '\n', 5) AS details
       FROM report_table r JOIN user_table u ON u.user_id = r.target_user_id
       LEFT JOIN user_icon_table i ON i.user_id = r.target_user_id
      WHERE r.reason = ? AND r.status = 1 GROUP BY r.target_user_id ORDER BY lastAt DESC LIMIT 100`, [icon.REPORT_REASON]);
  res.json(rows.map((r) => ({ userId: r.userId, nickname: r.nickname, username: r.username, reporters: Number(r.reporters),
    lastAt: r.lastAt, details: (r.details || '').split('\n').filter(Boolean), photo: r.icon_type === 2 && r.v ? Number(r.v) : null })));
}));
// 管理画面で写真を見る（運営スタッフはアプリにログインしていないので、こちらから）
adminRouter.get('/icons/:id/photo', staff.need('moderation'), wrap(async (req, res) => {
  const [[r]] = await db.query('SELECT image FROM user_icon_table WHERE user_id = ?', [Number(req.params.id) || 0]);
  if (!r) throw bad('写真がありません', 404);
  res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
  res.send(r.image);
}));
adminRouter.post('/icons/:id/remove', staff.need('moderation'), wrap(async (req, res) => {
  await icon.removePhoto(Number(req.params.id) || 0);
  await staff.audit(req, 'icon.remove', { type: 'user', id: Number(req.params.id) || 0 });
  res.json({ ok: true });
}));
adminRouter.post('/icons/:id/ok', staff.need('moderation'), wrap(async (req, res) => {
  await db.query('UPDATE report_table SET status = 3, handled_at = NOW() WHERE target_user_id = ? AND reason = ? AND status <> 3',
    [Number(req.params.id) || 0, icon.REPORT_REASON]);
  await staff.audit(req, 'icon.ok', { type: 'user', id: Number(req.params.id) || 0 });
  res.json({ ok: true });
}));

module.exports = router;
module.exports.adminRouter = adminRouter;
