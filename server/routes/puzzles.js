// みんなでパズルの API（ピースをえらんで1問正解すると、そのピースが開く。友だちと協力 or ひとりで1枚の絵を完成させる）
//  GET  /api/puzzles                    参加中・さそわれた・完成したパズルの一覧、さそえる友だち
//  POST /api/puzzles                    {topic, size, solo, friendIds} はじめる（お題から問題をつくる）
//  GET  /api/puzzles/:id                ボードの状態（開いたピース・だれが何こ・挑戦中のピース）
//  POST /api/puzzles/:id/join | decline さそわれたパズルに参加する・ことわる
//  POST /api/puzzles/:id/leave          参加をやめる（友だちのパズル。はじめた人はやめられない）
//  POST /api/puzzles/:id/start          {pieceNo} ピースをえらぶ → 問題（答えは送らない）
//  POST /api/puzzles/:id/cancel         {pieceNo} えらぶのをやめる
//  POST /api/puzzles/:id/answer         {pieceNo, questionId, answer} 答える → 正解ならピースが開く
// 変わったら、参加している人に socket で 'puzzle_update' {puzzleId} を送る（画面は状態を取り直す）
const express = require('express');
const db = require('../db');
const live = require('../live');
const fr = require('../friends');
const filter = require('../filter');
const pz = require('../puzzle');

const router = express.Router();
router.use('/puzzles', (req, res, next) => (req.session.userId ? next() : res.status(401).json({ error: 'ログインしていません' })));
const fail = (status, msg) => Object.assign(new Error(msg), { status });
const wrap = (fn) => async (req, res) => {
  try { res.json(await fn(req, req.session.userId)); } catch (e) {
    if (!e.status) console.error(e);
    res.status(e.status || 500).json({ error: e.status ? e.message : 'エラーが起きました' });
  }
};

async function memberIds(pid, statuses = ['joined']) {
  const [rows] = await db.query('SELECT user_id FROM puzzle_member_table WHERE puzzle_id = ? AND status IN (?)', [pid, statuses]);
  return rows.map((r) => r.user_id);
}
async function notify(pid, extra) {
  if (!live.io) return;
  for (const uid of await memberIds(pid)) live.io.to(`user:${uid}`).emit('puzzle_update', { puzzleId: pid, ...extra });
}
// 期限がすぎたパズルは「期限ぎれ」にする
async function expire() {
  await db.query("UPDATE puzzle_table SET status = 'expired' WHERE status = 'playing' AND deadline_at IS NOT NULL AND deadline_at < NOW()");
}
// 自分が参加しているパズル（joined）を読む。なければ 404
async function load(pid, uid, allowInvited) {
  const [[p]] = await db.query(
    `SELECT p.*, m.status AS my_status FROM puzzle_table p JOIN puzzle_member_table m ON m.puzzle_id = p.puzzle_id AND m.user_id = ?
      WHERE p.puzzle_id = ?`, [uid, pid]);
  if (!p || !(p.my_status === 'joined' || (allowInvited && p.my_status === 'invited'))) throw fail(404, 'パズルが見つかりません');
  return p;
}
const brief = (p) => ({
  puzzleId: p.puzzle_id, topic: p.topic, pieceCount: p.piece_count, cols: p.grid_cols, rows: p.grid_rows, solo: !!p.is_solo,
  status: p.status, deadlineAt: p.deadline_at, doneAt: p.done_at, createdAt: p.created_at, sample: p.question_source === 'sample',
});

