// 記録を残す期間：1年たったチャット・対応済みの通報を消す（server/retention.js、プライバシーポリシー第9条）
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, signup } = require('./helpers');

let ctx, db, retention;
before(async () => {
  ctx = await startServer();
  db = require('../server/db');
  retention = require('../server/retention');
});

test('RET-01 1年をすぎたチャットは消え、1年以内のチャットは残る', async () => {
  const a = await signup(ctx.base);
  const uid = a.user.userId;
  await db.query(
    `INSERT INTO chat_message_table (room_id, user_id, body, sent_at) VALUES
       (1, ?, 'old_chat', NOW() - INTERVAL 366 DAY), (1, ?, 'new_chat', NOW() - INTERVAL 364 DAY)`, [uid, uid]);
  await retention.purge();
  const [rows] = await db.query('SELECT body FROM chat_message_table WHERE user_id = ? ORDER BY body', [uid]);
  assert.deepEqual(rows.map((r) => r.body), ['new_chat']);
});

test('RET-02 1年をすぎても、まだ対応していない通報は残る。対応済みは消える', async () => {
  const a = await signup(ctx.base), b = await signup(ctx.base);
  const ins = (status, days) => db.query(
    `INSERT INTO report_table (reporter_user_id, target_user_id, room_id, reason, detail, also_blocked, status, created_at)
     VALUES (?, ?, 1, 1, ?, FALSE, ?, NOW() - INTERVAL ? DAY)`, [a.user.userId, b.user.userId, `s${status}_d${days}`, status, days]);
  await ins(3, 400); await ins(1, 400); await ins(2, 400); await ins(3, 100);
  await retention.purge();
  const [rows] = await db.query('SELECT detail FROM report_table WHERE reporter_user_id = ? ORDER BY detail', [a.user.userId]);
  assert.deepEqual(rows.map((r) => r.detail), ['s1_d400', 's2_d400', 's3_d100']);
});
