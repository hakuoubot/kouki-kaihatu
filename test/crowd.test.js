// CROWD: 大人数対策（1つの部屋に人が集まりすぎたら号室に分ける・歩いた人の分だけ送る・まとめて送る）
// テストでは1号室を3人にして試す（本番は30人）
process.env.ROOM_SHARD_MAX = '3';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, signup, connect, join, sleep } = require('./helpers');

let ctx, owner;
const sockets = [];
before(async () => { ctx = await startServer(); owner = await signup(ctx.base); });
after(() => sockets.forEach((s) => s.close()));
const open = async (c) => { const s = await connect(ctx.base, c); sockets.push(s); return s; };
let n = 0;
async function newRoom() {
  const r = await owner.post('/api/rooms', { name: `混雑${++n}`, category: '受験', visibility: 'public' });
  if (r.status !== 200) { // 作れる部屋の数の上限 → 別の人で作る
    owner = await signup(ctx.base);
    return newRoom();
  }
  return r.body.room_id;
}
// k 人を部屋に入れる。[{c, s, st(入ったときの state)}]
async function enter(roomId, k, opts = {}) {
  const out = [];
  for (let i = 0; i < k; i++) {
    const c = opts.clients?.[i] || await signup(ctx.base);
    const s = await open(c);
    const st = await join(s, roomId, c.user.userId);
    out.push({ c, s, st, id: c.user.userId });
  }
  return out;
}
const last = (s, roomId) => [...(s.events.state || [])].reverse().find((x) => x.roomId === roomId);

test('CROWD-01 1号室がいっぱいなら2号室に入り、同じ号室の人だけが見える', async () => {
  const room = await newRoom();
  const p = await enter(room, 5);
  assert.deepEqual(p.map((x) => x.st.shard), [1, 1, 1, 2, 2]);
  await sleep(200);
  const s1 = last(p[0].s, room), s2 = last(p[4].s, room);
  assert.equal(s1.members.length, 3);
  assert.equal(s2.members.length, 2);
  assert.equal(s1.shards, 2);
  assert.equal(s2.total, 5);
  assert.ok(!s2.members.some((m) => m.userId === p[0].id));
});

test('CROWD-02 席は号室ごと（1号室で使われている席に、2号室の人は座れる）', async () => {
  const room = await newRoom();
  const p = await enter(room, 4);
  p[0].s.emit('sit', 0); await p[0].s.waitFor('sat');
  p[1].s.clear('error_msg'); p[1].s.emit('sit', 0);
  assert.equal(await p[1].s.waitFor('error_msg'), 'その席は使われています');
  p[3].s.emit('sit', 0);
  assert.deepEqual(await p[3].s.waitFor('sat'), { seat: 0 });
});

test('CROWD-03 チャットは号室をまたいで部屋全体に届く', async () => {
  const room = await newRoom();
  const p = await enter(room, 4);
  p[3].s.emit('chat', '2号室からこんばんは');
  const got = await p[0].s.waitFor('chat', (c) => c.body === '2号室からこんばんは');
  assert.equal(got.userId, p[3].id);
});

test('CROWD-04 歩いたときは、同じ号室の人に「その人の位置」だけが届く（部屋全員分は送りなおさない）', async () => {
  const room = await newRoom();
  const p = await enter(room, 4);
  await sleep(200);
  p.forEach((x) => { x.s.clear('state'); x.s.clear('moved'); });
  p[0].s.emit('move', { x: 5, y: 5 });
  assert.deepEqual(await p[1].s.waitFor('moved'), { roomId: room, userId: p[0].id, pos: [5, 5] });
  await sleep(250);
  assert.equal((p[1].s.events.state || []).length, 0, '部屋全員分の state は来ない');
  assert.equal((p[3].s.events.moved || []).length, 0, '2号室の人には届かない');
});

test('CROWD-05 短い間に何度も変わっても、部屋の様子はまとめて送る', async () => {
  const room = await newRoom();
  const p = await enter(room, 2);
  p[1].s.emit('sit', 3); await p[1].s.waitFor('sat');
  await sleep(200);
  p[0].s.clear('state');
  for (let i = 0; i < 6; i++) p[1].s.emit('visibility', i % 2 === 1);
  await sleep(300);
  const got = p[0].s.events.state || [];
  assert.ok(got.length >= 1 && got.length <= 2, `state は ${got.length} 回`);
  assert.equal(got[got.length - 1].members.find((m) => m.userId === p[1].id).away, false);
});

test('CROWD-06 スタンプは同じ号室の人にだけ送れる', async () => {
  const room = await newRoom();
  const p = await enter(room, 4);
  p[3].s.clear('stamp'); p[0].s.clear('stamp');
  p[0].s.emit('stamp', { to: p[3].id, type: 1 });
  p[0].s.emit('stamp', { to: p[1].id, type: 1 });
  await p[1].s.waitFor('stamp', (x) => x.to === p[1].id);
  await sleep(200);
  assert.equal((p[3].s.events.stamp || []).length, 0);
});

test('CROWD-07 友だちがいる号室にあきがあれば、そこに入る', async () => {
  const room = await newRoom();
  const p = await enter(room, 4); // 1号室3人・2号室1人（p[3]）
  const friend = await signup(ctx.base);
  await friend.post('/api/friends/request', { username: p[3].c.user.username });
  await p[3].c.post('/api/friends/accept', { userId: friend.user.userId });
  p[2].s.emit('leave'); p[2].s.close(); await sleep(150); // 1号室にあきができる
  const [f] = await enter(room, 1, { clients: [friend] });
  assert.equal(f.st.shard, 2, '友だちのいる2号室');
  const [x] = await enter(room, 1);
  assert.equal(x.st.shard, 1, '友だちがいなければ、あきのある1号室');
});

test('CROWD-08 部屋一覧の人数は部屋全体、席の数は号室の数だけふえる', async () => {
  const room = await newRoom();
  await enter(room, 4);
  const r = (await owner.get('/api/rooms')).body.find((x) => x.room_id === room);
  assert.equal(r.here, 4);
  assert.equal(r.shards, 2);
  assert.equal(r.capacity, 24);
});