// ---------- 一覧 ----------
router.get('/puzzles', wrap(async (req, uid) => {
  await expire();
  const [rows] = await db.query(
    `SELECT p.*, m.status AS my_status, m.opened_count AS my_opened, o.nickname AS owner_name,
            (SELECT COUNT(*) FROM puzzle_piece_table x WHERE x.puzzle_id = p.puzzle_id) AS opened,
            (SELECT COUNT(*) FROM puzzle_member_table y WHERE y.puzzle_id = p.puzzle_id AND y.status = 'joined') AS members
       FROM puzzle_member_table m JOIN puzzle_table p ON p.puzzle_id = m.puzzle_id
       JOIN user_table o ON o.user_id = p.owner_user_id
      WHERE m.user_id = ? AND m.status IN ('joined', 'invited')
        AND (p.status = 'playing' OR p.done_at >= NOW() - INTERVAL 30 DAY OR p.created_at >= NOW() - INTERVAL 7 DAY)
      ORDER BY p.created_at DESC LIMIT 60`, [uid]);
  const item = (p) => ({ ...brief(p), owner: p.owner_name, mine: p.owner_user_id === uid, opened: Number(p.opened),
    members: Number(p.members), myOpened: p.my_opened, pictureName: p.status === 'done' ? pz.pictureName(p.picture_key) : null,
    pictureKey: p.status === 'done' ? p.picture_key : null });
  const ids = await fr.friendIds(uid);
  const [friends] = ids.length ? await db.query('SELECT user_id, nickname FROM user_table WHERE user_id IN (?) ORDER BY nickname', [ids]) : [[]];
  return {
    invites: rows.filter((p) => p.my_status === 'invited' && p.status === 'playing').map(item),
    playing: rows.filter((p) => p.my_status === 'joined' && p.status === 'playing').map(item),
    finished: rows.filter((p) => p.my_status === 'joined' && p.status !== 'playing').map(item),
    friends: friends.map((f) => ({ userId: f.user_id, nickname: f.nickname })),
    sizes: Object.keys(pz.SIZES).map(Number), maxMembers: pz.MAX_MEMBERS, sampleTopics: pz.SAMPLE_TOPICS, aiReady: pz.aiReady(),
    reward: { per: pz.REWARD_PER, sampleMax: pz.SAMPLE_REWARD_MAX },
  };
}));

