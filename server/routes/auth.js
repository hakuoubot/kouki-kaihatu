// G01 ログイン / G14 新規登録 の API
const express = require('express');
const bcrypt = require('bcrypt');
const db = require('../db');

const router = express.Router();
const TERMS_VERSION = '2026-12'; // public/legal/terms.html の版。変えたら合わせる
const MAX_FAIL = 5;       // 5回まちがえたら
const LOCK_MINUTES = 15;  // 15分ログインできない
const crypto = require('crypto');

// 合言葉（.env の SIGNUP_CODE）。空なら合言葉なしで登録できる
// 同じ場所（IP）から合言葉を10回まちがえたら、15分は登録できない
const codeFails = new Map();
function checkCode(req, code) {
  const want = process.env.SIGNUP_CODE;
  if (!want) return null;
  const ip = req.ip, now = Date.now(), f = codeFails.get(ip);
  if (f && f.until > now) return { status: 429, error: '合言葉を何度もまちがえたので、15分ほど待ってください' };
  const a = crypto.createHash('sha256').update(String(code || '').trim()).digest();
  const b = crypto.createHash('sha256').update(want.trim()).digest();
  if (crypto.timingSafeEqual(a, b)) { codeFails.delete(ip); return null; }
  const n = (f && !f.until ? f.n : 0) + 1; // 待ち時間が終わっていたら数えなおす
  codeFails.set(ip, n >= 10 ? { n: 0, until: now + 15 * 60000 } : { n, until: 0 });
  return { status: 403, error: '合言葉がちがいます。招待してくれた人に確かめてください' };
}

// 新規登録の 1. アカウント（合言葉・ログインID・パスワード・メール）を確かめる。ダメならエラーの文を返す
async function checkStep1(req, { loginId, password, email, code }) {
  const codeNg = checkCode(req, code);
  if (codeNg) return codeNg;
  if (!loginId || !password) return { status: 400, error: 'ログインIDとパスワードを入れてください' };
  if (password.length < 8 || password.length > 64 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return { status: 400, error: 'パスワードは8文字以上で、英字と数字をまぜてください' };
  }
  if (email && !require('../mail').isEmail(email)) return { status: 400, error: 'メールアドレスの形がちがいます' };
  const [r] = await db.query('SELECT 1 FROM user_table WHERE login_id = ?', [loginId]);
  if (r.length) return { status: 409, error: 'そのログインIDはもう使われています' };
  return null;
}
const mailOf = (req) => String(req.body?.email || '').trim().toLowerCase() || null; // 任意（ID・パスワードを忘れたとき用）

// POST /api/signup/check  新規登録の1ステップ目だけ確かめる（「次へ」）
router.post('/signup/check', async (req, res) => {
  const { loginId, password, code } = req.body || {};
  const ng = await checkStep1(req, { loginId, password, code, email: mailOf(req) });
  if (ng) return res.status(ng.status).json({ error: ng.error });
  res.json({ ok: true });
});

// POST /api/signup  新規登録（2ステップ目の「登録する」。1ステップ目もここでもう一度確かめる）
router.post('/signup', async (req, res) => {
  const { loginId, password, username, nickname, areaCode, grade, parentConsent, termsAgreed, code } = req.body || {};
  const email = mailOf(req);
  const ng = await checkStep1(req, { loginId, password, email, code });
  if (ng) return res.status(ng.status).json({ error: ng.error });
  if (!username || !nickname || !areaCode) {
    return res.status(400).json({ error: '入力されていない項目があります' });
  }
  if (!/^[A-Za-z0-9_]{4,15}$/.test(username)) {
    return res.status(400).json({ error: 'ユーザー名は半角英数字と_で4〜15文字です' });
  }
  if (nickname.length > 8) return res.status(400).json({ error: 'なまえは8文字までです' });
  if (!parentConsent || !termsAgreed) {
    return res.status(400).json({ error: '保護者の同意と利用規約への同意が必要です' });
  }
  try {
    const hash = await bcrypt.hash(password, 10);
    const [r] = await db.query(
      `INSERT INTO user_table (login_id, password_hash, email, username, nickname, grade, area_code,
         parent_consent, terms_version, terms_agreed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, TRUE, ?, NOW())`,
      [loginId, hash, email, username, nickname, grade || null, areaCode, TERMS_VERSION]);
    req.session.userId = r.insertId;
    res.json({ userId: r.insertId, username, nickname });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: /login_id/.test(e.sqlMessage || '') ? 'そのログインIDはもう使われています' : 'そのユーザー名はもう使われています' });
    }
    console.error(e);
    res.status(500).json({ error: 'サーバーでエラーが起きました' });
  }
});

// POST /api/login  ログイン
router.post('/login', async (req, res) => {
  const { loginId, password } = req.body || {};
  const [rows] = await db.query(
    'SELECT * FROM user_table WHERE login_id = ? AND is_deleted = FALSE', [loginId || '']);
  const user = rows[0];
  const ng = () => res.status(401).json({ error: 'ログインIDかパスワードがちがいます' });
  if (!user) return ng();
  if (user.locked_until && new Date(user.locked_until) > new Date()) {
    return res.status(423).json({ error: `${LOCK_MINUTES}分ほど待ってからもう一度ためしてください` });
  }
  if (!(await bcrypt.compare(password || '', user.password_hash))) {
    const fails = user.failed_login_count + 1;
    await db.query(
      `UPDATE user_table SET failed_login_count = ?,
         locked_until = IF(? >= ?, NOW() + INTERVAL ? MINUTE, NULL) WHERE user_id = ?`,
      [fails >= MAX_FAIL ? 0 : fails, fails, MAX_FAIL, LOCK_MINUTES, user.user_id]);
    return ng();
  }
  await db.query('UPDATE user_table SET failed_login_count = 0, locked_until = NULL WHERE user_id = ?', [user.user_id]);
  // 運営が利用を止めている間はログインできない（期限と理由を見せる）
  if (user.suspended_until && new Date(user.suspended_until) > new Date()) {
    const forever = new Date(user.suspended_until).getFullYear() >= 9999;
    return res.status(403).json({ suspended: true, error: `このアカウントは${forever ? '' : new Date(user.suspended_until).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + 'まで'}使えません（理由: ${user.suspend_reason || '利用規約に反したため'}）。まちがいだと思うときは、ログイン画面の「ログインできないときのお問い合わせ」から送ってください` });
  }
  req.session.userId = user.user_id;
  res.json({ userId: user.user_id, username: user.username, nickname: user.nickname, mustChange: !!user.must_change_password });
});

// POST /api/logout
router.post('/logout', (req, res) => req.session.destroy(() => res.json({ ok: true })));

// GET /api/me  ログインしている自分
router.get('/me', async (req, res) => {
  if (!req.session.userId) return res.status(401).json({ error: 'ログインしていません' });
  const [rows] = await db.query(
    'SELECT user_id, username, nickname, grade, area_code, must_change_password FROM user_table WHERE user_id = ?', [req.session.userId]);
  if (!rows[0]) return res.json(null);
  const { must_change_password: mc, ...me } = rows[0];
  res.json({ ...me, mustChange: !!mc });
});

module.exports = router;
