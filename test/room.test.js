// ROOM: 自習室（入室・席・タイマー・部屋の公開範囲）
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, signup, connect, join, sleep, addStudyTime } = require('./helpers');

let ctx;
const sockets = [];
before(async () => { ctx = await startServer(); });
after(() => sockets.forEach((s) => s.close()));
const open = async (c) => { const s = await connect(ctx.base, c); sockets.push(s); return s; };
const AREA_ROOM = 1; // seed.sql の「会津地域の部屋」

test('ROOM-01/02 2人が同じ部屋に入ると、おたがいが見える', async () => {
  const a = await signup(ctx.base), b = await signup(ctx.base);
  const sa = await open(a), sb = await open(b);
  await join(sa, AREA_ROOM, a.user.userId);
  await join(sb, AREA_ROOM, b.user.userId);
  const st = await sa.waitFor('state', (x) => x.members.some((m) => m.userId === b.user.userId));
  assert.ok(st.members.some((m) => m.userId === a.user.userId));
  sa.close(); sb.close();
});

test('ROOM-03 空いている席に座ると、座った知らせと記録の開始が届く', async () => {
  const a = await signup(ctx.base);
  const s = await open(a);
  await join(s, AREA_ROOM, a.user.userId);
  s.emit('sit', 3);
  assert.deepEqual(await s.waitFor('sat'), { seat: 3 });
  const [[row]] = await ctx.db.query('SELECT seat_no, ended_at FROM study_session_table WHERE user_id = ?', [a.user.userId]);
  assert.equal(row.seat_no, 3);
  assert.equal(row.ended_at, null);
  s.close();
});

test('ROOM-04 ほかの人が座っている席には座れない', async () => {
  const a = await signup(ctx.base), b = await signup(ctx.base);
  const sa = await open(a), sb = await open(b);
  await join(sa, AREA_ROOM, a.user.userId); await join(sb, AREA_ROOM, b.user.userId);
  sa.emit('sit', 5); await sa.waitFor('sat');
  sb.emit('sit', 5);
  assert.match(await sb.waitFor('error_msg'), /使われています/);
  assert.equal(sb.events.sat, undefined);
  sa.close(); sb.close();
});

test('ROOM-05 2人がほぼ同時に同じ席を押しても、座れるのは1人だけ', async () => {
  const a = await signup(ctx.base), b = await signup(ctx.base);
  const sa = await open(a), sb = await open(b);
  await join(sa, AREA_ROOM, a.user.userId); await join(sb, AREA_ROOM, b.user.userId);
  sa.emit('sit', 7); sb.emit('sit', 7);
  await sleep(500);
  const sat = [sa, sb].filter((s) => s.events.sat).length;
  assert.equal(sat, 1);
  const [[n]] = await ctx.db.query('SELECT COUNT(*) AS n FROM study_session_table WHERE seat_no = 7 AND ended_at IS NULL');
  assert.equal(Number(n.n), 1);
  sa.close(); sb.close();
});

test('ROOM-06 座って25分たってから立つと、25分として記録される（チケットは30分ごと）', async () => {
  const a = await signup(ctx.base);
  const s = await open(a);
  await join(s, AREA_ROOM, a.user.userId);
  s.emit('sit', 0); await s.waitFor('sat');
  addStudyTime(ctx.live, AREA_ROOM, a.user.userId, 25);
  s.emit('stand');
  const res = await s.waitFor('result');
  assert.equal(res.minutes, 25);
  assert.equal(res.tickets, 0);
  const [[row]] = await ctx.db.query('SELECT study_minutes FROM study_session_table WHERE session_id = ?', [res.sessionId]);
  assert.equal(row.study_minutes, 25);
  // 60分ならチケット2枚
  s.clear('sat'); s.clear('result');
  s.emit('sit', 0); await s.waitFor('sat');
  addStudyTime(ctx.live, AREA_ROOM, a.user.userId, 60);
  s.emit('stand');
  assert.equal((await s.waitFor('result')).tickets, 2);
  const today = await a.get('/api/me/today');
  assert.equal(today.body.minutes, 85);
  s.close();
});

