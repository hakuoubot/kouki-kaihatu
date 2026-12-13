// StudyNest サーバーの入口
require('dotenv').config();
const path = require('path');
const http = require('http');
const express = require('express');
const session = require('express-session');
const { Server } = require('socket.io');
const db = require('./db');

const app = express();
const PROD = process.env.NODE_ENV === 'production';
// 公開先（Render など）は前に中継サーバーがあるので、https かどうかをそこから受けとる
if (PROD) app.set('trust proxy', 1);
if (PROD && (!process.env.SESSION_SECRET || process.env.SESSION_SECRET === 'change-me')) {
  console.error('SESSION_SECRET を長いランダムな文字列にしてください'); process.exit(1);
}
const server = http.createServer(app);
const io = new Server(server);

// ログイン状態は MySQL に保存する（サーバーが再起動してもログアウトされない）
const MySQLStore = require('express-mysql-session')(session);
const sessionMiddleware = session({
  secret: process.env.SESSION_SECRET || 'dev-secret',
  store: new MySQLStore({ clearExpired: true }, db),
  resave: false,
  saveUninitialized: false,
  proxy: PROD,
  cookie: { httpOnly: true, sameSite: 'lax', secure: PROD, maxAge: 1000 * 60 * 60 * 24 * 30 },
});
app.use(sessionMiddleware);
app.use('/api/me/icon', express.json({ limit: '200kb' })); // 丸アイコンの写真（ほかは 100kb まで）
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

// 地区の一覧（新規登録の「住んでいる市町村」で使う。ログイン前に使うので、ログインが必要なルートより前に置く）
app.get('/api/areas', async (req, res) => {
  const [rows] = await db.query('SELECT area_code, area_name FROM area_table ORDER BY area_code');
  res.json(rows);
});
// 公開先が「動いているか」を確かめるためのページ
app.get('/healthz', (req, res) => res.send('ok'));
// 新規登録に合言葉がいるかどうか（ログイン前に使う）
app.get('/api/signup-config', (req, res) => res.json({ codeRequired: !!process.env.SIGNUP_CODE }));
// ログインID・パスワードを忘れたとき（ログイン前に使う）
app.use('/api', require('./routes/forgot'));
// ログインできないときのお問い合わせ（ログイン前に使う）
app.use('/api', require('./routes/contact').guestRouter);
// 退会したあと、ほかの端末に残っているログイン状態は使えないようにする
app.use('/api', async (req, res, next) => {
  if (!req.session.userId) return next();
  try {
    const [[u]] = await db.query('SELECT is_deleted FROM user_table WHERE user_id = ?', [req.session.userId]);
    if (u && !u.is_deleted) return next();
    req.session.destroy(() => res.status(401).json({ error: 'ログインしていません' }));
  } catch (e) { next(e); }
});
app.use('/api', require('./routes/admin').router); // 管理者だけ（/api/admin/...）
app.use('/api', require('./routes/auth'));
app.use('/api', require('./routes/rooms'));
app.use('/api', require('./routes/map'));
app.use('/api', require('./routes/avatar'));
app.use('/api', require('./routes/profile'));
app.use('/api', require('./routes/icon')); // 丸アイコン（キャラの顔・なし・写真）と写真の通報
app.use('/api', require('./routes/friends'));
app.use('/api', require('./routes/push')); // プッシュ通知の登録と、友だちへの「もどってきて」
app.use('/api', require('./routes/timeline')); // 記録の教科・タイムライン（同じ目標の人・友だち）・がんばれ
app.use('/api', require('./routes/notices')); // お知らせ
app.use('/api', require('./routes/gacha'));
app.use('/api', require('./routes/settings'));
app.use('/api', require('./routes/contact')); // お問い合わせ（運営に送る・返事を読む）
app.use('/api', require('./routes/event'));
app.use('/api', require('./routes/puzzles')); // みんなでパズル

// Socket.IO でもログイン情報を使えるようにする
io.engine.use(sessionMiddleware);
require('./socket')(io);

// サーバーを起動する（自動テストでは test/helpers.js が port 0 で起動する）
async function start(port = process.env.PORT || 3000, { schedule = true } = {}) {
  await require('./autoinit')();
  if (schedule) require('./stats').startSchedule(); // 市や町に返す集計を1時間ごとに作りなおす
  await new Promise((resolve) => server.listen(port, resolve));
  return server;
}
module.exports = { app, server, io, start };

if (require.main === module) {
  start().then(() => console.log(`StudyNest: http://localhost:${server.address().port}`))
    .catch((e) => { console.error('DB に接続できません:', e.message); process.exit(1); });
}
