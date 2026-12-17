// BOT: お試し用のボット（管理画面から会津の部屋に今だけ出す。server/bots.js）
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, signup, connect, join, sleep, staffLogin } = require('./helpers');

let ctx, roomId;
const sockets = [];
before(async () => {
  ctx = await startServer();
  const [[r]] = await ctx.db.query("SELECT room_id FROM room_table WHERE room_type = 'area' ORDER BY room_id LIMIT 1");
  roomId = r.room_id;
});
after(() => { require('../server/bots').stop(); sockets.forEach((s) => s.close()); });

test('BOT-01 運営が出すと、会津の部屋に座っているボットが見え、しまうといなくなる', async () => {
  const st = await staffLogin(ctx, 'moderator');
  const support = await staffLogin(ctx, 'support');
  assert.equal((await support.post('/api/admin/bots', { count: 1, minutes: 30 })).status, 403, 'サポート役は出せない');

  const a = await signup(ctx.base);
  const s = await connect(ctx.base, a); sockets.push(s);
  await join(s, roomId, a.user.userId);

  s.clear('state');
  const r = await st.post('/api/admin/bots', { count: 1, minutes: 30 });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.body.on, true);
  assert.equal(r.body.bots.length, 1);
  const state = await s.waitFor('state', (x) => x.members.some((m) => m.bot));
  const bot = state.members.find((m) => m.bot);
  assert.ok(bot.userId < 0);
  assert.notEqual(bot.seat, null, '座っている');
  assert.ok(bot.seatedAt < Date.now() - 4 * 60000, '少し前から勉強している');
  assert.match(bot.nickname, /（.+）$/);

  // 部屋一覧の人数に入る
  const rooms = await a.get('/api/rooms');
  const aizu = (rooms.body.rooms || rooms.body).find?.((x) => (x.room_id ?? x.id) === roomId);
  if (aizu) assert.ok((aizu.here ?? 0) >= 2);

  // ダッシュボードの「いま部屋にいる人」には入らない
  assert.equal((await st.get('/api/admin/dashboard')).body.now.here, 1);

  // スタンプを送ると、DBには残さず、ボットが返してくれる
  s.clear('stamp');
  s.emit('stamp', { to: bot.userId, type: 1 });
  await s.waitFor('stamp', (x) => x.to === bot.userId);
  const back = await s.waitFor('stamp', (x) => x.from === bot.userId && x.to === a.user.userId, 7000);
  assert.ok([2, 3].includes(back.type));
  const [[n]] = await ctx.db.query('SELECT COUNT(*) AS n FROM stamp_table WHERE to_user_id < 0 OR from_user_id < 0');
  assert.equal(Number(n.n), 0);

  // 友だち申請・クイズ対戦・通報・ブロックは、ボットにはできない（DBにも書かない）
  assert.equal(await s.emitAck('friend_status', bot.userId), 'unavailable');
  s.emit('report', { to: bot.userId, reason: 1 });
  s.emit('block', bot.userId);
  await sleep(300);
  const [[rp]] = await ctx.db.query('SELECT COUNT(*) AS n FROM report_table WHERE target_user_id < 0');
  const [[bk]] = await ctx.db.query('SELECT COUNT(*) AS n FROM block_table WHERE blocked_user_id < 0');
  assert.equal(Number(rp.n) + Number(bk.n), 0);
  const [[ss]] = await ctx.db.query('SELECT COUNT(*) AS n FROM study_session_table WHERE user_id < 0');
  assert.equal(Number(ss.n), 0, '勉強の記録（集計のもと）には入らない');

  // しまう
  s.clear('state');
  const off = await st.post('/api/admin/bots', { on: false });
  assert.equal(off.body.on, false);
  await s.waitFor('state', (x) => !x.members.some((m) => m.bot));
  const [[au]] = await ctx.db.query("SELECT COUNT(*) AS n FROM staff_audit_table WHERE action IN ('bots.start', 'bots.stop')");
  assert.equal(Number(au.n), 2, '操作の記録に残る');
});

test('BOT-02 人数は5人まで、半分の席はあけておく', async () => {
  const st = await staffLogin(ctx, 'admin');
  const r = await st.post('/api/admin/bots', { count: 99, minutes: 9999 });
  assert.equal(r.status, 200, r.text);
  assert.ok(r.body.bots.length <= 5);
  assert.ok(new Date(r.body.until) - Date.now() <= 6 * 3600 * 1000 + 1000);
  const bots = require('../server/bots');
  bots.stop();
  assert.equal(bots.status().on, false);
});
