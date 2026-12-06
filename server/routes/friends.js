// 友だちの API
//  GET  /api/friends                 自分のユーザー名・友だちの数・届いた申請・送った申請・知り合いかもしれない人・友だちリスト
//  GET  /api/friends/search?u=名前   @ユーザー名の完全一致でだけ探す（名前の一部では探せない）
//  POST /api/friends/request         {username} 友だち申請（相手からも来ていたら、そのまま友だち）
//  POST /api/friends/accept          {userId}   届いた申請を承認
//  POST /api/friends/decline         {userId}   届いた申請を削除（相手には知らせない）
//  POST /api/friends/remove          {userId}   友だちを解除・送った申請を取り消す
//  POST /api/friends/invite          {userId, roomId} いまつながっている友だちを部屋にさそう
//  POST /api/friends/invite/accept   {roomId}   さそわれた部屋に入る（ルームコードの部屋でも入れるようにする）
//  GET  /api/friends/timeline        友だちの記録（本人がタイムラインに出しているものだけ）
// ブロックした人・された人は、どこにも出ない（探しても「見つかりません」）
const express = require('express');
const db = require('../db');
const avatarLib = require('../avatar');
const fr = require('../friends');

const router = express.Router();
router.use('/friends', (req, res, next) => (req.session.userId ? next() : res.status(401).json({ error: 'ログインしていません' })));

const PRESENCE = { studying: '勉強中', away: '勉強中（画面を閉じています）', in_room: '部屋にいる', online: 'オンライン', offline: 'オフライン' };
const NOT_BLOCKED = (col) => `NOT EXISTS (SELECT 1 FROM block_table b WHERE (b.blocker_user_id = ? AND b.blocked_user_id = ${col})
                                              OR (b.blocker_user_id = ${col} AND b.blocked_user_id = ?))`;

// 一覧に出す人の形（市町村は本人が「表示する」にしているときだけ）
async function people(rows, withPresence) {
  const avs = await avatarLib.loadMany(rows.map((r) => r.user_id));
  return rows.map((r) => {
    const p = { userId: r.user_id, nickname: r.nickname, username: r.username, town: r.show_town ? r.area_name || '' : '',
      avatar: avs.get(r.user_id) || null };
    if (withPresence) { p.presence = fr.presence(r.user_id); p.presenceText = PRESENCE[p.presence]; }
    return p;
  });
}
const USER_COLS = 'u.user_id, u.nickname, u.username, u.show_town, a.area_name';
const myName = async (uid) => (await db.query('SELECT nickname FROM user_table WHERE user_id = ?', [uid]))[0][0]?.nickname || '';

