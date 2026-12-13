// お問い合わせ（設定 → お問い合わせ）の API
// ・ログインした人: 送る、自分が送ったものと運営の返事を見る、返事を読んだしるし
// ・運営スタッフ（サポート以上）だけ: 一覧、返事を書く、状態・メモを変える（/api/admin/contacts...）
//  POST /api/contacts            送る {category, body, device, mailReply}
//  GET  /api/contacts            自分が送ったもの（新しい順）と、まだ読んでいない返事の数
//  POST /api/contacts/read       返事を読んだしるし（お問い合わせの画面を開いたとき）
//  POST /api/contacts/guest      ログインできない人がログイン画面から送る {category, body, email, loginId, device}
//                                返事は email にメールで送る（user_id = 0 で保存）
//  GET  /api/admin/contacts      ?status=new|doing|done|all
//  POST /api/admin/contacts/:id  {reply, status, note}
//  GET  /api/admin/users/find?q=           ログインIDか @ユーザー名 で1人さがす（パスワードの作りなおし用）
//  POST /api/admin/users/:id/temp-password 仮パスワードを出す（メールを登録していない人がログインできないとき）
const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcrypt');
const db = require('../db');
const live = require('../live');
const staff = require('../staff');
const mail = require('../mail');

const router = express.Router();
const adminRouter = express.Router(); // 管理画面（運営スタッフ）用。/api/admin に置く
const need = (req, res, next) => (req.session.userId ? next() : res.status(401).json({ error: 'ログインしていません' }));
const wrap = (fn) => async (req, res) => {
  try { await fn(req, res); } catch (e) { if (!e.status) console.error(e); res.status(e.status || 500).json({ error: e.status ? e.message : 'エラーが起きました' }); }
};
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });

// 種類（画面のえらぶボタンと同じ順）
const CATEGORIES = ['使い方', '不具合', 'アカウント', '安全', 'ガチャ・きせかえ', '要望', 'その他'];
const STATUS = ['new', 'doing', 'done'];
const PER_DAY = 5; // 1人が1日に送れる数（いたずら・まちがい連打よけ）
const UNREAD = 'c.reply IS NOT NULL AND (c.read_at IS NULL OR c.read_at < c.replied_at)';
const iso = (d) => (d ? new Date(d).toISOString() : null);

// POST /api/contacts
router.post('/contacts', need, wrap(async (req, res) => {
  const uid = req.session.userId, b = req.body || {};
  if (!CATEGORIES.includes(b.category)) throw bad('種類をえらんでください');
  const body = String(b.body || '').replace(/\r\n/g, '\n').trim();
  if (body.length < 10) throw bad('内容は10文字以上で書いてください');
  if (body.length > 1000) throw bad('内容は1000文字までです');
  const device = b.device ? String(b.device).slice(0, 255) : null;
  const [[n]] = await db.query(
    'SELECT COUNT(*) AS n FROM contact_table WHERE user_id = ? AND created_at >= NOW() - INTERVAL 1 DAY', [uid]);
  if (Number(n.n) >= PER_DAY) throw bad(`お問い合わせは1日${PER_DAY}件までです。返事を待ってから、また送ってください`, 429);
  const [[u]] = await db.query('SELECT email FROM user_table WHERE user_id = ?', [uid]);
  const mailReply = !!(b.mailReply && u && u.email);
  const [r] = await db.query(
    "INSERT INTO contact_table (user_id, category, body, device, mail_reply, status) VALUES (?, ?, ?, ?, ?, 'new')",
    [uid, b.category, body, device, mailReply]);
  res.json({ id: r.insertId });
}));

