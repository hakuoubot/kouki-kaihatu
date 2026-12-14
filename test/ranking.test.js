// RANK: 月ごとの地区ランキング（記録 →「町の順位」）
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, signup, Client } = require('./helpers');

let ctx;
before(async () => { ctx = await startServer(); });

// 先月のある日に minutes 分の記録を入れる（今月のほかのテストとまざらないように）
const LAST = "DATE_FORMAT(CURDATE() - INTERVAL 1 MONTH, '%Y-%m-10 20:00:00')";
async function add(userId, minutes, when = LAST) {
  await ctx.db.query(
    `INSERT INTO study_session_table (user_id, room_id, seat_no, started_at, ended_at, study_minutes, tickets_earned, is_shared)
     VALUES (?, 1, 0, ${when}, ${when} + INTERVAL ? MINUTE, ?, 0, 0)`, [userId, minutes, minutes]);
}
async function town(code, n, minutesEach) {
  const people = [];
  for (let i = 0; i < n; i++) { const p = await signup(ctx.base, { areaCode: code }); people.push(p); await add(p.user.userId, minutesEach); }
  return people;
}
let lastMonth, aizu, kitakata, bange;
const get = async (c, m) => (await c.get('/api/ranking' + (m ? '?month=' + m : ''))).body;

test('RANK-01 1人あたりの時間でならぶ（人数の多い町が有利にならない）', async () => {
  aizu = await town('07202', 8, 60);      // 8人×60分 = 480分、1人あたり60分
  kitakata = await town('07208', 5, 90);  // 5人×90分 = 450分、1人あたり90分
  bange = await town('07421', 5, 60);     // 1人あたり60分（会津若松と同じ）
  const now = await get(aizu[0]);
  lastMonth = now.prev;
  const r = await get(aizu[0], lastMonth);
  assert.equal(r.month, lastMonth);
  assert.equal(r.final, true);
  assert.deepEqual(r.ranked.map((t) => t.code), ['07208', '07202', '07421']);
  assert.equal(r.ranked[0].perPerson, 90);
  assert.equal(r.ranked[1].minutes, 480);
});

test('RANK-02 1人あたりが同じ町は同じ順位', async () => {
  const r = await get(aizu[0], lastMonth);
  assert.deepEqual(r.ranked.map((t) => t.rank), [1, 2, 2]);
});

test('RANK-03 その月に勉強した人が5人未満の町は順位を出さず、名前だけ「順位なし」に出す', async () => {
  const few = await town('07423', 4, 300);
  const r = await get(few[0], lastMonth);
  assert.ok(!r.ranked.some((t) => t.code === '07423'));
  assert.deepEqual(r.hidden.map((t) => t.code), ['07423']);
  assert.equal(r.hidden[0].minutes, undefined, '時間や人数は出さない');
  assert.deepEqual(r.mine, { code: '07423', name: '柳津町', ranked: false });
});

test('RANK-04 自分の町の順位と、1つ上の町まで1人あたりあと何分か', async () => {
  const r = await get(aizu[0], lastMonth);
  assert.equal(r.mine.rank, 2);
  assert.equal(r.mine.of, 3);
  assert.equal(r.mine.aboveName, '喜多方市');
  assert.equal(r.mine.gap, 31); // 90 - 60 + 1 分で抜ける
  const top = await get(kitakata[0], lastMonth);
  assert.equal(top.mine.rank, 1);
  assert.equal(top.mine.gap, null);
});

test('RANK-05 月ごとに分かれる（今月の記録は先月の順位に入らない）', async () => {
  await add(bange[0].user.userId, 600, 'NOW() - INTERVAL 1 MINUTE');
  const prev = await get(bange[0], lastMonth);
  assert.equal(prev.ranked.find((t) => t.code === '07421').minutes, 300);
  const cur = await get(bange[0]);
  assert.equal(cur.final, false);
  assert.equal(cur.next, null, '来月はまだ見られない');
  assert.ok(!cur.ranked.some((t) => t.code === '07421'), '今月は1人だけなので順位なし');
});

test('RANK-06 おかしな月や未来の月は今月にする', async () => {
  const cur = await get(aizu[0]);
  for (const m of ['2099-01', '2026-13', 'abc']) assert.equal((await get(aizu[0], m)).month, cur.month);
});

test('RANK-07 ログインしていないと見られない', async () => {
  const r = await new Client(ctx.base).get('/api/ranking');
  assert.equal(r.status, 401);
});
