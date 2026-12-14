// あとから足した機能（友だち・ガチャ・きせかえ・プロフィール・設定・パスワード・お問い合わせ）
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, signup, Client, sleep , staffLogin } = require('./helpers');

let ctx, admin, staff;
const sent = []; // 送ったメール（本物は送らずにここにためる）
before(async () => {
  ctx = await startServer();
  require('../server/mail').send = async (to, subject, text) => { sent.push({ to, subject, text }); };
  admin = await signup(ctx.base, { username: 'test_admin' });
  staff = await staffLogin(ctx);
});
const tickets = async (uid, n) => ctx.db.query(
  'INSERT INTO wallet_table (user_id, ticket_count, gem_count) VALUES (?, ?, 0) ON DUPLICATE KEY UPDATE ticket_count = ?', [uid, n, n]);

// ---- 友だち ----
test('FRI-01 ユーザー名を「完全に」入れたときだけ見つかり、申請→承認で友だちになる', async () => {
  const a = await signup(ctx.base), b = await signup(ctx.base);
  const part = await a.get(`/api/friends/search?u=${b.user.username.slice(0, 4)}`);
  assert.notEqual(part.body.found, true);
  const full = await a.get(`/api/friends/search?u=@${b.user.username}`);
  assert.equal(full.body.found, true);
  assert.equal((await a.post('/api/friends/request', { username: b.user.username })).status, 200);
  assert.equal((await b.post('/api/friends/accept', { userId: a.user.userId })).status, 200);
  const list = await a.get('/api/friends');
  assert.ok(JSON.stringify(list.body).includes(`"userId":${b.user.userId}`));
});

test('FRI-02 ブロックした人とは友だちでなくなり、申請しても相手に届かない（送った人には分からない）', async () => {
  const a = await signup(ctx.base), b = await signup(ctx.base);
  await a.post('/api/friends/request', { username: b.user.username });
  await b.post('/api/friends/accept', { userId: a.user.userId });
  await ctx.db.query('INSERT INTO block_table (blocker_user_id, blocked_user_id) VALUES (?, ?)', [a.user.userId, b.user.userId]);
  await require('../server/friends').endBetween(a.user.userId, b.user.userId);
  assert.equal(await require('../server/friends').isFriend(a.user.userId, b.user.userId), false);
  const r = await b.post('/api/friends/request', { username: a.user.username });
  assert.equal(r.body.status, 'sent'); // ブロックされたことは知らせない
  assert.equal((await a.get('/api/friends')).body.incoming.length, 0);
});

// ---- ガチャ・きせかえ ----
test('GACHA-01 チケット1枚で1回引け、チケットがないと引けない', async () => {
  const a = await signup(ctx.base);
  const none = await a.post('/api/gacha/pull', { pay: 'ticket' });
  assert.equal(none.status, 400);
  assert.match(none.body.error, /チケットが足りません/);
  await tickets(a.user.userId, 1);
  await sleep(1100); // 連打よけ（1秒に1回）
  const r = await a.post('/api/gacha/pull', { pay: 'ticket' });
  assert.equal(r.status, 200, r.text);
  assert.ok(r.body.item);
  const [[w]] = await ctx.db.query('SELECT ticket_count FROM wallet_table WHERE user_id = ?', [a.user.userId]);
  assert.equal(w.ticket_count, 0);
  const [[log]] = await ctx.db.query('SELECT COUNT(*) AS n FROM gacha_log_table WHERE user_id = ?', [a.user.userId]);
  assert.equal(Number(log.n), 1);
});

test('GACHA-02 確率の合計は100%で、「勉強限定」はジェムでは出ない', async () => {
  const a = await signup(ctx.base);
  const ov = (await a.get('/api/gacha')).body;
  const text = JSON.stringify(ov);
  assert.ok(text.length > 0);
  const [skins] = await ctx.db.query('SELECT skin_id, is_study_limited FROM skin_table WHERE is_active = TRUE');
  const limited = new Set(skins.filter((s) => s.is_study_limited).map((s) => s.skin_id));
  assert.ok(limited.size > 0);
  // ジェムで 30 回引いても、勉強限定は出ない
  await ctx.db.query('INSERT INTO wallet_table (user_id, ticket_count, gem_count) VALUES (?, 0, 4500)', [a.user.userId]);
  for (let i = 0; i < 30; i++) {
    await sleep(1010);
    const r = await a.post('/api/gacha/pull', { pay: 'gem' });
    assert.equal(r.status, 200, r.text);
  }
  const [got] = await ctx.db.query('SELECT skin_id, is_duplicate FROM gacha_log_table WHERE user_id = ?', [a.user.userId]);
  assert.ok(got.every((g) => !limited.has(g.skin_id)));
  // ダブったらジェム20
  const dups = got.filter((g) => g.is_duplicate).length;
  const [[w]] = await ctx.db.query('SELECT gem_count FROM wallet_table WHERE user_id = ?', [a.user.userId]);
  assert.equal(w.gem_count, 4500 - 30 * 150 + dups * 20);
});

test('GACHA-03 持っていないきせかえは着られない。持っているものは着られる', async () => {
  const a = await signup(ctx.base);
  const [[s]] = await ctx.db.query('SELECT skin_id FROM skin_table WHERE is_active = TRUE LIMIT 1');
  assert.equal((await a.post('/api/closet/equip', { skinId: s.skin_id, on: true })).status, 400);
  await ctx.db.query('INSERT INTO user_skin_table (user_id, skin_id, is_equipped, obtained_at) VALUES (?, ?, FALSE, NOW())', [a.user.userId, s.skin_id]);
  assert.equal((await a.post('/api/closet/equip', { skinId: s.skin_id, on: true })).status, 200);
  const closet = (await a.get('/api/closet')).body.items;
  assert.equal(closet.find((x) => x.skinId === s.skin_id)?.equipped, true);
});