test('ROOM-07 座ったまま画面を閉じても、そこまでの時間が記録され、席が空く', async () => {
  const a = await signup(ctx.base), b = await signup(ctx.base);
  const sa = await open(a), sb = await open(b);
  await join(sa, AREA_ROOM, a.user.userId); await join(sb, AREA_ROOM, b.user.userId);
  sa.emit('sit', 9); await sa.waitFor('sat');
  addStudyTime(ctx.live, AREA_ROOM, a.user.userId, 10);
  sb.clear('state');
  sa.close();
  await sb.waitFor('state', (st) => !st.members.some((m) => m.userId === a.user.userId));
  await sleep(200);
  const [[row]] = await ctx.db.query('SELECT study_minutes, ended_at FROM study_session_table WHERE user_id = ?', [a.user.userId]);
  assert.equal(row.study_minutes, 10);
  assert.notEqual(row.ended_at, null);
  sb.emit('sit', 9);
  await sb.waitFor('sat');
  sb.close();
});

test('ROOM-08 別のアプリに行っている間は「離席中」で、その時間は数えない', async () => {
  const a = await signup(ctx.base), b = await signup(ctx.base);
  const sa = await open(a), sb = await open(b);
  await join(sa, AREA_ROOM, a.user.userId); await join(sb, AREA_ROOM, b.user.userId);
  sa.emit('sit', 10); await sa.waitFor('sat');
  addStudyTime(ctx.live, AREA_ROOM, a.user.userId, 20);
  sb.clear('state');
  sa.emit('visibility', false);
  const st = await sb.waitFor('state', (x) => x.members.find((m) => m.userId === a.user.userId)?.away);
  assert.equal(st.members.find((m) => m.userId === a.user.userId).away, true);
  // 離席中に30分たっても増えない
  const m = ctx.live.rooms.get(AREA_ROOM).members.get(a.user.userId);
  m.seatedAt -= 30 * 60000;
  sa.emit('visibility', true);
  sa.emit('stand');
  assert.equal((await sa.waitFor('result')).minutes, 20);
  sa.close(); sb.close();
});

test('ROOM-09 1日に数える勉強時間は12時間まで', async () => {
  const a = await signup(ctx.base);
  await ctx.db.query(
    `INSERT INTO study_session_table (user_id, room_id, seat_no, started_at, ended_at, study_minutes, tickets_earned, is_shared)
     VALUES (?, 1, 0, CURDATE() + INTERVAL 1 MINUTE, CURDATE() + INTERVAL 1 MINUTE, 700, 0, 0)`, [a.user.userId]);
  const s = await open(a);
  await join(s, AREA_ROOM, a.user.userId);
  s.emit('sit', 11); await s.waitFor('sat');
  addStudyTime(ctx.live, AREA_ROOM, a.user.userId, 90);
  s.emit('stand');
  assert.equal((await s.waitFor('result')).minutes, 20); // 720 - 700
  s.close();
});

test('ROOM-10 会津地域の部屋には、どの市町村の人でも入れる', async () => {
  const a = await signup(ctx.base, { areaCode: '07423' }); // 柳津町
  const s = await open(a);
  await join(s, AREA_ROOM, a.user.userId);
  s.close();
});