// ---------- はじめる ----------
router.post('/puzzles', wrap(async (req, uid) => {
  const topic = String(req.body.topic || '').normalize('NFKC').trim();
  const size = Number(req.body.size), solo = !!req.body.solo;
  if (!topic) throw fail(400, 'お題を入れてね');
  if ([...topic].length > 20) throw fail(400, 'お題は20文字までです');
  if (filter.hasProblem(topic)) throw fail(400, 'このお題は使えません。勉強のお題を入れてね（連絡先や、人をきずつける言葉は使えません）');
  if (!pz.SIZES[size]) throw fail(400, 'ピースの数をえらんでね');
  let friendIds = [];
  if (!solo) {
    const mine = new Set(await fr.friendIds(uid));
    friendIds = [...new Set((req.body.friendIds || []).map(Number))].filter((id) => mine.has(id));
    if (!friendIds.length) throw fail(400, 'さそう友だちを1人以上えらんでね（ひとりなら「ひとりでパズル」へ）');
    if (friendIds.length > pz.MAX_MEMBERS - 1) throw fail(400, `さそえるのは${pz.MAX_MEMBERS - 1}人までです`);
  }
  // 作るとちゅうで失敗したパズル（参加者がいない）は数えない
  const [[cnt]] = await db.query(
    `SELECT SUM(status = 'playing') AS playing, SUM(created_at >= CURDATE()) AS today FROM puzzle_table p
      WHERE owner_user_id = ? AND EXISTS (SELECT 1 FROM puzzle_member_table m WHERE m.puzzle_id = p.puzzle_id)`, [uid]);
  if (Number(cnt.playing) >= pz.PLAYING_MAX) throw fail(400, `とちゅうのパズルが${pz.PLAYING_MAX}こあります。完成させるか、期限がすぎてからはじめてね`);
  if (Number(cnt.today) >= pz.PER_DAY) throw fail(400, `パズルをはじめられるのは1日${pz.PER_DAY}回までです`);

  const [cols, rows] = pz.SIZES[size];
  const [ins] = await db.query(
    `INSERT INTO puzzle_table (owner_user_id, topic, picture_key, grid_cols, grid_rows, piece_count, is_solo, status, question_source, deadline_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'playing', ?, ?)`,
    [uid, topic, pz.pickPicture(), cols, rows, size, solo, pz.aiReady() ? 'ai' : 'sample',
      !solo && size === 16 ? new Date(Date.now() + 3 * 86400000) : null]);
  const pid = ins.insertId;
  const drop = async () => {
    await db.query('DELETE FROM puzzle_question_table WHERE puzzle_id = ?', [pid]);
    await db.query('DELETE FROM puzzle_table WHERE puzzle_id = ?', [pid]);
  };
  // 問題をつくる（AI はまず少しだけ。のこりは遊んでいるあいだに足す）
  let r;
  try {
    r = await pz.addQuestions(pid, topic, Math.min(pz.FIRST_BATCH, size + pz.EXTRA), pz.aiReady() ? 'ai' : 'sample');
    if (!r.refused && !r.added) throw new Error('問題が1問も入りませんでした');
  } catch (e) {
    console.error('パズルを作れませんでした:', e.message);
    await drop().catch(() => {});
    throw fail(500, 'パズルを作れませんでした。少ししてから、もう一度ためしてね');
  }
  if (r.refused) {
    await drop();
    throw fail(400, 'このお題では問題をつくれませんでした。勉強のお題（例：英単語、日本史の鎌倉時代）にしてね');
  }
  if (!r.ai) await db.query("UPDATE puzzle_table SET question_source = 'sample' WHERE puzzle_id = ?", [pid]);
  await db.query('INSERT INTO puzzle_member_table (puzzle_id, user_id, status, joined_at) VALUES (?, ?, \'joined\', NOW())', [pid, uid]);
  if (friendIds.length) {
    await db.query('INSERT INTO puzzle_member_table (puzzle_id, user_id, status) VALUES ?', [friendIds.map((f) => [pid, f, 'invited'])]);
    const [[meRow]] = await db.query('SELECT nickname FROM user_table WHERE user_id = ?', [uid]);
    if (live.io) for (const f of friendIds) live.io.to(`user:${f}`).emit('puzzle_invite', { puzzleId: pid, from: meRow.nickname, topic, pieceCount: size });
  }
  return { puzzleId: pid, sample: !r.ai };
}));

// ---------- ボードの状態 ----------
router.get('/puzzles/:id', wrap(async (req, uid) => {
  await expire();
  const pid = Number(req.params.id);
  const p = await load(pid, uid, true);
  const [members] = await db.query(
    `SELECT m.user_id, m.status, m.opened_count, u.nickname FROM puzzle_member_table m JOIN user_table u ON u.user_id = m.user_id
      WHERE m.puzzle_id = ? AND m.status IN ('joined', 'invited') ORDER BY m.user_id = ? DESC, m.created_at, m.user_id`, [pid, p.owner_user_id]);
  const [pieces] = await db.query('SELECT piece_no, opened_by FROM puzzle_piece_table WHERE puzzle_id = ?', [pid]);
  return {
    ...brief(p), myStatus: p.my_status, ownerId: p.owner_user_id,
    pictureKey: p.picture_key, // 絵は画面で描く（開いたピースのところだけ見せる）
    pictureName: p.status === 'done' ? pz.pictureName(p.picture_key) : null, // 名前は完成するまでひみつ
    // tickets = 完成したときにもらえる（もらった）チケットの数
    members: members.map((m) => ({ userId: m.user_id, nickname: m.nickname, status: m.status, opened: m.opened_count,
      tickets: m.status === 'joined' ? pz.rewardOf(m.opened_count, p.question_source === 'sample') : 0 })),
    reward: { per: pz.REWARD_PER, max: p.question_source === 'sample' ? pz.SAMPLE_REWARD_MAX : null },
    opened: pieces.map((x) => [x.piece_no, x.opened_by]),
    locks: pz.locksFor(pid), cools: pz.coolsFor(pid, uid), lockMs: pz.LOCK_MS,
  };
}));

