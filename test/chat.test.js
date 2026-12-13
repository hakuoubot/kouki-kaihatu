// CHAT: チャット・がんばれスタンプ
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, signup, connect, join, sleep } = require('./helpers');
const { mask, hasProblem } = require('../server/filter');

const M = '＊＊＊';

// ---- 連絡先・NGワードをかくす（server/filter.js だけを確かめる） ----
test('CHAT-02 「090-1234-5678」は ＊＊＊ になる', () => {
  assert.equal(mask('でんわ090-1234-5678だよ'), `でんわ${M}だよ`);
});
test('CHAT-03 全角・区切りなし・漢数字の電話番号も ＊＊＊ になる', () => {
  for (const t of ['０９０１２３４５６７８', '09012345678', '〇九〇一二三四五六七八', '090 1234 5678']) {
    assert.ok(mask(t).includes(M), t);
    assert.ok(!/\d{8}/.test(mask(t).replace(/\D/g, '')), t);
  }
});
test('CHAT-04 メールアドレスは ＊＊＊ になる', () => {
  assert.equal(mask('test@example.com にきて'), `${M} にきて`);
});
test('CHAT-05 @ID・「LINEのIDは〜」・URL は ＊＊＊ になる', () => {
  assert.ok(mask('@abc123 フォローして').startsWith(M));
  assert.ok(!mask('LINE abc_123 で').includes('abc_123'));
  assert.ok(!mask('インスタ: hanako.07').includes('hanako.07'));
  assert.ok(!mask('https://example.com/x を見て').includes('example.com'));
});
test('CHAT-06 NGワードは、ひらがな・カタカナのちがいがあってもかくす', () => {
  assert.ok(!mask('しね').includes('しね'));
  assert.ok(!mask('シネ').includes('シネ'));
  assert.ok(hasProblem('きもい'));
});
test('CHAT-07 「3時にやる」「数学1問目」「2026年12月」など、ふつうの数字はかくさない', () => {
  for (const t of ['3時にやる', '数学1問目', '2026年12月13日', '模試は600点', '1日3時間がんばる']) {
    assert.equal(mask(t), t);
  }
});

// ---- 部屋の中のチャット（Socket.IO） ----
let ctx;
const sockets = [];
before(async () => { ctx = await startServer(); });
after(() => sockets.forEach((s) => s.close()));
const open = async (c) => { const s = await connect(ctx.base, c); sockets.push(s); return s; };

async function pair(roomId = 1) {
  const a = await signup(ctx.base), b = await signup(ctx.base);
  const sa = await open(a), sb = await open(b);
  await join(sa, roomId, a.user.userId); await join(sb, roomId, b.user.userId);
  sa.clear(); sb.clear();
  return { a, b, sa, sb };
}

test('CHAT-01 送ったチャットが、同じ部屋の人にそのまま届く', async () => {
  const { a, sa, sb } = await pair();
  sa.emit('chat', 'こんばんは、数学がんばる');
  const msg = await sb.waitFor('chat');
  assert.equal(msg.body, 'こんばんは、数学がんばる');
  assert.equal(msg.userId, a.user.userId);
  sa.close(); sb.close();
});

test('CHAT-02b 連絡先は、相手に届く前にかくされ、DBにもかくした文で保存される', async () => {
  const { a, sa, sb } = await pair();
  sa.emit('chat', '090-1234-5678に電話して');
  const msg = await sb.waitFor('chat');
  assert.ok(!msg.body.includes('1234'));
  const [[row]] = await ctx.db.query('SELECT body FROM chat_message_table WHERE user_id = ? ORDER BY message_id DESC LIMIT 1', [a.user.userId]);
  assert.equal(row.body, msg.body);
  sa.close(); sb.close();
});

test('CHAT-08 41文字以上は40文字で切られる', async () => {
  const { sa, sb } = await pair();
  sa.emit('chat', 'あ'.repeat(60));
  assert.equal((await sb.waitFor('chat')).body.length, 40);
  sa.close(); sb.close();
});

test('CHAT-09 <script> などのHTMLは、画面で文字として出す（サーバーは文字のまま送る）', async () => {
  const { sa, sb } = await pair();
  sa.emit('chat', '<script>alert(1)</script>');
  assert.equal((await sb.waitFor('chat')).body, '<script>alert(1)</script>');
  // 画面側でチャットを textContent で出しているか（innerHTML に入れていないか）を確かめる
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'public', 'js', 'app.js'), 'utf8');
  assert.ok(!/innerHTML\s*[+]?=\s*[^;]*\.body\b/.test(src), 'チャットの本文を innerHTML に入れていない');
  sa.close(); sb.close();
});

test('CHAT-10 2秒以内につづけて送ると「少し待って」と出て、送られない', async () => {
  const { sa, sb } = await pair();
  sa.emit('chat', '1つめ');
  sa.emit('chat', '2つめ');
  assert.match(await sa.waitFor('error_msg'), /少し待って/);
  await sleep(300);
  assert.equal((sb.events.chat || []).length, 1);
  sa.close(); sb.close();
});

test('CHAT-11 人をタップして「がんばれ」を送ると、部屋のみんなにスタンプが出る（同じ人へは30秒に1回）', async () => {
  const { a, b, sa, sb } = await pair();
  sa.emit('stamp', { to: b.user.userId, type: 1 });
  const st = await sb.waitFor('stamp');
  assert.equal(st.from, a.user.userId);
  assert.equal(st.to, b.user.userId);
  assert.equal(st.label, 'がんばれ');
  sa.emit('stamp', { to: b.user.userId, type: 2 });
  assert.match(await sa.waitFor('error_msg'), /30秒/);
  sa.close(); sb.close();
});

test('CHAT-12 別の部屋のチャットは届かない', async () => {
  const a = await signup(ctx.base), b = await signup(ctx.base);
  const sa = await open(a), sb = await open(b);
  await join(sa, 1, a.user.userId); await join(sb, 2, b.user.userId);
  sa.emit('chat', 'となりの部屋から');
  await sleep(400);
  assert.equal(sb.events.chat, undefined);
  sa.close(); sb.close();
});

test('CHAT-13 全国の部屋では、ほかの人の名前は「名無しさん」になる', async () => {
  const { sa, sb } = await pair(2);
  sa.emit('chat', 'よろしく');
  assert.equal((await sb.waitFor('chat')).nickname, '名無しさん');
  sa.close(); sb.close();
});
