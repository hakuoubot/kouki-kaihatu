// 友だちの関係（friend_table）を調べる・変える。routes/friends.js・routes/rooms.js・socket.js で使う
// friend_table の status：1=申請中 2=友だち 3=削除・解除
// 2人のあいだで「生きている」行（status が 1 か 2）は、いつも1行だけにする
const db = require('./db');
const live = require('./live');

const PENDING = 1, FRIEND = 2, ENDED = 3;
const FRIEND_MAX = 100;      // 友だちの上限
const PENDING_MAX = 30;      // 返事待ちの申請の上限（自分が送ったもの）
const PER_DAY = 20;          // 1日に送れる申請の数
const RETRY_DAYS = 7;        // 申請を削除されたら、同じ人には7日間送れない（相手には知らせない）

// a と b のどちらかがブロックしているか
async function blockedEither(a, b) {
  const [[r]] = await db.query(
    `SELECT 1 AS x FROM block_table WHERE (blocker_user_id = ? AND blocked_user_id = ?) OR (blocker_user_id = ? AND blocked_user_id = ?) LIMIT 1`,
    [a, b, b, a]);
  return !!r;
}

// me から見た other との関係：none / sent(自分が申請中) / incoming(相手から申請が来ている) / friend
async function relation(me, other) {
  const [[r]] = await db.query(
    `SELECT request_id, from_user_id, status FROM friend_table
      WHERE status IN (1, 2) AND ((from_user_id = ? AND to_user_id = ?) OR (from_user_id = ? AND to_user_id = ?))
      ORDER BY request_id DESC LIMIT 1`, [me, other, other, me]);
  if (!r) return { status: 'none' };
  if (r.status === FRIEND) return { status: 'friend', requestId: r.request_id };
  return { status: r.from_user_id === me ? 'sent' : 'incoming', requestId: r.request_id };
}
const isFriend = async (a, b) => a !== b && (await relation(a, b)).status === 'friend';

// 友だちの user_id の一覧（退会した人・ブロックの相手はのぞく）
async function friendIds(me) {
  const [rows] = await db.query(
    `SELECT IF(f.from_user_id = ?, f.to_user_id, f.from_user_id) AS id FROM friend_table f
       JOIN user_table u ON u.user_id = IF(f.from_user_id = ?, f.to_user_id, f.from_user_id) AND u.is_deleted = FALSE
      WHERE f.status = 2 AND (f.from_user_id = ? OR f.to_user_id = ?)
        AND NOT EXISTS (SELECT 1 FROM block_table b WHERE (b.blocker_user_id = ? AND b.blocked_user_id = u.user_id)
                                                     OR (b.blocker_user_id = u.user_id AND b.blocked_user_id = ?))`,
    [me, me, me, me, me, me]);
  return rows.map((r) => r.id);
}

// その人の画面に知らせる（つながっていれば）
function notify(userId, event, payload) {
  if (live.io) live.io.to(`user:${userId}`).emit(event, payload);
}

// 申請する。答え：{ status: 'sent' | 'friend' | 'already', error? }
// ブロックの関係や、削除されてすぐの再申請は、相手に分からないよう「送ったこと」にして何もしない
async function request(me, other, meName) {
  if (me === other) return { error: '自分には申請できません' };
  const rel = await relation(me, other);
  if (rel.status === 'friend') return { status: 'friend', already: true };
  if (rel.status === 'sent') return { status: 'sent', already: true };
  if (rel.status === 'incoming') { await accept(me, other, meName); return { status: 'friend' }; } // 相手からも来ていたら、そのまま友だち
  const [[c]] = await db.query(
    `SELECT SUM(status = 2) AS friends, SUM(status = 1 AND from_user_id = ?) AS pending,
            SUM(from_user_id = ? AND created_at >= NOW() - INTERVAL 1 DAY) AS today
       FROM friend_table WHERE from_user_id = ? OR to_user_id = ?`, [me, me, me, me]);
  if (Number(c.friends) >= FRIEND_MAX) return { error: `友だちは${FRIEND_MAX}人までです` };
  if (Number(c.pending) >= PENDING_MAX) return { error: '返事を待っている申請が多すぎます。少し待ってね' };
  if (Number(c.today) >= PER_DAY) return { error: `申請は1日に${PER_DAY}回までです` };
  if (await blockedEither(me, other)) return { status: 'sent', silent: true };
  const [[recent]] = await db.query(
    `SELECT 1 AS x FROM friend_table WHERE from_user_id = ? AND to_user_id = ? AND status = 3
        AND responded_at >= NOW() - INTERVAL ${RETRY_DAYS} DAY LIMIT 1`, [me, other]);
  if (recent) return { status: 'sent', silent: true };
  await db.query('INSERT INTO friend_table (from_user_id, to_user_id, status) VALUES (?, ?, 1)', [me, other]);
  const [[t]] = await db.query('SELECT notify_friend FROM user_table WHERE user_id = ?', [other]);
  notify(other, 'friend_update', { type: 'request', name: meName, toast: !!t?.notify_friend });
  return { status: 'sent' };
}

// 相手（other）から来た申請を承認する
async function accept(me, other, meName) {
  const [r] = await db.query(
    'UPDATE friend_table SET status = 2, responded_at = NOW() WHERE from_user_id = ? AND to_user_id = ? AND status = 1', [other, me]);
  if (!r.affectedRows) return false;
  notify(other, 'friend_update', { type: 'accepted', name: meName, toast: true });
  notify(me, 'friend_update', { type: 'changed' });
  return true;
}

// 来た申請を削除する（相手には知らせない）
async function decline(me, other) {
  const [r] = await db.query(
    'UPDATE friend_table SET status = 3, responded_at = NOW() WHERE from_user_id = ? AND to_user_id = ? AND status = 1', [other, me]);
  return r.affectedRows > 0;
}

// 2人の関係をなくす（友だち解除・自分の申請の取り消し・ブロック）
async function endBetween(a, b) {
  const [r] = await db.query(
    `UPDATE friend_table SET status = 3, responded_at = NOW()
      WHERE status IN (1, 2) AND ((from_user_id = ? AND to_user_id = ?) OR (from_user_id = ? AND to_user_id = ?))`, [a, b, b, a]);
  if (r.affectedRows) { notify(a, 'friend_update', { type: 'changed' }); notify(b, 'friend_update', { type: 'changed' }); }
  return r.affectedRows > 0;
}

// いまの様子：勉強中 / 部屋にいる / オンライン / オフライン
function presence(userId) {
  for (const r of live.rooms.values()) {
    const m = r.members.get(userId);
    if (m) return m.seat != null ? (m.visibleSince ? 'studying' : 'away') : 'in_room';
  }
  const s = live.io?.sockets.adapter.rooms.get(`user:${userId}`);
  return s && s.size ? 'online' : 'offline';
}

module.exports = { relation, isFriend, friendIds, request, accept, decline, endBetween, blockedEither, presence, notify, FRIEND_MAX };