// ---------- さそわれたとき ----------
router.post('/puzzles/:id/join', wrap(async (req, uid) => {
  const pid = Number(req.params.id);
  const p = await load(pid, uid, true);
  if (p.status !== 'playing') throw fail(400, 'このパズルはもう終わっています');
  await db.query("UPDATE puzzle_member_table SET status = 'joined', joined_at = NOW() WHERE puzzle_id = ? AND user_id = ? AND status = 'invited'", [pid, uid]);
  await notify(pid);
  return { ok: true };
}));
router.post('/puzzles/:id/decline', wrap(async (req, uid) => {
  const pid = Number(req.params.id);
  await db.query("UPDATE puzzle_member_table SET status = 'declined' WHERE puzzle_id = ? AND user_id = ? AND status = 'invited'", [pid, uid]);
  await notify(pid);
  return { ok: true };
}));
router.post('/puzzles/:id/leave', wrap(async (req, uid) => {
  const pid = Number(req.params.id);
  const p = await load(pid, uid);
  if (p.owner_user_id === uid) throw fail(400, 'はじめた人は参加をやめられません');
  pz.releaseUser(pid, uid);
  await db.query("UPDATE puzzle_member_table SET status = 'declined' WHERE puzzle_id = ? AND user_id = ?", [pid, uid]);
  await notify(pid);
  return { ok: true };
}));

// ---------- ピースをえらぶ → 問題 ----------
router.post('/puzzles/:id/start', wrap(async (req, uid) => {
  const pid = Number(req.params.id), no = Number(req.body.pieceNo);
  const p = await load(pid, uid);
  if (p.status !== 'playing') throw fail(400, p.status === 'done' ? 'このパズルはもう完成しています' : 'このパズルは期限がすぎました');
  if (!Number.isInteger(no) || no < 0 || no >= p.piece_count) throw fail(400, 'ピースがありません');
  const [[opened]] = await db.query('SELECT 1 AS x FROM puzzle_piece_table WHERE puzzle_id = ? AND piece_no = ?', [pid, no]);
  if (opened) throw fail(409, 'このピースはもう開いています');
  const l = pz.lockOf(pid, no);
  if (l && l.userId !== uid) throw fail(409, 'ほかの人が挑戦中のピースです');
  const cool = pz.coolLeft(pid, no, uid);
  if (cool) throw fail(409, `このピースはあと${Math.ceil(cool / 1000)}秒えらべません。ほかのピースをどうぞ`);
  // 次の問題（足りなければくり返す）
  const [[cnt]] = await db.query('SELECT COUNT(*) AS n FROM puzzle_question_table WHERE puzzle_id = ?', [pid]);
  const total = Number(cnt.n);
  if (!total) throw fail(500, '問題がありません');
  // 番号そのものではなく「何番目か」で読む（番号がとんだり、かさなったりしていても、かならず1問読める）
  const nth = p.next_question_seq % total;
  await db.query('UPDATE puzzle_table SET next_question_seq = next_question_seq + 1 WHERE puzzle_id = ?', [pid]);
  const [[q]] = await db.query(
    'SELECT question_id, kind, question, choices, answer FROM puzzle_question_table WHERE puzzle_id = ? ORDER BY seq, question_id LIMIT 1 OFFSET ?',
    [pid, nth]);
  if (!q) throw fail(500, '問題を読めませんでした。もう一度ピースをえらんでね');
  pz.topUp({ ...p, next_question_seq: p.next_question_seq + 1 });
  pz.releaseUser(pid, uid);
  pz.locks.set(`${pid}:${no}`, { userId: uid, questionId: q.question_id, until: Date.now() + pz.LOCK_MS });
  await notify(pid, { lock: no });
  return {
    pieceNo: no, questionId: q.question_id, kind: q.kind, question: q.question, topic: p.topic,
    choices: q.kind === 'choice' ? JSON.parse(q.choices) : null,
    panels: q.kind === 'panel' ? pz.panels(q.answer) : null, // 文字ごとに4つ（どれが正しいかは送らない。答えそのものは送らない）
    limitSec: q.kind === 'choice' ? 20 : 30,
  };
}));
router.post('/puzzles/:id/cancel', wrap(async (req, uid) => {
  const pid = Number(req.params.id), no = Number(req.body.pieceNo);
  const l = pz.lockOf(pid, no);
  if (l && l.userId === uid) { pz.locks.delete(`${pid}:${no}`); await notify(pid); }
  return { ok: true };
}));

