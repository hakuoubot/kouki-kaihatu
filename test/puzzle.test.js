// PZ: みんなでパズル（server/routes/puzzles.js・server/puzzle.js）
// AI（Claude API）は本物をよばず、同じ形で答えるにせものにさしかえる
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, signup, sleep } = require('./helpers');

// ---------- にせものの Claude API ----------
const fake = { calls: 0, delay: 0, make: null };
const ok = (questions) => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ ok: true, questions }) }] });
const choice = (i, long) => ({
  kind: 'choice', question: `問題${i}`, answer: long ? 'あ'.repeat(45) : `こたえ${i}`,
  choices: [long ? 'あ'.repeat(45) : `こたえ${i}`, `ちがう${i}a`, `ちがう${i}b`, `ちがう${i}c`], explanation: `解説${i}`,
});
class FakeAnthropic {
  constructor() {
    this.beta = { messages: { create: async (req) => {
      fake.calls += 1;
      if (fake.delay) await sleep(fake.delay);
      const n = Number((req.messages[0].content.match(/(\d+)問つくって/) || [])[1] || 10);
      return fake.make ? fake.make(n, req) : ok(Array.from({ length: n }, (_, i) => choice(fake.calls * 100 + i)));
    } } };
  }
}
const sdk = require.resolve('@anthropic-ai/sdk');
require.cache[sdk] = { id: sdk, filename: sdk, loaded: true, exports: FakeAnthropic };

let ctx;
before(async () => {
  ctx = await startServer();
});
const useAi = (on) => { process.env.ANTHROPIC_API_KEY = on ? 'test-key' : ''; };
const reset = () => { fake.calls = 0; fake.delay = 0; fake.make = null; };
async function seqs(pid) {
  const [rows] = await ctx.db.query('SELECT seq FROM puzzle_question_table WHERE puzzle_id = ? ORDER BY seq', [pid]);
  return rows.map((r) => r.seq);
}

test('PZ-01 ひとりパズル（サンプル問題）を作って、16ピースを全部開けると完成する', async () => {
  useAi(false); reset();
  const a = await signup(ctx.base);
  const [[w0]] = await ctx.db.query('SELECT COALESCE(SUM(ticket_count), 0) AS n FROM wallet_table WHERE user_id = ?', [a.user.userId]);
  const mk = await a.post('/api/puzzles', { topic: '英単語', size: 16, solo: true });
  assert.equal(mk.status, 200, mk.text);
  assert.equal(mk.body.sample, true);
  const pid = mk.body.puzzleId;
  const [qs] = await ctx.db.query('SELECT question_id, answer FROM puzzle_question_table WHERE puzzle_id = ?', [pid]);
  const answers = new Map(qs.map((q) => [q.question_id, q.answer]));
  let done = false;
  for (let no = 0; no < 16; no++) {
    const s = await a.post(`/api/puzzles/${pid}/start`, { pieceNo: no });
    assert.equal(s.status, 200, s.text);
    assert.equal(s.body.answer, undefined, '答えは送らない');
    const r = await a.post(`/api/puzzles/${pid}/answer`, { pieceNo: no, questionId: s.body.questionId, answer: answers.get(s.body.questionId) });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.body.ok, true);
    assert.equal(r.body.opened, true);
    done = r.body.done;
  }
  assert.equal(done, true, 'さいごのピースで完成');
  const b = await a.get(`/api/puzzles/${pid}`);
  assert.equal(b.body.status, 'done');
  assert.ok(b.body.pictureName, '完成すると絵の名前が出る');
  const [[w1]] = await ctx.db.query('SELECT COALESCE(SUM(ticket_count), 0) AS n FROM wallet_table WHERE user_id = ?', [a.user.userId]);
  assert.equal(Number(w1.n), Number(w0.n) + 1, 'チケットが1枚ふえる');
});

test('PZ-02 問題の番号がとんでいたり、かさなっていたりしても、ピースをえらぶと毎回問題が出る', async () => {
  useAi(false); reset();
  const a = await signup(ctx.base);
  const mk = await a.post('/api/puzzles', { topic: '英単語', size: 16, solo: true });
  assert.equal(mk.status, 200, mk.text);
  const pid = mk.body.puzzleId;
  // 前に起きうる形：とちゅうの番号がとび（4〜8 がない）、同じ番号が2つある
  await ctx.db.query('UPDATE puzzle_question_table SET seq = seq + 5 WHERE puzzle_id = ? AND seq >= 4', [pid]);
  await ctx.db.query(
    `INSERT INTO puzzle_question_table (puzzle_id, seq, kind, question, choices, answer, explanation)
     SELECT puzzle_id, seq, kind, question, choices, answer, explanation FROM puzzle_question_table WHERE puzzle_id = ? AND seq = 2`, [pid]);
  const [[cnt]] = await ctx.db.query('SELECT COUNT(*) AS n FROM puzzle_question_table WHERE puzzle_id = ?', [pid]);
  for (let i = 0; i < Number(cnt.n) * 2 + 1; i++) {
    const s = await a.post(`/api/puzzles/${pid}/start`, { pieceNo: i % 16 });
    assert.equal(s.status, 200, `${i}回目: ${s.text}`);
    assert.ok(s.body.question);
    await a.post(`/api/puzzles/${pid}/cancel`, { pieceNo: i % 16 });
  }
});

