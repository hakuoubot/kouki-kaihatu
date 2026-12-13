// ログインID・パスワードを忘れたとき（ログイン前に使う）
//  POST /api/forgot          {email}  そのメールで登録したアカウントのログインIDと、パスワードを作りなおすリンクを送る
//  GET  /api/forgot/check    ?token=  リンクがまだ使えるか（作りなおす画面を開いたとき）
//  POST /api/forgot/reset    {token, password}  新しいパスワードにする
// ・メールが登録されているかどうかは、画面には出さない（だれのアドレスか調べられないように）
// ・リンクは30分・1回だけ。新しいパスワードにすると、ほかの端末のログインも切れる
const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcrypt');
const db = require('../db');
const mail = require('../mail');

const router = express.Router();
const EXPIRE_MIN = 30;
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

// 同じ場所（IP）から15分に5回、同じアドレスに1時間に3回まで（いたずらでメールを送りつけられないように）
const hits = new Map();
function tooMany(key, max, ms) {
  const now = Date.now(), list = (hits.get(key) || []).filter((t) => t > now - ms);
  if (list.length >= max) { hits.set(key, list); return true; }
  list.push(now); hits.set(key, list); return false;
}

const appUrl = (req) => (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');

router.post('/forgot', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!mail.isEmail(email)) return res.status(400).json({ error: 'メールアドレスの形がちがいます' });
  if (tooMany('ip:' + req.ip, 5, 15 * 60000)) return res.status(429).json({ error: '何度も送ったので、15分ほど待ってください' });
  const done = () => res.json({ ok: true });
  if (tooMany('mail:' + email, 3, 60 * 60000)) return done(); // 送ったかどうかは知らせない
  try {
    const [users] = await db.query(
      'SELECT user_id, login_id, nickname FROM user_table WHERE LOWER(email) = ? AND is_deleted = FALSE ORDER BY user_id LIMIT 5', [email]);
    if (!users.length) return done();
    const blocks = [];
    for (const u of users) {
      const token = crypto.randomBytes(32).toString('base64url');
      await db.query(
        'INSERT INTO password_reset_table (user_id, token_hash, expires_at) VALUES (?, ?, NOW() + INTERVAL ? MINUTE)',
        [u.user_id, sha(token), EXPIRE_MIN]);
      blocks.push(`■ ${u.nickname} さん\nログインID: ${u.login_id}\nパスワードを作りなおす: ${appUrl(req)}/?reset=${token}`);
    }
    await mail.send(email, '【StudyNest】ログインIDとパスワードの作りなおし',
      `StudyNest で「ログインID・パスワードを忘れたとき」の手続きがありました。\n\n${blocks.join('\n\n')}\n\n` +
      `・ログインIDが分かればよいときは、そのままログインしてください。\n` +
      `・パスワードを作りなおすリンクは ${EXPIRE_MIN}分だけ、1回だけ使えます。\n` +
      `・心あたりがないときは、このメールは消してください。パスワードは変わりません。\n\nStudyNest 運営`);
    done();
  } catch (e) { console.error(e); res.status(500).json({ error: 'メールを送れませんでした。時間をおいてためしてください' }); }
});

async function findToken(token) {
  if (!token || typeof token !== 'string' || token.length > 100) return null;
  const [[r]] = await db.query(
    `SELECT r.reset_id, r.user_id, u.login_id FROM password_reset_table r JOIN user_table u ON u.user_id = r.user_id
      WHERE r.token_hash = ? AND r.used_at IS NULL AND r.expires_at > NOW() AND u.is_deleted = FALSE`, [sha(token)]);
  return r || null;
}
const expired = 'このリンクは使えません（30分すぎたか、もう使ったリンクです）。もう一度「ログインID・パスワードを忘れたとき」からやりなおしてください';

router.get('/forgot/check', async (req, res) => {
  const r = await findToken(req.query.token);
  if (!r) return res.status(410).json({ error: expired });
  res.json({ loginId: r.login_id });
});

router.post('/forgot/reset', async (req, res) => {
  const { token, password } = req.body || {};
  const pw = String(password || '');
  if (pw.length < 8 || pw.length > 64 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)) {
    return res.status(400).json({ error: '新しいパスワードは8文字以上で、英字と数字をまぜてください' });
  }
  const r = await findToken(token);
  if (!r) return res.status(410).json({ error: expired });
  const hash = await bcrypt.hash(pw, 10);
  await db.query('UPDATE user_table SET password_hash = ?, must_change_password = FALSE, failed_login_count = 0, locked_until = NULL WHERE user_id = ?', [hash, r.user_id]);
  // この人のほかのリンクも使えなくする
  await db.query('UPDATE password_reset_table SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL', [r.user_id]);
  // ほかの端末に残っているログインを切る（だれかに使われていたときのため）
  await db.query(`DELETE FROM sessions WHERE data LIKE ?`, [`%"userId":${Number(r.user_id)},%`]).catch(() => {});
  await db.query(`DELETE FROM sessions WHERE data LIKE ?`, [`%"userId":${Number(r.user_id)}}%`]).catch(() => {});
  res.json({ ok: true, loginId: r.login_id });
});

module.exports = router;
