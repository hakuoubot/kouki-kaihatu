// CONT-G: ログイン画面からのお問い合わせ（ログインできない人）
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, signup, Client , staffLogin } = require('./helpers');

let ctx, admin, staff;
const sent = [];
const resetIp = () => require('../server/routes/contact').__guestHits.clear(); // 同じ場所（IP）の制限を消す
before(async () => {
  ctx = await startServer();
  require('../server/mail').send = async (to, subject, text) => { sent.push({ to, subject, text }); };
  admin = await signup(ctx.base, { username: 'test_admin' });
  staff = await staffLogin(ctx);
});
const form = (o = {}) => ({ category: 'ログインできない', email: 'family@example.com', loginId: 'kouki01', body: 'パスワードを忘れてしまい、メールも登録していません', ...o });

test('CONT-G1 ログインしていなくても送れて、受付番号が返る', async () => {
  resetIp();
  const r = await new Client(ctx.base).post('/api/contacts/guest', form());
  assert.equal(r.status, 200, r.text);
  assert.ok(r.body.id > 0);
  const [[row]] = await ctx.db.query('SELECT user_id, guest_email, guest_login_id, mail_reply, status FROM contact_table WHERE contact_id = ?', [r.body.id]);
  assert.deepEqual({ ...row, mail_reply: !!row.mail_reply }, { user_id: 0, guest_email: 'family@example.com', guest_login_id: 'kouki01', mail_reply: true, status: 'new' });
});

test('CONT-G2 種類・メール・内容がおかしいと送れない', async () => {
  resetIp();
  const anon = new Client(ctx.base);
  assert.equal((await anon.post('/api/contacts/guest', form({ category: '不具合' }))).status, 400);
  assert.equal((await anon.post('/api/contacts/guest', form({ email: 'not-mail' }))).status, 400);
  assert.equal((await anon.post('/api/contacts/guest', form({ body: 'みじかい' }))).status, 400);
});

test('CONT-G3 ロボット用の見えない欄に入力があると、保存しない', async () => {
  const count = async () => Number((await ctx.db.query('SELECT COUNT(*) AS n FROM contact_table'))[0][0].n);
  const n0 = await count();
  const r = await new Client(ctx.base).post('/api/contacts/guest', form({ email: 'bot@example.com', website: 'http://spam' }));
  assert.equal(r.status, 200);
  assert.equal(await count(), n0);
});

test('CONT-G4 同じメールアドレスからは1日3件まで', async () => {
  for (let i = 0; i < 3; i++) {
    resetIp();
    const r = await new Client(ctx.base).post('/api/contacts/guest', form({ email: 'many@example.com', body: `ログインできません ${i} 回目` }));
    assert.equal(r.status, 200, r.text);
  }
  resetIp();
  assert.equal((await new Client(ctx.base).post('/api/contacts/guest', form({ email: 'many@example.com' }))).status, 429);
});

test('CONT-G5 同じ場所（IP）からは1時間に3件まで', async () => {
  resetIp();
  for (let i = 0; i < 3; i++) assert.equal((await new Client(ctx.base).post('/api/contacts/guest', form({ email: `ip${i}@example.com` }))).status, 200);
  assert.equal((await new Client(ctx.base).post('/api/contacts/guest', form({ email: 'ip9@example.com' }))).status, 429);
});

test('CONT-G6 運営の一覧に「ログイン前」として出て、返事はメールで届く（問い合わせの内容は入らない）', async () => {
  resetIp();
  await signup(ctx.base, { loginId: 'real_id_1' });
  const r = await new Client(ctx.base).post('/api/contacts/guest', form({ email: 'reply@example.com', loginId: 'real_id_1', body: 'ひみつの内容をここに書きました' }));
  const c = (await staff.get('/api/admin/contacts?status=all')).body.contacts.find((x) => x.id === r.body.id);
  assert.equal(c.guest, true);
  assert.equal(c.guestEmail, 'reply@example.com');
  assert.equal(c.guestMatch, true); // そのログインIDの人はいる
  sent.length = 0;
  const save = await staff.post(`/api/admin/contacts/${r.body.id}`, { status: 'done', reply: '先生に確認してから、仮パスワードをお伝えします。' });
  assert.equal(save.status, 200);
  assert.equal(save.body.mailed, true);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'reply@example.com');
  assert.ok(sent[0].text.includes('先生に確認してから'));
  assert.ok(!sent[0].text.includes('ひみつの内容'));
  assert.ok(sent[0].text.includes('ログインできないときのお問い合わせ'));
});

test('CONT-G7 ログインして送ったお問い合わせは、いままでどおり', async () => {
  const a = await signup(ctx.base);
  const r = await a.post('/api/contacts', { category: '不具合', body: 'ガチャが回らないことがあります' });
  assert.equal(r.status, 200);
  const c = (await staff.get('/api/admin/contacts?status=all')).body.contacts.find((x) => x.id === r.body.id);
  assert.equal(c.guest, false);
  assert.equal(c.username, a.user.username);
});