test('PZ-03 AI の問題に長すぎる選択肢があっても、パズルは作れて、その問題だけ入らない', async () => {
  useAi(true); reset();
  fake.make = (n) => ok(Array.from({ length: n }, (_, i) => choice(i, i === 3)));
  const a = await signup(ctx.base);
  const mk = await a.post('/api/puzzles', { topic: '現代文', size: 16, solo: true });
  assert.equal(mk.status, 200, mk.text);
  assert.equal(mk.body.sample, false, 'AI の問題');
  const [rows] = await ctx.db.query('SELECT answer FROM puzzle_question_table WHERE puzzle_id = ?', [mk.body.puzzleId]);
  assert.equal(rows.length, 11, '12問のうち、長すぎる1問はとばす');
  assert.ok(rows.every((r) => r.answer.length <= 40));
  assert.deepEqual(await seqs(mk.body.puzzleId), [...Array(11).keys()], '番号は0からつづけて');
  useAi(false);
});

test('PZ-04 まとめて保存できない問題があっても、1問ずつ入れて、入らない問題だけとばす', async () => {
  useAi(true); reset();
  // DB の答えの長さを一時的に短くして、保存できない問題をわざと作る
  await ctx.db.query('ALTER TABLE puzzle_question_table MODIFY COLUMN answer VARCHAR(8) NOT NULL');
  try {
    // 4問に1問は、答えが9文字（入らない）。ほかは2〜3文字
    const long = (i) => `ながいこたえです${i}`;
    fake.make = (n) => ok(Array.from({ length: n }, (_, i) => (i % 4 === 0
      ? { ...choice(i), answer: long(i), choices: [long(i), `b${i}`, `c${i}`, `d${i}`] }
      : { ...choice(i), answer: `a${i}`, choices: [`a${i}`, `b${i}`, `c${i}`, `d${i}`] })));
    const a = await signup(ctx.base);
    const mk = await a.post('/api/puzzles', { topic: '英単語', size: 16, solo: true });
    assert.equal(mk.status, 200, mk.text);
    const pid = mk.body.puzzleId;
    const [rows] = await ctx.db.query('SELECT answer FROM puzzle_question_table WHERE puzzle_id = ?', [pid]);
    assert.equal(rows.length, 9, '答えが9文字の3問だけとばす');
    assert.deepEqual(await seqs(pid), [...Array(9).keys()], '番号は0からつづけて');
    const s = await a.post(`/api/puzzles/${pid}/start`, { pieceNo: 0 });
    assert.equal(s.status, 200, s.text);
  } finally {
    await ctx.db.query('ALTER TABLE puzzle_question_table MODIFY COLUMN answer VARCHAR(40) NOT NULL');
    useAi(false);
  }
});

test('PZ-05 問題を足しているあいだに続けてピースをえらんでも、問題は1回しか足さない（番号もかさならない）', async () => {
  useAi(true); reset();
  const a = await signup(ctx.base);
  const mk = await a.post('/api/puzzles', { topic: '日本史', size: 16, solo: true });
  assert.equal(mk.status, 200, mk.text);
  const pid = mk.body.puzzleId;
  assert.equal(fake.calls, 1);
  fake.delay = 300; // AI がゆっくり答える
  // 1つめ：のこり11問なので、まだ足さない
  assert.equal((await a.post(`/api/puzzles/${pid}/start`, { pieceNo: 0 })).status, 200);
  await sleep(100);
  // 2つめ・3つめを同時に（ダブルクリックなど）：のこりが10問以下になるので、足しはじめる
  const [s1, s2] = await Promise.all([1, 2].map((no) => a.post(`/api/puzzles/${pid}/start`, { pieceNo: no })));
  assert.equal(s1.status, 200, s1.text);
  assert.equal(s2.status, 200, s2.text);
  await sleep(1200);
  assert.equal(fake.calls, 2, 'AI にたのむのは、はじめと、足すときの1回だけ');
  const list = await seqs(pid);
  assert.deepEqual(list, [...Array(list.length).keys()], '番号は0からつづけて、かさならない');
  assert.equal(list.length, 16 + 30, 'ピース数＋30問まで');
  useAi(false);
});