// GET /api/contacts
router.get('/contacts', need, wrap(async (req, res) => {
  const [rows] = await db.query(
    `SELECT c.contact_id AS id, c.category, c.body, c.status, c.reply, c.replied_at AS repliedAt, c.created_at AS createdAt,
            (${UNREAD}) AS unread
       FROM contact_table c WHERE c.user_id = ? ORDER BY c.contact_id DESC LIMIT 50`, [req.session.userId]);
  const [[u]] = await db.query('SELECT email FROM user_table WHERE user_id = ?', [req.session.userId]);
  const list = rows.map((r) => ({ ...r, unread: !!r.unread, repliedAt: iso(r.repliedAt), createdAt: iso(r.createdAt) }));
  res.json({ contacts: list, unread: list.filter((c) => c.unread).length, categories: CATEGORIES, perDay: PER_DAY, email: (u && u.email) || '' });
}));

// POST /api/contacts/read
router.post('/contacts/read', need, wrap(async (req, res) => {
  await db.query(`UPDATE contact_table c SET c.read_at = NOW() WHERE c.user_id = ? AND ${UNREAD}`, [req.session.userId]);
  res.json({ ok: true });
}));

// ---------- ログイン前（ログイン画面の「ログインできないときのお問い合わせ」） ----------
const GUEST_CATEGORIES = ['ログインできない', '新規登録できない', 'その他'];
const GUEST_PER_IP = 3;     // 同じ場所（IP）から1時間に3件まで
const GUEST_PER_MAIL = 3;   // 同じメールアドレスから1日に3件まで
const guestHits = new Map(); // ip -> 送った時刻のリスト
// ログインが必要なルートより前に置く（server/index.js）
const guestRouter = express.Router();
guestRouter.post('/contacts/guest', wrap(async (req, res) => {
  const b = req.body || {};
  if (b.website) return res.json({ id: 0 }); // 人には見えない入力欄に何か入っていたら、ロボットとみなして保存しない
  if (!GUEST_CATEGORIES.includes(b.category)) throw bad('種類をえらんでください');
  const email = String(b.email || '').trim().toLowerCase();
  if (!mail.isEmail(email)) throw bad('返事を送るメールアドレスを、正しく入れてください');
  const body = String(b.body || '').replace(/\r\n/g, '\n').trim();
  if (body.length < 10) throw bad('内容は10文字以上で書いてください');
  if (body.length > 1000) throw bad('内容は1000文字までです');
  const loginId = String(b.loginId || '').trim().slice(0, 64) || null;
  const device = b.device ? String(b.device).slice(0, 255) : null;
  const now = Date.now(), hits = (guestHits.get(req.ip) || []).filter((t) => now - t < 3600000);
  if (hits.length >= GUEST_PER_IP) throw bad('たくさん送られたので、1時間ほど待ってください', 429);
  const [[n]] = await db.query(
    'SELECT COUNT(*) AS n FROM contact_table WHERE user_id = 0 AND guest_email = ? AND created_at >= NOW() - INTERVAL 1 DAY', [email]);
  if (Number(n.n) >= GUEST_PER_MAIL) throw bad(`同じメールアドレスからは1日${GUEST_PER_MAIL}件までです。返事を待ってください`, 429);
  hits.push(now); guestHits.set(req.ip, hits);
  const [r] = await db.query(
    "INSERT INTO contact_table (user_id, category, body, device, mail_reply, status, guest_email, guest_login_id) VALUES (0, ?, ?, ?, TRUE, 'new', ?, ?)",
    [b.category, body, device, email, loginId]);
  res.json({ id: r.insertId });
}));