router.get('/friends', async (req, res) => {
  const uid = req.session.userId;
  const [[me]] = await db.query('SELECT username FROM user_table WHERE user_id = ?', [uid]);
  const ids = await fr.friendIds(uid);
  const [friendRows] = ids.length ? await db.query(
    `SELECT ${USER_COLS} FROM user_table u LEFT JOIN area_table a USING (area_code) WHERE u.user_id IN (?) ORDER BY u.nickname`, [ids]) : [[]];
  // 届いた申請・送った申請（返事待ち）
  const pend = (dir) => db.query(
    `SELECT ${USER_COLS} FROM friend_table f JOIN user_table u ON u.user_id = f.${dir === 'in' ? 'from' : 'to'}_user_id AND u.is_deleted = FALSE
       LEFT JOIN area_table a ON a.area_code = u.area_code
      WHERE f.status = 1 AND f.${dir === 'in' ? 'to' : 'from'}_user_id = ? AND ${NOT_BLOCKED('u.user_id')}
      ORDER BY f.request_id DESC LIMIT 50`, [uid, uid, uid]);
  const [[inRows], [outRows]] = await Promise.all([pend('in'), pend('out')]);
  // 知り合いかもしれない人：この2週間に、地域の部屋で同じ時間に勉強した人
  const [sugRows] = await db.query(
    `SELECT ${USER_COLS}, MAX(s2.started_at) AS last FROM study_session_table s1
       JOIN room_table r ON r.room_id = s1.room_id AND r.room_type = 'area'
       JOIN study_session_table s2 ON s2.room_id = s1.room_id AND s2.user_id <> s1.user_id
            AND s2.started_at < COALESCE(s1.ended_at, NOW()) AND COALESCE(s2.ended_at, NOW()) > s1.started_at
       JOIN user_table u ON u.user_id = s2.user_id AND u.is_deleted = FALSE
       LEFT JOIN area_table a ON a.area_code = u.area_code
      WHERE s1.user_id = ? AND s1.started_at >= NOW() - INTERVAL 14 DAY AND ${NOT_BLOCKED('u.user_id')}
        AND NOT EXISTS (SELECT 1 FROM friend_table f WHERE (f.status IN (1, 2) OR f.responded_at >= NOW() - INTERVAL 7 DAY)
              AND ((f.from_user_id = ? AND f.to_user_id = u.user_id) OR (f.from_user_id = u.user_id AND f.to_user_id = ?)))
      GROUP BY u.user_id, u.nickname, u.username, u.show_town, a.area_name ORDER BY last DESC LIMIT 5`, [uid, uid, uid, uid, uid]);
  const [friends, incoming, sent, suggest] = await Promise.all([
    people(friendRows, true), people(inRows), people(outRows), people(sugRows)]);
  // 勉強中の友だちを上に
  const order = { studying: 0, away: 1, in_room: 2, online: 3, offline: 4 };
  friends.sort((x, y) => order[x.presence] - order[y.presence]);
  res.json({ username: me?.username || '', count: friends.length, max: fr.FRIEND_MAX, friends, incoming, sent, suggest });
});

// 名前を総当たりで探されないように、1分に20回まで
const searchTimes = new Map();
router.get('/friends/search', async (req, res) => {
  const uid = req.session.userId;
  const now = Date.now();
  const t = (searchTimes.get(uid) || []).filter((x) => now - x < 60000);
  if (t.length >= 20) return res.status(429).json({ error: '少し待ってから探してください' });
  t.push(now); searchTimes.set(uid, t);
  const q = String(req.query.u || '').normalize('NFKC').trim().replace(/^@/, '');
  if (!/^[A-Za-z0-9_]{4,15}$/.test(q)) return res.json({ found: false });
  const [[u]] = await db.query(
    `SELECT ${USER_COLS} FROM user_table u LEFT JOIN area_table a USING (area_code)
      WHERE LOWER(u.username) = LOWER(?) AND u.is_deleted = FALSE AND ${NOT_BLOCKED('u.user_id')}`, [q, uid, uid]);
  if (!u) return res.json({ found: false });
  if (u.user_id === uid) return res.json({ found: true, self: true });
  const [p] = await people([u]);
  res.json({ found: true, user: p, status: (await fr.relation(uid, u.user_id)).status });
});

router.post('/friends/request', async (req, res) => {
  const uid = req.session.userId;
  const name = String((req.body || {}).username || '').normalize('NFKC').trim().replace(/^@/, '');
  const [[u]] = /^[A-Za-z0-9_]{4,15}$/.test(name)
    ? await db.query('SELECT user_id, nickname FROM user_table WHERE LOWER(username) = LOWER(?) AND is_deleted = FALSE', [name]) : [[]];
  if (!u) return res.status(404).json({ error: 'その人は見つかりませんでした' });
  const r = await fr.request(uid, u.user_id, await myName(uid));
  if (r.error) return res.status(400).json({ error: r.error });
  res.json({ status: r.status, nickname: u.nickname });
});