test('PZ-06 作るとちゅうで失敗したパズルは、とちゅうのパズルの数に入らない', async () => {
  useAi(false); reset();
  const a = await signup(ctx.base);
  // 参加者のいない「とちゅう」のパズル（前に作るとちゅうでエラーになって残ったもの）が10こある
  for (let i = 0; i < 10; i++) {
    await ctx.db.query(
      `INSERT INTO puzzle_table (owner_user_id, topic, picture_key, grid_cols, grid_rows, piece_count, is_solo, status, question_source, created_at)
       VALUES (?, '英単語', 'spring', 4, 4, 16, TRUE, 'playing', 'ai', NOW() - INTERVAL 2 DAY)`, [a.user.userId]);
  }
  const mk = await a.post('/api/puzzles', { topic: '英単語', size: 16, solo: true });
  assert.equal(mk.status, 200, mk.text);
});

test('PZ-07 AI がお題をことわったら、勉強のお題にしてねと出て、パズルは残らない', async () => {
  useAi(true); reset();
  fake.make = () => ({ stop_reason: 'refusal', content: [] });
  const a = await signup(ctx.base);
  const [[before]] = await ctx.db.query('SELECT COUNT(*) AS n FROM puzzle_table WHERE owner_user_id = ?', [a.user.userId]);
  const mk = await a.post('/api/puzzles', { topic: 'なにかのお題', size: 16, solo: true });
  assert.equal(mk.status, 400);
  assert.match(mk.body.error, /勉強のお題/);
  const [[after]] = await ctx.db.query('SELECT COUNT(*) AS n FROM puzzle_table WHERE owner_user_id = ?', [a.user.userId]);
  assert.equal(Number(after.n), Number(before.n));
  useAi(false);
});

// ---------- 完成したときのチケット ----------
const tickets = async (uid) => {
  const [[w]] = await ctx.db.query('SELECT COALESCE(SUM(ticket_count), 0) AS n FROM wallet_table WHERE user_id = ?', [uid]);
  return Number(w.n);
};
// さいごの1ピースのこして、ほかのピースを先にはめておく（plan = [[だれが, 何こ], …]）
async function prefill(pid, plan) {
  const rows = []; let no = 0;
  for (const [uid, n] of plan) {
    for (let i = 0; i < n; i++) rows.push([pid, no++, uid, null, new Date()]);
    await ctx.db.query('UPDATE puzzle_member_table SET opened_count = ? WHERE puzzle_id = ? AND user_id = ?', [n, pid, uid]);
  }
  await ctx.db.query('INSERT INTO puzzle_piece_table (puzzle_id, piece_no, opened_by, question_id, opened_at) VALUES ?', [rows]);
  return no; // のこりのピースの番号
}
async function solveOne(u, pid, no) {
  const s = await u.post(`/api/puzzles/${pid}/start`, { pieceNo: no });
  assert.equal(s.status, 200, s.text);
  const [[q]] = await ctx.db.query('SELECT answer FROM puzzle_question_table WHERE question_id = ?', [s.body.questionId]);
  const r = await u.post(`/api/puzzles/${pid}/answer`, { pieceNo: no, questionId: s.body.questionId, answer: q.answer });
  assert.equal(r.status, 200, r.text);
  return r.body;
}