// ---------- 管理者 ----------
// GET /api/admin/contacts
adminRouter.get('/contacts', staff.need('support'), wrap(async (req, res) => {
  const st = STATUS.includes(req.query.status) ? req.query.status : null;
  const [rows] = await db.query(
    `SELECT c.contact_id AS id, c.category, c.body, c.device, c.status, c.reply, c.replied_at AS repliedAt,
            c.read_at AS readAt, c.admin_note AS note, c.mail_reply AS mailReply, c.created_at AS createdAt,
            u.user_id AS userId, u.nickname, u.username, u.is_deleted AS deleted, a.area_name AS areaName,
            c.guest_email AS guestEmail, c.guest_login_id AS guestLoginId, g.user_id AS guestMatch
       FROM contact_table c LEFT JOIN user_table u ON u.user_id = c.user_id AND c.user_id <> 0
       LEFT JOIN area_table a ON a.area_code = u.area_code
       LEFT JOIN user_table g ON c.user_id = 0 AND g.login_id = c.guest_login_id AND g.is_deleted = FALSE
      ${st ? 'WHERE c.status = ?' : ''}
      ORDER BY FIELD(c.status, 'new', 'doing', 'done'), c.contact_id DESC LIMIT 200`, st ? [st] : []);
  const [cnt] = await db.query('SELECT status, COUNT(*) AS n FROM contact_table GROUP BY status');
  const counts = Object.fromEntries(STATUS.map((s) => [s, 0]));
  cnt.forEach((r) => (counts[r.status] = Number(r.n)));
  res.json({
    contacts: rows.map((r) => ({
      ...r, guest: !r.userId, guestMatch: !!r.guestMatch, deleted: !!r.deleted, mailReply: !!r.mailReply, repliedAt: iso(r.repliedAt), readAt: iso(r.readAt), createdAt: iso(r.createdAt),
      // 返事のあとに読んだか
      seen: !!(r.reply && r.readAt && r.repliedAt && new Date(r.readAt) >= new Date(r.repliedAt)),
    })),
    counts, categories: [...CATEGORIES, ...GUEST_CATEGORIES],
  });
}));

// POST /api/admin/contacts/:id  返事（空なら返事なしのまま）・状態・メモ
adminRouter.post('/contacts/:id', staff.need('support'), wrap(async (req, res) => {
  const id = Number(req.params.id), b = req.body || {};
  const [[c]] = await db.query(
    `SELECT c.user_id, c.reply, c.category, c.mail_reply, COALESCE(u.email, c.guest_email) AS email, COALESCE(u.nickname, 'お問い合わせをくださった方') AS nickname
       FROM contact_table c LEFT JOIN user_table u ON u.user_id = c.user_id AND c.user_id <> 0 WHERE c.contact_id = ?`, [id]);
  if (!c) throw bad('お問い合わせが見つかりません', 404);
  const reply = b.reply == null ? c.reply : String(b.reply).replace(/\r\n/g, '\n').trim() || null;
  if (reply && reply.length > 1000) throw bad('返事は1000文字までです');
  const status = STATUS.includes(b.status) ? b.status : null;
  if (!status) throw bad('状態をえらんでください');
  const note = b.note == null ? undefined : String(b.note).trim().slice(0, 500) || null;
  const changed = (reply || null) !== (c.reply || null);
  await db.query(
    `UPDATE contact_table SET status = ?, reply = ?
       ${changed ? ', replied_by = ?, replied_at = NOW()' : ''}${note !== undefined ? ', admin_note = ?' : ''}
     WHERE contact_id = ?`,
    [status, reply, ...(changed ? [req.staff.staff_id] : []), ...(note !== undefined ? [note] : []), id]);
  // 返事を書いた・直したときは、アプリを開いている本人に知らせる
  if (changed && reply && live.io && c.user_id) live.io.to(`user:${c.user_id}`).emit('contact_reply', {});
  // 送った人が「メールにも送る」にしていたら、返事をメールでも送る。
  // 保護者のアドレスのこともあるので、問い合わせの内容は入れない（返事だけ）
  let mailed = false;
  if (changed && reply && c.mail_reply && c.email) {
    const no = '#' + String(id).padStart(5, '0');
    try {
      const guest = !c.user_id; // ログイン画面から送った人（アプリでは返事を読めない）
      await mail.send(c.email, `【StudyNest】お問い合わせ ${no} への返事`,
        `${guest ? '' : c.nickname + ' さん\n\n'}StudyNest のお問い合わせ（受付番号 ${no}・${c.category}）に運営から返事がありました。\n\n` +
        `---\n${reply}\n---\n\n` +
        (guest
          ? `このメールには返信できません。続きは、ログイン画面の「ログインできないときのお問い合わせ」から、受付番号 ${no} を書いて送ってください。`
          : `アプリの 設定 → お問い合わせ でも見られます。\nこのメールには返信できません。続きはアプリのお問い合わせから送ってください。`) +
        `\n\nStudyNest 運営`);
      mailed = true;
    } catch (e) { console.error('返事のメールを送れませんでした', e.message); }
  }
  await staff.audit(req, 'contact.update', { type: 'contact', id, detail: `状態 ${status}${changed ? '・返事を書いた' : ''}${mailed ? '・メール' : ''}` });
  res.json({ ok: true, mailed, mailFailed: !!(changed && reply && c.mail_reply && c.email && !mailed) });
}));

