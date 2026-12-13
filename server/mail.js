// メールを送る（ログインID・パスワードの再発行で使う）。送り方は3つ（上から順に使う）:
// 1. BREVO_API_KEY を書く → Brevo（無料で1日300通）の API で送る。Render の無料プランは SMTP が使えないので、こちらを使う
// 2. SMTP_HOST などを書く → そのメールサーバーから送る（Render の有料プランや自分のパソコン）
// 3. どちらもない（自分のパソコンで試すとき）→ 送らずに、サーバーのログに中身を出す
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
  const from = process.env.MAIL_FROM || process.env.SMTP_USER;
  if (process.env.BREVO_API_KEY) {
    const r = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': process.env.BREVO_API_KEY, 'Content-Type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender: { email: from, name: 'StudyNest' }, to: [{ email: to }], subject, textContent: text }),
    });
    if (!r.ok) throw new Error(`Brevo ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return;
  }
  const t = get();
  if (!t) {
    console.log(`\n--- メール（SMTP が未設定なので送らずに表示）---\nTo: ${to}\n件名: ${subject}\n\n${text}\n--- ここまで ---\n`);
    return;
  }
  await t.sendMail({ from, to, subject, text });
}

// メールアドレスの形（ゆるめに確かめる）
const isEmail = (s) => typeof s === 'string' && s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

module.exports = { send, isEmail };