test('ROOM-11 プライベートの部屋は、さがしても出ず、ルームIDを入れた人だけが入れる', async () => {
  const owner = await signup(ctx.base), other = await signup(ctx.base);
  const r = await owner.post('/api/rooms', { name: 'ひみつ部屋', category: '受験', visibility: 'private' });
  assert.equal(r.status, 200, r.text);
  const roomId = r.body.room_id, code = r.body.room_code;
  assert.match(code, /^[A-Z0-9]{6}$/);
  const list = await other.get('/api/rooms');
  assert.ok(!list.body.some((x) => x.room_id === roomId), 'IDを知らない人の一覧には出ない');
  const so = await open(other);
  so.emit('join', roomId);
  assert.match(await so.waitFor('error_msg'), /入れません/);
  assert.equal((await other.post('/api/rooms/code', { code: 'ZZZZZZ' })).status, 404);
  assert.equal((await other.post('/api/rooms/code', { code: code.toLowerCase() })).status, 200);
  await join(so, roomId, other.user.userId);
  const list2 = await other.get('/api/rooms');
  assert.ok(list2.body.some((x) => x.room_id === roomId && x.joined), '一度入ったら「参加中の部屋」に出る');
  so.close();
});

test('ROOM-11b どの部屋にもルームIDがあり、だれでもの部屋もIDで入れる。公開範囲は2つだけ', async () => {
  const owner = await signup(ctx.base), other = await signup(ctx.base);
  const r = await owner.post('/api/rooms', { name: 'みんなの部屋', category: '受験', visibility: 'public' });
  assert.match(r.body.room_code, /^[A-Z0-9]{6}$/);
  const got = await other.post('/api/rooms/code', { code: r.body.room_code });
  assert.equal(got.status, 200); assert.equal(got.body.room_id, r.body.room_id);
  for (const v of ['code', 'friends']) {
    assert.equal((await owner.post('/api/rooms', { name: '前の公開範囲', category: '受験', visibility: v })).status, 400);
  }
  const all = await other.get('/api/rooms');
  assert.ok(all.body.every((x) => /^[A-Z0-9]{6}$/.test(x.room_code)), 'はじめからある部屋にもIDがある');
});

test('ROOM-12 12席がうまっていたら、13人目は入って見られるが座れない', async () => {
  const roomOwner = await signup(ctx.base);
  const r = await roomOwner.post('/api/rooms', { name: '満席テスト', category: '受験', visibility: 'public' });
  const roomId = r.body.room_id;
  const ss = [];
  for (let i = 0; i < 12; i++) {
    const c = await signup(ctx.base);
    const s = await open(c);
    await join(s, roomId, c.user.userId);
    s.emit('sit', i); await s.waitFor('sat');
    ss.push(s);
  }
  const late = await signup(ctx.base);
  const sl = await open(late);
  await join(sl, roomId, late.user.userId);
  for (let i = 0; i < 12; i++) {
    sl.clear('error_msg');
    sl.emit('sit', i);
    await sl.waitFor('error_msg');
  }
  sl.emit('sit', 12); // 13番目の席はない
  await sleep(200);
  assert.equal(sl.events.sat, undefined);
  ss.forEach((s) => s.close()); sl.close();
});

test('ROOM-13 自分が作った部屋は、だれもいないときに消せる（ほかの人は消せない）', async () => {
  const owner = await signup(ctx.base), other = await signup(ctx.base);
  const r = await owner.post('/api/rooms', { name: '消す部屋', category: '受験', visibility: 'public' });
  const roomId = r.body.room_id;
  assert.equal((await other.post(`/api/rooms/${roomId}/delete`)).status, 403);
  assert.equal((await owner.post(`/api/rooms/${roomId}/delete`)).status, 200);
});

test('ROOM-14 ふつうの人が作れる部屋は3つまで。名前に連絡先は入れられない', async () => {
  const owner = await signup(ctx.base);
  assert.equal((await owner.post('/api/rooms', { name: 'LINE abc123 の部屋', category: '受験', visibility: 'public' })).status, 400);
  for (let i = 0; i < 3; i++) assert.equal((await owner.post('/api/rooms', { name: `部屋${i}`, category: '受験', visibility: 'public' })).status, 200);
  const r = await owner.post('/api/rooms', { name: '部屋4', category: '受験', visibility: 'public' });
  assert.equal(r.status, 400);
  assert.match(r.body.error, /3つまで/);
});