// ---------- 管理者: パスワードの作りなおし（メールを登録していない人用） ----------
// 本人かどうかは、学校の先生や招待した人を通して確かめてから出す。
adminRouter.get('/users/find', staff.need('support'), wrap(async (req, res) => {
  const q = String(req.query.q || '').trim().replace(/^@/, '');
  if (!q) throw bad('ログインIDか @ユーザー名 を入れてください');
  const [rows] = await db.query(
    `SELECT u.user_id AS userId, u.login_id AS loginId, u.username, u.nickname, u.grade, a.area_name AS areaName,
            (u.email IS NOT NULL) AS hasEmail, u.must_change_password AS mustChange, u.created_at AS createdAt,
            (SELECT MAX(s.started_at) FROM study_session_table s WHERE s.user_id = u.user_id) AS lastStudy
       FROM user_table u LEFT JOIN area_table a ON a.area_code = u.area_code
      WHERE u.is_deleted = FALSE AND (u.login_id = ? OR u.username = ?) LIMIT 2`, [q, q]);
  res.json({ users: rows.map((r) => ({ ...r, hasEmail: !!r.hasEmail, mustChange: !!r.mustChange, createdAt: iso(r.createdAt), lastStudy: iso(r.lastStudy) })) });
}));

// まちがえやすい文字（0/O・1/l/I）を使わない、英字4つ＋数字4つ
function tempPassword() {
  const L = 'abcdefghjkmnpqrstuvwxyz', D = '23456789';
  const pick = (set) => set[crypto.randomInt(set.length)];
  return Array.from({ length: 4 }, () => pick(L)).join('') + Array.from({ length: 4 }, () => pick(D)).join('');
}
adminRouter.post('/users/:id/temp-password', staff.need('support'), wrap(async (req, res) => {
  const id = Number(req.params.id);
  const [[u]] = await db.query('SELECT user_id, login_id FROM user_table WHERE user_id = ? AND is_deleted = FALSE', [id]);
  if (!u) throw bad('ユーザーが見つかりません', 404);
  const pw = tempPassword();
  await db.query(
    `UPDATE user_table SET password_hash = ?, must_change_password = TRUE, failed_login_count = 0, locked_until = NULL WHERE user_id = ?`,
    [await bcrypt.hash(pw, 10), id]);
  await db.query('UPDATE password_reset_table SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL', [id]);
  // ほかの端末に残っているログインを切る
  await db.query('DELETE FROM sessions WHERE data LIKE ? OR data LIKE ?', [`%"userId":${id},%`, `%"userId":${id}}%`]).catch(() => {});
  await staff.audit(req, 'user.temp_password', { type: 'user', id });
  res.json({ loginId: u.login_id, tempPassword: pw });
}));

module.exports = router;
module.exports.adminRouter = adminRouter;
module.exports.guestRouter = guestRouter;
module.exports.__guestHits = guestHits; // 自動テストで制限をリセットするため