// ---------- 答える ----------
router.post('/puzzles/:id/answer', wrap(async (req, uid) => {
  const pid = Number(req.params.id), no = Number(req.body.pieceNo), qid = Number(req.body.questionId);
  const p = await load(pid, uid);
  const l = pz.lockOf(pid, no);
  // 時間切れ（ロックが切れた）でも、まだだれも開けていなければ答えは受けつける
  if (l && (l.userId !== uid || l.questionId !== qid)) throw fail(409, 'ほかの人が挑戦中のピースです');
  pz.locks.delete(`${pid}:${no}`);
  const [[q]] = await db.query('SELECT kind, answer, explanation FROM puzzle_question_table WHERE question_id = ? AND puzzle_id = ?', [qid, pid]);
  if (!q) throw fail(400, '問題が見つかりません');
  const given = String(req.body.answer ?? '').normalize('NFKC').trim();
  const ok = req.body.timeout ? false : given === q.answer.normalize('NFKC');
  const result = { ok, answer: q.answer, explanation: q.explanation || '', opened: false, done: false };
  if (!ok) {
    pz.cools.set(`${pid}:${no}:${uid}`, Date.now() + pz.COOL_MS);
    await notify(pid);
    return result;
  }
  if (p.status !== 'playing') return { ...result, note: 'このパズルはもう終わっています' };
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const [ins] = await conn.query(
      'INSERT IGNORE INTO puzzle_piece_table (puzzle_id, piece_no, opened_by, question_id, opened_at) VALUES (?, ?, ?, ?, NOW())', [pid, no, uid, qid]);
    if (!ins.affectedRows) { await conn.rollback(); return { ...result, note: 'ひと足先に、ほかの人がこのピースを開けました' }; }
    await conn.query('UPDATE puzzle_member_table SET opened_count = opened_count + 1 WHERE puzzle_id = ? AND user_id = ?', [pid, uid]);
    const [[c]] = await conn.query('SELECT COUNT(*) AS n FROM puzzle_piece_table WHERE puzzle_id = ?', [pid]);
    if (Number(c.n) >= p.piece_count) {
      const [up] = await conn.query("UPDATE puzzle_table SET status = 'done', done_at = NOW() WHERE puzzle_id = ? AND status = 'playing'", [pid]);
      if (up.affectedRows) {
        // 完成：はめたピースの数に合わせてチケット（20こごとに1枚。1こもはめていない人はなし。server/puzzle.js の rewardOf）
        const [ms] = await conn.query("SELECT user_id, opened_count FROM puzzle_member_table WHERE puzzle_id = ? AND status = 'joined'", [pid]);
        const give = ms.map((m) => [m.user_id, pz.rewardOf(m.opened_count, p.question_source === 'sample')]).filter((g) => g[1] > 0);
        if (give.length) await conn.query(
          'INSERT INTO wallet_table (user_id, ticket_count) VALUES ? ON DUPLICATE KEY UPDATE ticket_count = ticket_count + VALUES(ticket_count)', [give]);
        result.done = true;
        result.tickets = (give.find((g) => g[0] === uid) || [0, 0])[1];
      }
    }
    await conn.commit();
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
  result.opened = true;
  const [[meRow]] = await db.query('SELECT nickname FROM user_table WHERE user_id = ?', [uid]);
  await notify(pid, { openedBy: meRow.nickname, pieceNo: no, done: result.done });
  return result;
}));

module.exports = router;
