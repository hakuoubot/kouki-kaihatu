// BACK: 友だちへの「もどってきて」とプッシュ通知
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, signup, connect, join, sleep } = require('./helpers');

let ctx, push;
const pushed = [];
const sockets = [];
before(async () => {
  ctx = await startServer();
  push = require('../server/push');
  push.sender = async (sub, body) => {
    if (sub.endpoint.includes('gone')) throw Object.assign(new Error('gone'), { statusCode: 410 });
    pushed.push({ endpoint: sub.endpoint, ...JSON.parse(body) });
  };
});
beforeEach(() => { pushed.length = 0; require('../server/routes/push').__reset(); });
after(() => sockets.forEach((s) => s.close()));
const open = async (c) => { const s = await connect(ctx.base, c); sockets.push(s); return s; };
const sub = (name) => ({ endpoint: `https://push.example.com/${name}`, keys: { p256dh: 'BPk'.padEnd(87, 'x'), auth: 'auth1234' } });

async function friends() {
  const a = await signup(ctx.base), b = await signup(ctx.base);
  await a.post('/api/friends/request', { username: b.user.username });
  await b.post('/api/friends/accept', { userId: a.user.userId });
  return { a, b };
}
// b が席にすわってから画面を閉じる（離席中）
async function bAway(b) {
  const s = await open(b);
  await join(s, 1, b.user.userId);
  s.clear('sat');
  s.emit('sit', Math.floor(Math.random() * 12)); await s.waitFor('sat').catch(async () => { s.emit('sit', 11); await s.waitFor('sat'); });
  s.emit('visibility', false);
  await sleep(150);
  return s;
}

test('BACK-01 通知の鍵を出し、この端末を登録・解除できる（おかしな登録は断る）', async () => {
  const a = await signup(ctx.base);
  const k = await a.get('/api/push/key');
  assert.equal(k.status, 200);
  assert.ok(k.body.publicKey.length > 40);
  assert.equal(k.body.devices, 0);
  assert.equal((await a.post('/api/push/subscribe', { subscription: { endpoint: 'http://not-https', keys: { p256dh: 'x', auth: 'y' } } })).status, 400);
  const r = await a.post('/api/push/subscribe', { subscription: sub('a1'), device: 'iPhone Safari' });
  assert.equal(r.body.devices, 1);
  // 同じ鍵が2回目も返る（DBに保存している）
  assert.equal((await a.get('/api/push/key')).body.publicKey, k.body.publicKey);
  assert.equal((await a.post('/api/push/unsubscribe', { endpoint: sub('a1').endpoint })).body.devices, 0);
});

test('BACK-02 離席中の友だちに「もどってきて」を送ると、記録され、通知が届く', async () => {
  const { a, b } = await friends();
  await b.post('/api/push/subscribe', { subscription: sub('b-phone') });
  const sb = await bAway(b);
  sb.clear('comeback');
  const r = await a.post('/api/comeback', { userId: b.user.userId });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.body.pushed, true);
  assert.equal(pushed.length, 1);
  assert.equal(pushed[0].title, 'もどってきて！');
  assert.ok(pushed[0].body.includes(a.user.nickname));
  const got = await sb.waitFor('comeback');
  assert.equal(got.from, a.user.nickname);
  const [[row]] = await ctx.db.query('SELECT stamp_type, room_id FROM stamp_table WHERE from_user_id = ? AND to_user_id = ?', [a.user.userId, b.user.userId]);
  assert.equal(row.stamp_type, 4);
  assert.equal(row.room_id, 1);
  sb.close();
});

test('BACK-03 友だちでない人・勉強中（画面を開いている）の人・自分には送れない', async () => {
  const { a, b } = await friends();
  const stranger = await signup(ctx.base);
  const sb = await bAway(b);
  assert.equal((await stranger.post('/api/comeback', { userId: b.user.userId })).status, 404);
  assert.equal((await a.post('/api/comeback', { userId: a.user.userId })).status, 400);
  sb.emit('visibility', true); await sleep(150);
  const r = await a.post('/api/comeback', { userId: b.user.userId });
  assert.equal(r.status, 400);
  assert.match(r.body.error, /勉強中/);
  sb.close();
});

test('BACK-04 同じ友だちへは1分に1回。何人から来ても、通知は1分に1回にまとめる', async () => {
  const { a, b } = await friends();
  const c = await signup(ctx.base);
  await c.post('/api/friends/request', { username: b.user.username });
  await b.post('/api/friends/accept', { userId: c.user.userId });
  await b.post('/api/push/subscribe', { subscription: sub('b2') });
  const sb = await bAway(b);
  assert.equal((await a.post('/api/comeback', { userId: b.user.userId })).status, 200);
  assert.equal((await a.post('/api/comeback', { userId: b.user.userId })).status, 429);
  const r = await c.post('/api/comeback', { userId: b.user.userId });
  assert.equal(r.status, 200);
  assert.equal(r.body.pushed, false); // 1分以内なので通知はまとめる
  assert.equal(pushed.length, 1);
  sb.close();
});

test('BACK-05 「もどってきて」の通知をオフにしている人には、プッシュ通知を出さない', async () => {
  const { a, b } = await friends();
  await b.post('/api/push/subscribe', { subscription: sub('b3') });
  await b.post('/api/settings/notify', { key: 'comeback', on: false });
  const sb = await bAway(b);
  const r = await a.post('/api/comeback', { userId: b.user.userId });
  assert.equal(r.status, 200);
  assert.equal(r.body.pushed, false);
  assert.equal(pushed.length, 0);
  sb.close();
});

test('BACK-06 届かなくなった端末（410）は、登録を消す', async () => {
  const { a, b } = await friends();
  await b.post('/api/push/subscribe', { subscription: sub('gone-old') });
  await b.post('/api/push/subscribe', { subscription: sub('b-new') });
  const sb = await bAway(b);
  await a.post('/api/comeback', { userId: b.user.userId });
  const [rows] = await ctx.db.query('SELECT endpoint FROM push_subscription_table WHERE user_id = ?', [b.user.userId]);
  assert.deepEqual(rows.map((r) => r.endpoint), [sub('b-new').endpoint]);
  sb.close();
});

test('BACK-07 友だちの一覧では、席で画面を閉じている友だちが「離席中」になる', async () => {
  const { a, b } = await friends();
  const sb = await bAway(b);
  const f = (await a.get('/api/friends')).body.friends.find((x) => x.userId === b.user.userId);
  assert.equal(f.presence, 'away');
  sb.close();
});

test('BACK-08 退会すると、通知の登録も消える', async () => {
  const a = await signup(ctx.base);
  await a.post('/api/push/subscribe', { subscription: sub('bye') });
  await a.post('/api/settings/delete', { password: a.user.password, confirm: true });
  const [[n]] = await ctx.db.query('SELECT COUNT(*) AS n FROM push_subscription_table WHERE endpoint = ?', [sub('bye').endpoint]);
  assert.equal(Number(n.n), 0);
});