const target = (req) => Number((req.body || {}).userId);
router.post('/friends/accept', async (req, res) => {
  const uid = req.session.userId, other = target(req);
  if (await fr.blockedEither(uid, other)) return res.status(404).json({ error: 'その申請はありません' });
  if (!(await fr.accept(uid, other, await myName(uid)))) return res.status(404).json({ error: 'その申請はありません' });
  res.json({ status: 'friend' });
});
router.post('/friends/decline', async (req, res) => {
  await fr.decline(req.session.userId, target(req));
  res.json({ status: 'none' });
});
router.post('/friends/remove', async (req, res) => {
  await fr.endBetween(req.session.userId, target(req));
  res.json({ status: 'none' });
});

// さそう：いまつながっている友だちにだけ届く。ルームコードの部屋は、さそわれた人も入れるようにする
const invites = new Map();   // 招待された人の userId -> Map(roomId -> 期限)
const inviteAt = new Map();  // `${from}:${to}` -> 最後にさそった時刻（同じ人へは1分に1回）
router.post('/friends/invite', async (req, res) => {
  const uid = req.session.userId, other = target(req), roomId = Number((req.body || {}).roomId);
  if (!(await fr.isFriend(uid, other)) || (await fr.blockedEither(uid, other))) return res.status(404).json({ error: '友だちではありません' });
  const [[room]] = await db.query('SELECT * FROM room_table WHERE room_id = ?', [roomId]);
  const { canJoin } = require('./rooms');
  if (!room || !(await canJoin(room, uid))) return res.status(404).json({ error: 'その部屋はありません' });
  if (room.visibility === 'friends' && room.owner_user_id !== other && !(await canJoin(room, other))) {
    return res.status(400).json({ error: 'この部屋は、作った人の友だちだけが入れます' });
  }
  if (fr.presence(other) === 'offline') return res.status(400).json({ error: 'いまオフラインなので、さそえません' });
  const key = `${uid}:${other}`;
  if (Date.now() - (inviteAt.get(key) || 0) < 60000) return res.status(429).json({ error: '同じ人をさそうのは1分に1回までです' });
  inviteAt.set(key, Date.now());
  if (!invites.has(other)) invites.set(other, new Map());
  invites.get(other).set(roomId, Date.now() + 30 * 60000); // 30分有効
  fr.notify(other, 'friend_invite', { fromName: await myName(uid), roomId, roomName: room.room_name, theme: room.theme, floor: room.floor_style });
  res.json({ ok: true });
});
router.post('/friends/invite/accept', async (req, res) => {
  const uid = req.session.userId, roomId = Number((req.body || {}).roomId);
  const exp = invites.get(uid)?.get(roomId);
  if (!exp || exp < Date.now()) return res.status(404).json({ error: 'さそいの期限が切れました' });
  invites.get(uid).delete(roomId);
  const [[room]] = await db.query('SELECT * FROM room_table WHERE room_id = ?', [roomId]);
  if (!room) return res.status(404).json({ error: 'その部屋はもうありません' });
  if (room.visibility === 'code') {
    await db.query('INSERT IGNORE INTO room_member_table (room_id, user_id, joined_at) VALUES (?, ?, NOW())', [roomId, uid]);
  }
  res.json({ room_id: room.room_id, room_name: room.room_name, theme: room.theme, floor_style: room.floor_style });
});

// 友だちの記録（この7日間。本人が「タイムラインに出す」にしている記録だけ）
router.get('/friends/timeline', async (req, res) => {
  const uid = req.session.userId;
  const ids = await fr.friendIds(uid);
  if (!ids.length) return res.json([]);
  const [rows] = await db.query(
    `SELECT s.session_id AS id, u.user_id AS userId, u.nickname, s.study_minutes AS minutes, s.subject,
            DATE_FORMAT(COALESCE(s.ended_at, s.started_at), '%Y-%m-%d %H:%i') AS at
       FROM study_session_table s JOIN user_table u USING (user_id)
      WHERE s.user_id IN (?) AND s.is_shared = TRUE AND u.share_timeline = TRUE AND s.study_minutes > 0
        AND s.started_at >= NOW() - INTERVAL 7 DAY
      ORDER BY s.started_at DESC LIMIT 30`, [ids]);
  res.json(rows);
});

module.exports = router;
