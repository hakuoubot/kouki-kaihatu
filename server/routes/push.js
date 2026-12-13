// プッシュ通知の登録と、友だちへの「もどってきて」
// Forest・Flora の「いっしょに集中」（だれかがスマホをさわると、みんなの木がかれる）を参考に、
// 勉強中に画面を閉じてしまった友だちへ「もどってきて」を送れるようにする。
//  GET  /api/push/key              通知の鍵（公開鍵）と、この人が登録している端末の数
//  POST /api/push/subscribe        {subscription, device}  この端末で通知を受けとる
//  POST /api/push/unsubscribe      {endpoint}               この端末では受けとらない
//  POST /api/comeback              {userId}  友だちに「もどってきて」
//     ・友だちで、いま席にすわったまま画面を閉じている（離席中）ときだけ
//     ・同じ友だちへは1分に1回。受けとる人へのプッシュ通知は1分に1回まで（何人から来ても1つにまとめる）
//     ・受けとる人が 設定 →「もどってきて」をオフにしていたら、プッシュ通知は出さない（部屋の中の表示だけ）
const express = require('express');
const db = require('../db');
const live = require('../live');
const push = require('../push');
const fr = require('../friends');

const router = express.Router();
const need = (req, res, next) => (req.session.userId ? next() : res.status(401).json({ error: 'ログインしていません' }));
const wrap = (fn) => async (req, res) => {
  try { await fn(req, res); } catch (e) { console.error(e); res.status(500).json({ error: 'エラーが起きました' }); }
};

router.get('/push/key', need, wrap(async (req, res) => {
  res.json({ publicKey: await push.publicKey(), devices: await push.count(req.session.userId) });
}));
router.post('/push/subscribe', need, wrap(async (req, res) => {
  const ok = await push.subscribe(req.session.userId, req.body?.subscription, req.body?.device);
  if (!ok) return res.status(400).json({ error: 'この端末では通知を受けとれません' });
  res.json({ ok: true, devices: await push.count(req.session.userId) });
}));
router.post('/push/unsubscribe', need, wrap(async (req, res) => {
  await push.unsubscribe(req.session.userId, req.body?.endpoint);
  res.json({ ok: true, devices: await push.count(req.session.userId) });
}));

const PAIR_GAP = 60 * 1000;      // 同じ友だちへは1分に1回
const PUSH_GAP = 60 * 1000;      // 受けとる人へのプッシュは1分に1回まで
const GROUP_MS = 10 * 60 * 1000; // 10分の間に送ってくれた人をまとめて出す
const pairAt = new Map();        // `${from}:${to}` -> 時刻
const inbox = new Map();         // to -> { names: Map(from -> {name, at}), pushedAt }

// いま to がいる部屋（すわっていて画面を閉じている）
function awayRoom(to) {
  for (const [roomId, r] of live.rooms) {
    const m = r.members.get(to);
    if (m && m.seat != null && !m.visibleSince) return { roomId, room: r, member: m };
  }
  return null;
}

router.post('/comeback', need, wrap(async (req, res) => {
  const from = req.session.userId, to = Number(req.body?.userId);
  if (!to || to === from) return res.status(400).json({ error: '送れません' });
  if (!(await fr.isFriend(from, to)) || (await fr.blockedEither(from, to))) return res.status(404).json({ error: '友だちではありません' });
  const away = awayRoom(to);
  if (!away) return res.status(400).json({ error: 'いまは勉強中か、部屋にいません' });
  const now = Date.now(), key = `${from}:${to}`;
  if (now - (pairAt.get(key) || 0) < PAIR_GAP) return res.status(429).json({ error: '同じ友だちへは1分に1回までです' });
  pairAt.set(key, now);

  const [[me]] = await db.query('SELECT nickname FROM user_table WHERE user_id = ?', [from]);
  await db.query('INSERT INTO stamp_table (from_user_id, to_user_id, room_id, stamp_type, sent_at) VALUES (?, ?, ?, 4, NOW())', [from, to, away.roomId]);

  // 部屋の人には、離席中のキャラの上に「もどってきて」を出す（ブロックの関係の人にはのぞく）
  const sender = { userId: from, blocks: await blocksOf(from) };
  for (const v of away.room.members.values()) {
    if (v.shard !== away.member.shard || (v.userId !== from && (v.blocks.has(from) || sender.blocks.has(v.userId)))) continue;
    live.io?.to(v.socketId).emit('stamp', { from, to, type: 4, label: 'もどってきて', fromName: away.room.anonymous ? '名無しさん' : me.nickname, quiet: true });
  }

  // 受けとる人: アプリにもどったときに出すお知らせ ＋ プッシュ通知
  const box = inbox.get(to) || { names: new Map(), pushedAt: 0 };
  box.names.set(from, { name: me.nickname, at: now });
  for (const [k, v] of box.names) if (now - v.at > GROUP_MS) box.names.delete(k);
  inbox.set(to, box);
  const names = [...box.names.values()].map((v) => v.name);
  const who = names.length > 2 ? `${names.slice(0, 2).join('さん・')}さんたち${names.length}人` : names.join('さん・') + 'さん';
  fr.notify(to, 'comeback', { from: me.nickname, names });

  let pushed = false;
  const [[t]] = await db.query('SELECT notify_comeback FROM user_table WHERE user_id = ?', [to]);
  if (t?.notify_comeback && now - box.pushedAt >= PUSH_GAP) {
    box.pushedAt = now;
    pushed = (await push.sendTo(to, {
      title: 'もどってきて！', body: `${who}が、勉強の席で待っています`, tag: 'comeback', url: '/?room=' + away.roomId,
    })) > 0;
  }
  res.json({ ok: true, pushed });
}));

async function blocksOf(userId) {
  const [rows] = await db.query(
    'SELECT blocker_user_id AS a, blocked_user_id AS b FROM block_table WHERE blocker_user_id = ? OR blocked_user_id = ?', [userId, userId]);
  return new Set(rows.map((x) => (x.a === userId ? x.b : x.a)));
}

module.exports = router;
module.exports.__reset = () => { pairAt.clear(); inbox.clear(); };