test('PZ-08 完成したときのチケットは、はめたピースの数に合わせる（20こごとに1枚、1こもはめていない人はなし）', async () => {
  useAi(true); reset();
  const [a, b, c, d] = await Promise.all([0, 1, 2, 3].map(() => signup(ctx.base)));
  const mk = await a.post('/api/puzzles', { topic: '現代文', size: 100, solo: true });
  assert.equal(mk.status, 200, mk.text);
  assert.equal(mk.body.sample, false, 'AI の問題');
  const pid = mk.body.puzzleId;
  // 友だちとのパズルにする：B・C は参加中、D はさそわれたまま
  await ctx.db.query('UPDATE puzzle_table SET is_solo = FALSE WHERE puzzle_id = ?', [pid]);
  await ctx.db.query('INSERT INTO puzzle_member_table (puzzle_id, user_id, status, joined_at) VALUES ?',
    [[[pid, b.user.userId, 'joined', new Date()], [pid, c.user.userId, 'joined', new Date()], [pid, d.user.userId, 'invited', null]]]);
  const last = await prefill(pid, [[a.user.userId, 27], [b.user.userId, 72]]);
  const before = await Promise.all([a, b, c, d].map((u) => tickets(u.user.userId)));
  const r = await solveOne(b, pid, last); // B がさいごの1こをはめる → B は 73こ
  assert.equal(r.done, true, 'さいごのピースで完成');
  assert.equal(r.tickets, 4, 'B は 73こ → 4枚');
  const after = await Promise.all([a, b, c, d].map((u) => tickets(u.user.userId)));
  assert.deepEqual(after.map((n, i) => n - before[i]), [2, 4, 0, 0], 'A 27こ→2枚、B 73こ→4枚、C 0こ→なし、D さそわれただけ→なし');
  const g = await a.get(`/api/puzzles/${pid}`);
  assert.equal(g.body.status, 'done');
  assert.deepEqual(g.body.reward, { per: 20, max: null });
  const byUser = Object.fromEntries(g.body.members.map((m) => [m.userId, m.tickets]));
  assert.equal(byUser[a.user.userId], 2);
  assert.equal(byUser[b.user.userId], 4);
  assert.equal(byUser[c.user.userId], 0);
  useAi(false);
});

test('PZ-09 サンプルの問題のパズルは、たくさんはめてもチケットは1枚まで', async () => {
  useAi(false); reset();
  const a = await signup(ctx.base);
  const mk = await a.post('/api/puzzles', { topic: '英単語', size: 100, solo: true });
  assert.equal(mk.status, 200, mk.text);
  assert.equal(mk.body.sample, true);
  const pid = mk.body.puzzleId;
  const last = await prefill(pid, [[a.user.userId, 99]]);
  const before = await tickets(a.user.userId);
  const r = await solveOne(a, pid, last);
  assert.equal(r.done, true);
  assert.equal(r.tickets, 1, '100こはめても1枚');
  assert.equal(await tickets(a.user.userId), before + 1);
  const g = await a.get(`/api/puzzles/${pid}`);
  assert.deepEqual(g.body.reward, { per: 20, max: 1 });
  const list = await a.get('/api/puzzles');
  assert.deepEqual(list.body.reward, { per: 20, sampleMax: 1 });
});

// ---------- 同じ問題が出ないように ----------
// ピースをえらんで問題を見て、答えずにとじる（出た問題をおぼえておく）
async function peek(u, pid, no) {
  const s = await u.post(`/api/puzzles/${pid}/start`, { pieceNo: no });
  assert.equal(s.status, 200, s.text);
  await u.post(`/api/puzzles/${pid}/cancel`, { pieceNo: no });
  return { id: s.body.questionId, text: s.body.question };
}

test('PZ-10 正解した問題は、問題を使い切ったあとも二度と出ない（正解していない問題はくり返し出る）', async () => {
  useAi(true); reset();
  const a = await signup(ctx.base);
  const mk = await a.post('/api/puzzles', { topic: '現代文', size: 16, solo: true });
  assert.equal(mk.status, 200, mk.text);
  const pid = mk.body.puzzleId;
  const solved = new Set();
  for (let no = 0; no < 4; no++) {
    const s = await a.post(`/api/puzzles/${pid}/start`, { pieceNo: no });
    const [[q]] = await ctx.db.query('SELECT answer FROM puzzle_question_table WHERE question_id = ?', [s.body.questionId]);
    const r = await a.post(`/api/puzzles/${pid}/answer`, { pieceNo: no, questionId: s.body.questionId, answer: q.answer });
    assert.equal(r.body.opened, true);
    solved.add(s.body.questionId);
  }
  // 16+30=46問を使い切って、さらに出す
  const seen = [];
  for (let i = 0; i < 80; i++) { seen.push((await peek(a, pid, 4)).id); if (i === 2) await sleep(300); }
  assert.ok(seen.every((id) => !solved.has(id)), '正解した問題は出ない');
  const [[cnt]] = await ctx.db.query('SELECT COUNT(*) AS n FROM puzzle_question_table WHERE puzzle_id = ?', [pid]);
  assert.equal(Number(cnt.n), 46, '問題は16+30問まで');
  assert.ok(seen.length > new Set(seen).size, '正解していない問題は、使い切ったあともう一度出る');
  useAi(false);
});

