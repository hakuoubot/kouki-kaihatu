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
// 管理画面（運営スタッフ）のログインは、アプリとは別のクッキー（sn_staff）。何もしないで30分でログアウト（server/staff.js）
const staffSession = session({
  name: 'sn_staff',
  secret: process.env.SESSION_SECRET || 'dev-secret',
  store: new MySQLStore({ clearExpired: true }, db),
  resave: false,
  saveUninitialized: false,
  rolling: true,
  proxy: PROD,
  cookie: { httpOnly: true, sameSite: 'strict', secure: PROD, maxAge: 1000 * 60 * 60 * 12 },
});
const staffPath = (p) => p.startsWith('/api/admin') || p.startsWith('/api/staff');
app.use((req, res, next) => (staffPath(req.path) ? staffSession : sessionMiddleware)(req, res, next));
app.use('/api/me/icon', express.json({ limit: '200kb' })); // 丸アイコンの写真（ほかは 100kb まで）
app.post('/api/gems/webhook', ...require('./routes/gems').webhook); // Stripe（テストモード）からの知らせ。JSON にする前
app.use(express.json());
// 管理画面は /admin/ に移した（前の場所から来た人をつれていく）
for (const [from, to] of [['/admin.html', '/admin/stats.html'], ['/contact-admin.html', '/admin/contacts.html'],
  ['/notice-admin.html', '/admin/notices.html'], ['/icon-admin.html', '/admin/icons.html']]) app.get(from, (req, res) => res.redirect(301, to));
// 管理画面は検索エンジンに出さない・ほかのサイトの枠の中に入れさせない
app.use('/admin', (req, res, next) => { res.set({ 'X-Robots-Tag': 'noindex', 'X-Frame-Options': 'DENY', 'Cache-Control': 'no-store' }); next(); });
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
// 管理画面（/admin/）の API。運営スタッフだけ（アプリのアカウントでは使えない）
const consoleApi = require('./routes/console');
app.use('/api/staff', consoleApi.auth);
app.use('/api/admin', consoleApi.admin, require('./routes/contact').adminRouter, require('./routes/notices').adminRouter,
  require('./routes/icon').adminRouter, require('./routes/admin').router); // 集計（admin.js）は最後（ほかに合わなかったものを受ける）
// 退会した・利用停止になったあと、ほかの端末に残っているログイン状態は使えないようにする
app.use('/api', async (req, res, next) => {
  if (!req.session.userId) return next();
  try {
    const [[u]] = await db.query('SELECT is_deleted, suspended_until, suspend_reason FROM user_table WHERE user_id = ?', [req.session.userId]);
    if (u && !u.is_deleted && !(u.suspended_until && new Date(u.suspended_until) > new Date())) return next();
    const suspended = u && !u.is_deleted;
    req.session.destroy(() => res.status(401).json({ error: suspended ? '利用が止められています' : 'ログインしていません', ...(suspended ? { suspended: true } : {}) }));
  } catch (e) { next(e); }
});
app.use('/api', require('./routes/auth'));
app.use('/api', require('./routes/rooms'));
app.use('/api', require('./routes/map'));
app.use('/api', require('./routes/avatar'));
app.use('/api', require('./routes/profile'));
app.use('/api', require('./routes/icon')); // 丸アイコン（キャラの顔・なし・写真）と写真の通報
app.use('/api', require('./routes/friends'));
app.use('/api', require('./routes/timeline')); // 記録の教科・タイムライン（同じ目標の人・友だち）・がんばれ
app.use('/api', require('./routes/notices')); // お知らせ
app.use('/api', require('./routes/gacha'));
app.use('/api', require('./routes/gems').router); // ジェムの購入（テスト用の支払いだけ）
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
  if (schedule) require('./retention').startSchedule(); // 1年たったチャット・対応済みの通報を消す（1日1回）
  await new Promise((resolve) => server.listen(port, resolve));
  return server;
}
module.exports = { app, server, io, start };

if (require.main === module) {
  start().then(() => console.log(`StudyNest: http://localhost:${server.address().port}`))
    .catch((e) => { console.error('DB に接続できません:', e.message); process.exit(1); });
}
