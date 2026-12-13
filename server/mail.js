// メールを送る（ログインID・パスワードの再発行で使う）
// .env の SMTP_HOST などを書くと、そのメールサーバーから送る（Gmail・Resend・SendGrid など SMTP が使えるもの）。
// 書いていないとき（自分のパソコンで試すとき）は送らずに、サーバーのログに中身を出す。
const nodemailer = require('nodemailer');

let transport = null;
function get() {
  if (transport || !process.env.SMTP_HOST) return transport;
  transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });
  return transport;
}

async function send(to, subject, text) {
  const t = get();
  if (!t) {
    console.log(`\n--- メール（SMTP が未設定なので送らずに表示）---\nTo: ${to}\n件名: ${subject}\n\n${text}\n--- ここまで ---\n`);
    return;
  }
  await t.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to, subject, text });
}

// メールアドレスの形（ゆるめに確かめる）
const isEmail = (s) => typeof s === 'string' && s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

module.exports = { send, isEmail };
