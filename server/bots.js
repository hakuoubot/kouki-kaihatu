// お試し用のボット（会津の部屋に「今だけ」人を出す）
//  管理画面の「部屋」から出す・しまう。決めた時間がたつと自動でしまう。サーバーを止めても消える。
//  ボットはサーバーのメモリの中だけにいる（user_table などの DB には何も書かない）ので、
//  勉強時間の集計・陣取りマップ・市や町に返すデータには入らない。
//  部屋では人と同じように座って勉強している。ときどき休けい（離席中）したり、席を立って歩いてから座りなおす。
//  がんばれスタンプを送ると、少しあとで返してくれる。友だち申請・クイズ対戦・ブロック・通報はできない（画面で出さない）
const db = require('./db');
const live = require('./live');
const Chara = require('../public/js/chara.js');

const MAX_BOTS = 5;
const MAX_MINUTES = 6 * 60;
const NAMES = ['はる', 'ゆい', 'そうた', 'みお', 'りく', 'あおい', 'こはる', 'ゆうと'];
const TOWNS = ['会津若松市', '会津美里町', '会津坂下町', '喜多方市', '南会津町', '猪苗代町'];
const W = 12, H = 10; // 部屋のマス目（socket.js と同じ）
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];

let state = null; // { roomId, roomName, until, bots: [member], timers: Set }
let seq = 0;

const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function freeSeat(r, b) {
  const taken = new Set([...r.members.values()].filter((m) => m.shard === b.shard && m.seat != null).map((m) => m.seat));
  const free = [];
  for (let s = 0; s < r.capacity; s++) if (!taken.has(s)) free.push(s);
  // 人のために、少なくとも半分の席はあけておく
  return free.length > r.capacity / 2 ? pick(free) : null;
}
function later(ms, fn) {
  const t = setTimeout(() => { state?.timers.delete(t); fn(); }, ms);
  state.timers.add(t);
}
const send = (shard) => live.broadcast && live.broadcast(state.roomId, shard);

function sit(r, b, ago = 0) {
  const s = freeSeat(r, b);
  if (s == null) return false;
  b.pos = null; b.seat = s; b.seatedAt = Date.now() - ago; b.visibleMs = 0; b.visibleSince = b.seatedAt;
  return true;
}
// ボット1人の動き: 20〜40分座って勉強 → ときどき3〜6分休けい（離席中）→ たまに立って少し歩いて別の席へ
function loop(b) {
  later(rnd(12, 30) * 60000, () => {
    const r = live.rooms.get(state?.roomId);
    if (!r || !r.members.has(b.userId)) return;
    if (Math.random() < 0.6 && b.seat != null) {
      b.visibleMs += Date.now() - b.visibleSince; b.visibleSince = null; send(b.shard); // 休けい
      later(rnd(3, 6) * 60000, () => { if (b.seat != null && !b.visibleSince) { b.visibleSince = Date.now(); send(b.shard); } loop(b); });
      return;
    }
    // 立って歩く
    b.seat = null; b.seatedAt = null; b.visibleSince = null; b.pos = [Math.floor(rnd(2, W - 2)), Math.floor(rnd(2, H - 2))];
    send(b.shard);
    let steps = 3;
    const walk = () => {
      if (!state || !r.members.has(b.userId)) return;
      if (steps-- > 0) {
        b.pos = [Math.max(0, Math.min(W - 1, b.pos[0] + Math.round(rnd(-2, 2)))), Math.max(0, Math.min(H - 1, b.pos[1] + Math.round(rnd(-2, 2))))];
        for (const v of r.members.values()) if (!v.bot && live.sees(v, b)) live.io?.to(v.socketId).emit('moved', { roomId: state.roomId, userId: b.userId, pos: b.pos });
        return later(rnd(3, 6) * 1000, walk);
      }
      sit(r, b); send(b.shard); loop(b);
    };
    later(4000, walk);
  });
}

function makeBot(r, used) {
  const name = pick(NAMES.filter((n) => !used.has(n))) || `ゲスト${seq}`;
  used.add(name);
  const av = Chara.random(); av.icon = { t: 'chara' };
  const b = { userId: -(1000 + ++seq), nickname: `${name}（${pick(TOWNS)}）`, avatar: av, socketId: `bot:${seq}`, bot: true,
    seat: null, sessionId: null, visibleMs: 0, visibleSince: null, blocks: new Set(), chatTimes: [], stampAt: new Map() };
  b.shard = live.pickShard(r, b.userId);
  return b;
}

// 出す（もう出ていたら、人数と時間を変えて出しなおす）
async function start({ count = 1, minutes = 60 } = {}) {
  count = Math.max(1, Math.min(MAX_BOTS, Math.floor(Number(count)) || 1));
  minutes = Math.max(10, Math.min(MAX_MINUTES, Math.floor(Number(minutes)) || 60));
  const [[room]] = await db.query(
    "SELECT room_id, room_name, capacity, room_code FROM room_table WHERE room_type = 'area' ORDER BY room_id LIMIT 1");
  if (!room) throw Object.assign(new Error('会津の部屋（地域の部屋）が見つかりません'), { status: 404 });
  stop();
  state = { roomId: room.room_id, roomName: room.room_name, until: Date.now() + minutes * 60000, timers: new Set(), bots: [] };
  const r = live.room(room.room_id, room.capacity);
  if (r.code == null) r.code = room.room_code;
  r.anonymous = false;
  const used = new Set();
  for (let i = 0; i < count; i++) {
    const b = makeBot(r, used);
    r.members.set(b.userId, b);
    if (!sit(r, b, rnd(5, 45) * 60000)) { r.members.delete(b.userId); break; }
    state.bots.push(b);
    loop(b);
  }
  later(minutes * 60000, stop);
  live.broadcast && live.broadcast(state.roomId);
  return status();
}

// しまう
function stop() {
  if (!state) return status();
  for (const t of state.timers) clearTimeout(t);
  const r = live.rooms.get(state.roomId);
  if (r) for (const b of state.bots) r.members.delete(b.userId);
  const roomId = state.roomId;
  state = null;
  live.broadcast && live.broadcast(roomId);
  return status();
}

function status() {
  if (!state) return { on: false, max: MAX_BOTS };
  return { on: true, max: MAX_BOTS, roomName: state.roomName, until: new Date(state.until).toISOString(),
    bots: state.bots.map((b) => ({ nickname: b.nickname, seat: b.seat, away: b.seat != null && !b.visibleSince })) };
}

// だれかがボットにスタンプを送ったら、少しあとで「いっしょにがんばろう」か「おつかれ」を返す
function stampBack(roomId, bot, from, sendStamp) {
  if (!state || state.roomId !== roomId) return;
  const now = Date.now();
  if (now - (bot.stampAt.get(from.userId) || 0) < 30000) return;
  bot.stampAt.set(from.userId, now);
  later(rnd(2, 5) * 1000, () => { if (live.rooms.get(roomId)?.members.get(from.userId) === from) sendStamp(bot, from, pick([2, 3])); });
}

module.exports = { start, stop, status, stampBack, MAX_BOTS };
