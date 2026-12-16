// お知らせ（ゲームでよくある「お知らせ」）の API
// ・だれでも: いま表示中のお知らせの一覧と未読の数、読んだしるし
// ・運営スタッフ（管理者以上）だけ: 書く・直す・消す（/api/admin/notices...）
const express = require('express');
const db = require('../db');
const staff = require('../staff');

const router = express.Router();
const adminRouter = express.Router(); // 管理画面（運営スタッフ）用。/api/admin に置く
const need = (req, res, next) => (req.session.userId ? next() : res.status(401).json({ error: 'ログインしていません' }));
const wrap = (fn) => async (req, res) => {
  try { await fn(req, res); } catch (e) { if (!e.status) console.error(e); res.status(e.status || 500).json({ error: e.status ? e.message : 'エラーが起きました' }); }
};
const bad = (msg) => Object.assign(new Error(msg), { status: 400 });

const CATEGORIES = ['お知らせ', 'イベント', 'メンテナンス', 'アップデート'];
const COLORS = ['green', 'orange', 'red', 'blue', 'purple', 'pink'];
const LINKS = ['gacha', 'closet', 'friends', 'profile', 'log', 'settings'];
const ACTIVE = 'n.start_at <= NOW() AND (n.end_at IS NULL OR n.end_at > NOW())';
const FIELDS = `n.notice_id AS id, n.category, n.title, n.body, n.color, n.link_to AS linkTo,
  n.is_pinned AS pinned, n.is_important AS important,
  DATE_FORMAT(n.start_at, '%Y-%m-%dT%H:%i') AS startAt, DATE_FORMAT(n.end_at, '%Y-%m-%dT%H:%i') AS endAt`;
const bool = (r) => ({ ...r, pinned: !!r.pinned, important: !!r.important });

// GET /api/notices  いま表示中のお知らせ（固定 → 新しい順）と、未読の数
router.get('/notices', need, wrap(async (req, res) => {
  const [rows] = await db.query(
    `SELECT ${FIELDS}, (r.user_id IS NOT NULL) AS isRead
       FROM notice_table n LEFT JOIN notice_read_table r ON r.notice_id = n.notice_id AND r.user_id = ?
      WHERE ${ACTIVE} ORDER BY n.is_pinned DESC, n.start_at DESC, n.notice_id DESC LIMIT 50`, [req.session.userId]);
  const notices = rows.map((r) => ({ ...bool(r), isRead: !!r.isRead }));
  res.json({ notices, unread: notices.filter((n) => !n.isRead).length });
}));

// POST /api/notices/read {ids:[...]}  読んだしるしをつける（一覧で開いた・ポップアップを閉じた）
router.post('/notices/read', need, wrap(async (req, res) => {
  const ids = [...new Set((Array.isArray(req.body.ids) ? req.body.ids : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 50);
  if (ids.length) {
    const [ok] = await db.query(`SELECT notice_id FROM notice_table n WHERE notice_id IN (?) AND ${ACTIVE}`, [ids]);
    if (ok.length) {
      await db.query('INSERT IGNORE INTO notice_read_table (user_id, notice_id, read_at) VALUES ?',
        [ok.map((r) => [req.session.userId, r.notice_id, new Date()])]);
    }
  }
  res.json({ ok: true });
}));

// ---------- 管理者 ----------
// GET /api/admin/notices  予約中・表示中・終了したものもふくめて全部（読んだ人数つき）
adminRouter.get('/notices', staff.need('notices'), wrap(async (req, res) => {
  const [rows] = await db.query(
    `SELECT ${FIELDS},
       CASE WHEN n.start_at > NOW() THEN 'yoyaku' WHEN n.end_at IS NOT NULL AND n.end_at <= NOW() THEN 'owari' ELSE 'now' END AS state,
       (SELECT COUNT(*) FROM notice_read_table r WHERE r.notice_id = n.notice_id) AS readCount
       FROM notice_table n ORDER BY n.start_at DESC, n.notice_id DESC LIMIT 200`);
  res.json({ notices: rows.map((r) => ({ ...bool(r), readCount: Number(r.readCount) })), categories: CATEGORIES, colors: COLORS, links: LINKS });
}));

// 'YYYY-MM-DDTHH:MM'（日本時間）だけ受けつける
const dt = (s) => {
  if (s == null || s === '') return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) throw bad('日時の形が正しくありません');
  return s.replace('T', ' ') + ':00';
};
function check(b) {
  const title = String(b.title || '').trim(), body = String(b.body || '').replace(/\r\n/g, '\n').trim();
  if (!CATEGORIES.includes(b.category)) throw bad('種類をえらんでください');
  if (!title || title.length > 40) throw bad('タイトルは1〜40文字で書いてください');
  if (!body || body.length > 1000) throw bad('本文は1〜1000文字で書いてください');
  const color = COLORS.includes(b.color) ? b.color : 'green';
  const linkTo = LINKS.includes(b.linkTo) ? b.linkTo : null;
  const startAt = dt(b.startAt), endAt = dt(b.endAt);
  if (!startAt) throw bad('表示をはじめる日時を入れてください');
  if (endAt && endAt <= startAt) throw bad('おわりの日時は、はじめより後にしてください');
  return [b.category, title, body, color, linkTo, !!b.pinned, !!b.important, startAt, endAt];
}

// POST /api/admin/notices  新しく書く（id があれば直す）
adminRouter.post('/notices', staff.need('notices'), wrap(async (req, res) => {
  const v = check(req.body || {});
  const id = Number(req.body.id) || 0;
  if (id) {
    const [r] = await db.query(
      `UPDATE notice_table SET category = ?, title = ?, body = ?, color = ?, link_to = ?, is_pinned = ?, is_important = ?, start_at = ?, end_at = ?
        WHERE notice_id = ?`, [...v, id]);
    if (!r.affectedRows) throw Object.assign(new Error('お知らせが見つかりません'), { status: 404 });
    // 重要なお知らせを直したときに、もう一度ポップアップで出したいなら「読んだしるし」を消す
    if (req.body.resetRead) await db.query('DELETE FROM notice_read_table WHERE notice_id = ?', [id]);
    await staff.audit(req, 'notice.update', { type: 'notice', id, detail: v[1] });
    return res.json({ id });
  }
  const [r] = await db.query(
    `INSERT INTO notice_table (category, title, body, color, link_to, is_pinned, is_important, start_at, end_at, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [...v, req.staff.staff_id]);
  await staff.audit(req, 'notice.create', { type: 'notice', id: r.insertId, detail: v[1] });
  res.json({ id: r.insertId });
}));

// POST /api/admin/notices/:id/delete
adminRouter.post('/notices/:id/delete', staff.need('notices'), wrap(async (req, res) => {
  const id = Number(req.params.id);
  await db.query('DELETE FROM notice_read_table WHERE notice_id = ?', [id]);
  await db.query('DELETE FROM notice_table WHERE notice_id = ?', [id]);
  await staff.audit(req, 'notice.delete', { type: 'notice', id });
  res.json({ ok: true });
}));

module.exports = router;
module.exports.adminRouter = adminRouter;
