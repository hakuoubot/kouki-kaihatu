// ACC: 新規登録・ログイン・ログアウト（docs/テストケース.md）
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, Client, signup } = require('./helpers');

let ctx;
before(async () => { ctx = await startServer(); });

const form = (o = {}) => ({ loginId: 'acc_login1', password: 'passw0rd1', username: 'acc_user1', nickname: 'あか',
  areaCode: '07423', parentConsent: true, termsAgreed: true, ...o });

test('ACC-01 なまえ・パスワード・市町村を入れて登録すると、ログインした状態になる', async () => {
  const c = new Client(ctx.base);
  const r = await c.post('/api/signup', form());
  assert.equal(r.status, 200);
  const me = await c.get('/api/me');
  assert.equal(me.status, 200);
  assert.equal(me.body.username, 'acc_user1');
  assert.equal(me.body.area_code, '07423');
});

test('ACC-02 使われているログインID・ユーザー名では登録できない', async () => {
  const c = new Client(ctx.base);
  const r1 = await c.post('/api/signup', form({ username: 'acc_other' }));
  assert.equal(r1.status, 409);
  const r2 = await c.post('/api/signup', form({ loginId: 'acc_other' }));
  assert.equal(r2.status, 409);
  assert.match(r2.body.error, /もう使われています/);
});

test('ACC-03 パスワードが7文字以下・英字だけ・数字だけでは登録できない', async () => {
  const c = new Client(ctx.base);
  for (const pw of ['abc1234', 'abcdefgh', '12345678']) {
    const r = await c.post('/api/signup', form({ loginId: 'acc_pw', username: 'acc_pw', password: pw }));
    assert.equal(r.status, 400, pw);
    assert.match(r.body.error, /8文字以上/);
  }
});

test('ACC-03b 保護者の同意・利用規約の同意がないと登録できない', async () => {
  const c = new Client(ctx.base);
  const r = await c.post('/api/signup', form({ loginId: 'acc_c', username: 'acc_c', parentConsent: false }));
  assert.equal(r.status, 400);
  const r2 = await c.post('/api/signup', form({ loginId: 'acc_c', username: 'acc_c', termsAgreed: false }));
  assert.equal(r2.status, 400);
});

test('ACC-04 DBのパスワードは bcrypt のハッシュで、入れた文字そのままではない', async () => {
  const [[u]] = await ctx.db.query('SELECT password_hash FROM user_table WHERE login_id = ?', ['acc_login1']);
  assert.notEqual(u.password_hash, 'passw0rd1');
  assert.match(u.password_hash, /^\$2[aby]\$10\$/);
});

test('ACC-05 正しいIDとパスワードでログインできる', async () => {
  const c = new Client(ctx.base);
  const r = await c.post('/api/login', { loginId: 'acc_login1', password: 'passw0rd1' });
  assert.equal(r.status, 200);
  assert.equal(r.body.username, 'acc_user1');
  assert.equal((await c.get('/api/me')).status, 200);
});

test('ACC-06 まちがえたときは、IDとパスワードのどちらがちがうかを言わない', async () => {
  const c = new Client(ctx.base);
  const wrongPw = await c.post('/api/login', { loginId: 'acc_login1', password: 'wrong0000' });
  const noUser = await c.post('/api/login', { loginId: 'nobody_here', password: 'passw0rd1' });
  assert.equal(wrongPw.status, 401);
  assert.equal(noUser.status, 401);
  assert.equal(wrongPw.body.error, noUser.body.error);
  // まちがえた回数は、正しく入れたら0にもどる
  await c.post('/api/login', { loginId: 'acc_login1', password: 'passw0rd1' });
});

test('ACC-07 5回つづけてまちがえると、正しいパスワードでも15分ログインできない', async () => {
  const u = await signup(ctx.base, { loginId: 'acc_lock', password: 'passw0rd1' });
  const c = new Client(ctx.base);
  for (let i = 0; i < 5; i++) assert.equal((await c.post('/api/login', { loginId: 'acc_lock', password: 'nope0000' })).status, 401);
  const r = await c.post('/api/login', { loginId: 'acc_lock', password: 'passw0rd1' });
  assert.equal(r.status, 423);
  // 時間がたてば入れる
  await ctx.db.query('UPDATE user_table SET locked_until = NOW() - INTERVAL 1 MINUTE WHERE user_id = ?', [u.user.userId]);
  assert.equal((await c.post('/api/login', { loginId: 'acc_lock', password: 'passw0rd1' })).status, 200);
});

test('ACC-08 ログインしていないと、部屋一覧などの API は使えない（401）', async () => {
  const c = new Client(ctx.base);
  for (const url of ['/api/me', '/api/rooms', '/api/map', '/api/profile', '/api/gacha', '/api/friends']) {
    assert.equal((await c.get(url)).status, 401, url);
  }
});

test('ACC-09 ログアウトしたあとは、同じクッキーでも中に入れない', async () => {
  const c = await signup(ctx.base);
  const cookie = c.cookie;
  assert.equal((await c.post('/api/logout')).status, 200);
  const c2 = new Client(ctx.base); c2.cookie = cookie;
  assert.equal((await c2.get('/api/me')).status, 401);
});

test('ACC-10 退会した人はログインできず、ほかの端末のログイン状態も使えなくなる', async () => {
  const c = await signup(ctx.base, { loginId: 'acc_bye', password: 'passw0rd1' });
  const other = new Client(ctx.base);
  await other.post('/api/login', { loginId: 'acc_bye', password: 'passw0rd1' });
  const r = await c.post('/api/settings/delete', { password: 'passw0rd1', confirm: true });
  assert.equal(r.status, 200, r.text);
  assert.equal((await other.get('/api/me')).status, 401);
  assert.equal((await new Client(ctx.base).post('/api/login', { loginId: 'acc_bye', password: 'passw0rd1' })).status, 401);
});

test('ACC-02b 新規登録の「次へ」（1ステップ目）で、ログインID・パスワード・メールを先に確かめる', async () => {
  const c = new Client(ctx.base);
  const ok = await c.post('/api/signup/check', { loginId: 'acc_step_new', password: 'passw0rd1', email: '' });
  assert.equal(ok.status, 200);
  const weak = await c.post('/api/signup/check', { loginId: 'acc_step_new', password: 'password' });
  assert.equal(weak.status, 400);
  assert.match(weak.body.error, /パスワード/);
  const mail = await c.post('/api/signup/check', { loginId: 'acc_step_new', password: 'passw0rd1', email: 'abc' });
  assert.equal(mail.status, 400);
  await signup(ctx.base, { loginId: 'acc_step_used' });
  const used = await c.post('/api/signup/check', { loginId: 'acc_step_used', password: 'passw0rd1' });
  assert.equal(used.status, 409);
  assert.match(used.body.error, /ログインIDはもう使われています/);
});
