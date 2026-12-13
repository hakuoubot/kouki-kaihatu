// SAFE: ブロック・通報
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, signup, connect, join, sleep, Client } = require('./helpers');

let ctx;
const sockets = [];
before(async () => { ctx = await startServer(); });
after(() => sockets.forEach((s) => s.close()));
const open = async (c) => { const s = await connect(ctx.base, c); sockets.push(s); return s; };

async function pair() {
  const a = await signup(ctx.base), b = await signup(ctx.base);
  const sa = await open(a), sb = await open(b);
  await join(sa, 1, a.user.userId); await join(sb, 1, b.user.userId);
  sa.clear(); sb.clear();
  return { a, b, sa, sb };
}

test('SAFE-01 ブロックすると、おたがいの部屋・チャットに出なくなる（相手には知らせない）', async () => {
  const { a, b, sa, sb } = await pair();
  sa.emit('block', b.user.userId);
  await sa.waitFor('done_msg');
  const st = await sa.waitFor('state', (x) => !x.members.some((m) => m.userId === b.user.userId));
  assert.ok(st);
  await sb.waitFor('state', (x) => !x.members.some((m) => m.userId === a.user.userId));
  assert.equal(sb.events.done_msg, undefined); // B には何も知らせない
  sb.emit('chat', 'みえる？');
  await sleep(400);
  assert.equal(sa.events.chat, undefined);
  sa.close(); sb.close();
});

test('SAFE-02 ブロックした相手からの「がんばれ」は届かない', async () => {
  const { a, b, sa, sb } = await pair();
  sa.emit('block', b.user.userId); await sa.waitFor('done_msg');
  sb.emit('stamp', { to: a.user.userId, type: 1 });
  await sleep(400);
  assert.equal(sa.events.stamp, undefined);
  const [[n]] = await ctx.db.query('SELECT COUNT(*) AS n FROM stamp_table WHERE from_user_id = ?', [b.user.userId]);
  assert.equal(Number(n.n), 0);
  sa.close(); sb.close();
});

test('SAFE-03 ログインしなおしても、ブロックはつづいている', async () => {
  const { a, b, sa, sb } = await pair();
  sa.emit('block', b.user.userId); await sa.waitFor('done_msg');
  sa.close();
  const again = new Client(ctx.base);
  await again.post('/api/login', { loginId: a.user.loginId, password: a.user.password });
  const s2 = await open(again);
  const st = await join(s2, 1, a.user.userId);
  assert.ok(!st.members.some((m) => m.userId === b.user.userId));
  const list = await again.get('/api/blocks');
  assert.ok(list.body.some((x) => x.userId === b.user.userId));
  s2.close(); sb.close();
});

test('SAFE-04 ブロックを解除すると、また見える', async () => {
  const { a, b, sa, sb } = await pair();
  sa.emit('block', b.user.userId); await sa.waitFor('done_msg');
  assert.equal((await a.post(`/api/blocks/${b.user.userId}/unblock`)).status, 200);
  await sa.waitFor('state', (x) => x.members.some((m) => m.userId === b.user.userId));
  sb.emit('chat', 'またね');
  assert.equal((await sa.waitFor('chat')).body, 'またね');
  sa.close(); sb.close();
});

test('SAFE-05 通報すると理由とともに保存され、相手には知らせない', async () => {
  const { a, b, sa, sb } = await pair();
  sa.emit('report', { to: b.user.userId, reason: 2, detail: 'いやなことを言われた' });
  assert.match(await sa.waitFor('done_msg'), /通報しました/);
  const [[r]] = await ctx.db.query('SELECT reason, detail, status FROM report_table WHERE reporter_user_id = ?', [a.user.userId]);
  assert.equal(r.reason, 2);
  assert.equal(r.status, 1);
  await sleep(200);
  assert.equal(sb.events.done_msg, undefined);
  // 理由をえらばないと送れない
  sa.emit('report', { to: b.user.userId, reason: 99 });
  assert.match(await sa.waitFor('error_msg'), /理由/);
  sa.close(); sb.close();
});

test('SAFE-06 同じ人を同じ日に2回通報しても、1件として数える', async () => {
  const { a, b, sa, sb } = await pair();
  sa.emit('report', { to: b.user.userId, reason: 1 }); await sa.waitFor('done_msg');
  sa.clear('done_msg');
  sa.emit('report', { to: b.user.userId, reason: 3 }); await sa.waitFor('done_msg');
  const [[n]] = await ctx.db.query('SELECT COUNT(*) AS n FROM report_table WHERE reporter_user_id = ? AND target_user_id = ?', [a.user.userId, b.user.userId]);
  assert.equal(Number(n.n), 1);
  sa.close(); sb.close();
});

test('SAFE-07 「通報して、ブロックもする」を選ぶと、ブロックもされる', async () => {
  const { a, b, sa, sb } = await pair();
  sa.emit('report', { to: b.user.userId, reason: 4, alsoBlock: true }); await sa.waitFor('done_msg');
  const [[n]] = await ctx.db.query('SELECT COUNT(*) AS n FROM block_table WHERE blocker_user_id = ? AND blocked_user_id = ?', [a.user.userId, b.user.userId]);
  assert.equal(Number(n.n), 1);
  sa.close(); sb.close();
});

test('SAFE-08 自分自身はブロック・通報できない', async () => {
  const { a, sa, sb } = await pair();
  sa.emit('block', a.user.userId);
  sa.emit('report', { to: a.user.userId, reason: 1 });
  await sleep(400);
  const [[n1]] = await ctx.db.query('SELECT COUNT(*) AS n FROM block_table WHERE blocker_user_id = ?', [a.user.userId]);
  const [[n2]] = await ctx.db.query('SELECT COUNT(*) AS n FROM report_table WHERE reporter_user_id = ?', [a.user.userId]);
  assert.equal(Number(n1.n), 0);
  assert.equal(Number(n2.n), 0);
  sa.close(); sb.close();
});