test('PZ-11 同じ文の問題が2回入っているパズル（前の不具合で作られたもの）でも、同じ問題は1つしか出ない', async () => {
  useAi(true); reset();
  const a = await signup(ctx.base);
  const mk = await a.post('/api/puzzles', { topic: '現代文', size: 16, solo: true });
  assert.equal(mk.status, 200, mk.text);
  const pid = mk.body.puzzleId;
  // 前の不具合：同時に問題を足して、同じような問題が同じ番号でもう1組入った
  await ctx.db.query(
    `INSERT INTO puzzle_question_table (puzzle_id, seq, kind, question, choices, answer, explanation)
     SELECT puzzle_id, seq, kind, CONCAT(question, '？'), choices, answer, explanation FROM puzzle_question_table WHERE puzzle_id = ?`, [pid]);
  await ctx.db.query("UPDATE puzzle_table SET question_source = 'sample' WHERE puzzle_id = ?", [pid]); // 足さない（数をかぞえやすく）
  const got = [];
  for (let i = 0; i < 30; i++) got.push(await peek(a, pid, 0));
  const idsByText = new Map();
  for (const g of got) { const k = g.text.replace(/？$/, ''); idsByText.set(k, new Set([...(idsByText.get(k) || []), g.id])); }
  assert.equal(idsByText.size, 12, '12問とも出る');
  assert.ok([...idsByText.values()].every((ids) => ids.size === 1), '同じ文の問題は、どちらか1つだけが出る');
  // 1問正解したら、そのもう1つのほうも出ない
  const s = await a.post(`/api/puzzles/${pid}/start`, { pieceNo: 1 });
  const [[q]] = await ctx.db.query('SELECT answer FROM puzzle_question_table WHERE question_id = ?', [s.body.questionId]);
  await a.post(`/api/puzzles/${pid}/answer`, { pieceNo: 1, questionId: s.body.questionId, answer: q.answer });
  const after = [];
  for (let i = 0; i < 30; i++) after.push(await peek(a, pid, 0));
  assert.ok(after.every((g) => g.text.replace(/？$/, '') !== s.body.question.replace(/？$/, '')), '正解した問題と同じ文の問題は出ない');
});

test('PZ-12 AI が前と同じ問題をつくっても入れない。足すときに AI が失敗しても、お題とちがうサンプルの問題はまぜない', async () => {
  useAi(true); reset();
  const same = (n) => ok(Array.from({ length: n }, (_, i) => choice(i % 12)));
  fake.make = same; // いつも 問題0〜11 と同じ問題をつくる
  const a = await signup(ctx.base);
  const mk = await a.post('/api/puzzles', { topic: '現代文', size: 16, solo: true });
  assert.equal(mk.status, 200, mk.text);
  const pid = mk.body.puzzleId;
  for (let i = 0; i < 3; i++) await peek(a, pid, 0); // のこりが10問以下 → 足しはじめる
  await sleep(300);
  assert.equal(fake.calls, 2, 'AI に足してとたのんだ');
  let [rows] = await ctx.db.query('SELECT question FROM puzzle_question_table WHERE puzzle_id = ?', [pid]);
  assert.equal(rows.length, 12, '同じ問題ばかりだったので、1問も足さない');
  // 足せなかったあとは1分待つ（ピースをえらぶたびに AI をよばない）
  for (let i = 0; i < 3; i++) await peek(a, pid, 0);
  await sleep(200);
  assert.equal(fake.calls, 2);
  // AI が失敗したとき：サンプルの問題（英単語など）は入らない
  const b = await signup(ctx.base);
  fake.make = null;
  const mk2 = await b.post('/api/puzzles', { topic: '現代文', size: 16, solo: true });
  const pid2 = mk2.body.puzzleId;
  fake.make = () => { throw new Error('AI が答えない'); };
  for (let i = 0; i < 3; i++) await peek(b, pid2, 0);
  await sleep(300);
  [rows] = await ctx.db.query('SELECT question FROM puzzle_question_table WHERE puzzle_id = ?', [pid2]);
  assert.equal(rows.length, 12, 'サンプルの問題は足さない');
  assert.ok(rows.every((r) => /^問題\d+$/.test(r.question)));
  useAi(false);
});

test('PZ-13 まちがえた（とじた）問題は、5問以上あとで、もう一度出る', async () => {
  useAi(true); reset();
  const a = await signup(ctx.base);
  const mk = await a.post('/api/puzzles', { topic: '現代文', size: 16, solo: true });
  assert.equal(mk.status, 200, mk.text);
  const pid = mk.body.puzzleId;
  const got = [];
  for (let i = 0; i < 10; i++) got.push((await peek(a, pid, 0)).id);
  assert.equal(new Set(got.slice(0, 9)).size, 9, 'はじめの9回は新しい問題');
  assert.ok(got.slice(0, 4).includes(got[9]), '10回目は、5問以上前にとじた問題をもう一度');
  useAi(false);
});