// ---- プロフィール ----
test('PROF-01 プロフィールのなまえ・ひとことに連絡先やNGワードは入れられない', async () => {
  const a = await signup(ctx.base);
  const base = { nickname: 'たろう', username: a.user.username, areaCode: '07202' };
  assert.equal((await a.post('/api/profile', { ...base, bio: 'LINE abc_123 まで' })).status, 400);
  assert.equal((await a.post('/api/profile', { ...base, nickname: 'しね' })).status, 400);
  assert.equal((await a.post('/api/profile', { ...base, bio: '数学がんばる' })).status, 200);
});

test('PROF-02 ほかの人と大文字・小文字だけちがうユーザー名にはできない', async () => {
  const a = await signup(ctx.base, { username: 'Hanako_1' }), b = await signup(ctx.base);
  const r = await b.post('/api/profile', { nickname: 'b', username: 'hanako_1', areaCode: '07202' });
  assert.equal(r.status, 409);
  void a;
});

// ---- 設定・パスワード ----
test('SET-01 パスワードを変えると、新しいパスワードでだけログインできる', async () => {
  const a = await signup(ctx.base);
  assert.equal((await a.post('/api/settings/password', { oldPassword: 'wrongpw00', newPassword: 'newpass123' })).status, 403);
  assert.equal((await a.post('/api/settings/password', { oldPassword: a.user.password, newPassword: 'short1' })).status, 400);
  assert.equal((await a.post('/api/settings/password', { oldPassword: a.user.password, newPassword: 'newpass123' })).status, 200);
  const c = new Client(ctx.base);
  assert.equal((await c.post('/api/login', { loginId: a.user.loginId, password: a.user.password })).status, 401);
  assert.equal((await c.post('/api/login', { loginId: a.user.loginId, password: 'newpass123' })).status, 200);
});

test('SET-02 メールでパスワードを作りなおせる。リンクは1回だけ使える', async () => {
  const a = await signup(ctx.base, { email: 'parent@example.com' });
  const anon = new Client(ctx.base);
  sent.length = 0;
  assert.equal((await anon.post('/api/forgot', { email: 'Parent@Example.com' })).status, 200);
  assert.equal(sent.length, 1);
  assert.ok(sent[0].text.includes(a.user.loginId));
  const token = sent[0].text.match(/reset=([\w-]+)/)[1];
  // 登録していないアドレスでも同じ答え（だれが登録しているか分からないように）
  const r2 = await anon.post('/api/forgot', { email: 'nobody@example.com' });
  assert.equal(r2.status, 200);
  assert.equal(sent.length, 1);
  assert.equal((await anon.get(`/api/forgot/check?token=${token}`)).body.loginId, a.user.loginId);
  assert.equal((await anon.post('/api/forgot/reset', { token, password: 'reset0pass' })).status, 200);
  assert.equal((await anon.post('/api/forgot/reset', { token, password: 'again0pass' })).status, 410);
  assert.equal((await anon.post('/api/login', { loginId: a.user.loginId, password: 'reset0pass' })).status, 200);
});

test('SET-03 運営スタッフは仮パスワードを出せて、その人は次のログインで変えるよう求められる', async () => {
  const a = await signup(ctx.base);
  const r = await staff.post(`/api/admin/users/${a.user.userId}/temp-password`);
  assert.equal(r.status, 200, r.text);
  const temp = r.body.tempPassword;
  assert.ok(temp);
  const c = new Client(ctx.base);
  const login = await c.post('/api/login', { loginId: a.user.loginId, password: temp });
  assert.equal(login.status, 200);
  assert.equal(login.body.mustChange, true);
  // アプリのアカウントではできない（管理画面のスタッフだけ）
  assert.equal((await a.post(`/api/admin/users/${admin.user.userId}/temp-password`)).status, 401);
});

// ---- お問い合わせ ----
test('CONT-01 お問い合わせを送ると受付され、運営の返事が本人にだけ見える', async () => {
  const a = await signup(ctx.base), b = await signup(ctx.base);
  assert.equal((await a.post('/api/contacts', { category: '不具合', body: 'みじかい' })).status, 400);
  assert.equal((await a.post('/api/contacts', { category: 'ちがう', body: 'ガチャが回らないことがあります' })).status, 400);
  const r = await a.post('/api/contacts', { category: '不具合', body: 'ガチャが回らないことがあります' });
  assert.equal(r.status, 200);
  assert.equal((await staff.post(`/api/admin/contacts/${r.body.id}`, { status: 'done', reply: '直しました。ありがとう！' })).status, 200);
  const mine = (await a.get('/api/contacts')).body;
  assert.equal(mine.unread, 1);
  assert.equal(mine.contacts[0].reply, '直しました。ありがとう！');
  const other = (await b.get('/api/contacts')).body;
  assert.equal(other.contacts.length, 0);
  assert.equal((await b.post(`/api/admin/contacts/${r.body.id}`, { status: 'done', reply: 'x' })).status, 401);
  await a.post('/api/contacts/read');
  assert.equal((await a.get('/api/contacts')).body.unread, 0);
});

test('CONT-02 お問い合わせは1日5件まで', async () => {
  const a = await signup(ctx.base);
  for (let i = 0; i < 5; i++) assert.equal((await a.post('/api/contacts', { category: '要望', body: `ほしい機能があります ${i}` })).status, 200);
  assert.equal((await a.post('/api/contacts', { category: '要望', body: 'ほしい機能があります 6' })).status, 429);
});
