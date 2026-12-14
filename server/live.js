// いま部屋にいる人の状態（サーバーのメモリ上）。サーバーを止めると消えます。
// rooms: roomId -> { members: Map(userId -> member), capacity }
// member: { userId, nickname, socketId, shard(何号室か), seat(null|番号), sessionId, visibleMs, visibleSince(null=画面を閉じている) }
//
// 大人数対策: 1つの部屋に SHARD_MAX 人より多く集まったら、同じ部屋のまま「2号室」「3号室」…に分ける。
// 同じ号室の人だけが見え（席も号室ごと）、チャットは部屋全体でつながる。
// 1歩ごとに全員分を送りなおすと、人数の2乗で重くなる（負荷テストで100人の部屋が使えなくなった）ため。
const rooms = new Map();
const SHARD_MAX = Number(process.env.ROOM_SHARD_MAX) || 30;

function room(roomId, capacity = 12) {
  if (!rooms.has(roomId)) rooms.set(roomId, { members: new Map(), capacity });
  return rooms.get(roomId);
}
function count(roomId) {
  const r = rooms.get(roomId);
  if (!r) return { here: 0, seated: 0 };
  const ms = [...r.members.values()];
  const shards = shardCount(r);
  // 号室に分かれているときは、席の数も号室の数だけふえる
  return { here: ms.length, seated: ms.filter((m) => m.seat != null).length, ...(shards > 1 ? { capacity: r.capacity * shards, shards } : {}) };
}
// a から b が見えるか（同じ号室で、どちらもブロックしていない）
const blockedEither = (a, b) => a.blocks.has(b.userId) || b.blocks.has(a.userId);
function sees(a, b) { return a === b || (a.shard === b.shard && !blockedEither(a, b)); }
// 入る号室: prefer（友だちのいる号室）にあきがあればそこ。なければ、あきのある いちばん小さい号室
function pickShard(r, userId, prefer = []) {
  const n = new Map();
  for (const m of r.members.values()) if (m.userId !== userId) n.set(m.shard, (n.get(m.shard) || 0) + 1);
  for (const s of prefer) if ((n.get(s) || 0) < SHARD_MAX) return s;
  for (let s = 1; ; s++) if ((n.get(s) || 0) < SHARD_MAX) return s;
}
function shardCount(r) { let k = 1; for (const m of r.members.values()) k = Math.max(k, m.shard || 1); return k; }
// 画面を開いていた時間（ミリ秒）
function studiedMs(m, now = Date.now()) {
  return m.visibleMs + (m.visibleSince ? now - m.visibleSince : 0);
}
// io: Socket.IO 本体（socket.js が入れる）。友だち申請などの知らせを送るのに使う
module.exports = { rooms, room, count, studiedMs, sees, blockedEither, pickShard, shardCount, SHARD_MAX, io: null };
