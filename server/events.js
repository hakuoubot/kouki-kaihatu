// 21時の「みんなで勉強タイム」などのイベント
// ねらい: 町ごとの高校生は少ないので、時間を決めて集まり「部屋に行けば必ずだれかいる」ようにする。
// いまは毎日のイベント（DAILY）だけ。テスト前・雪の日などの「ときどきのイベント」は、
// あとで SPECIAL に { date: 'YYYY-MM-DD', title, start, minutes, desc } を足せば、その日は DAILY のかわりに出る。
const db = require('./db');
const live = require('./live');

const JST = 9 * 3600000;
const DAILY = { key: 'daily21', title: 'みんなで勉強タイム', start: '21:00', minutes: 50, desc: '会津地域の部屋で50分' };
const SPECIAL = [];

const ymd = (ms) => new Date(ms + JST).toISOString().slice(0, 10);
const at = (date, hhmm) => Date.parse(`${date}T${hhmm}:00+09:00`);
// その日のイベント（ときどきのイベントがあればそちら）と、はじまり・おわりの時刻（ミリ秒）
function ofDay(date) {
  const e = SPECIAL.find((s) => s.date === date) || DAILY;
  const startsAt = at(date, e.start);
  return { ...e, date, startsAt, endsAt: startsAt + e.minutes * 60000 };
}
// いま見せるイベント: 今日のがまだ終わっていなければ今日の、終わっていたら明日の
function current(now = Date.now()) {
  const today = ofDay(ymd(now));
  return now < today.endsAt ? today : ofDay(ymd(now + 86400000));
}
// 集まる部屋 = 地域の部屋（room_type = 'area'）のいちばん古いもの
async function eventRoom() {
  const [[r]] = await db.query(`SELECT room_id, room_name, theme, floor_style FROM room_table
                                 WHERE room_type = 'area' ORDER BY room_id LIMIT 1`);
  return r || null;
}
// その回に参加した人数 = 集まる部屋で、時間内に少しでも座っていた人（だれかは出さない）
async function joined(roomId, e) {
  const [[n]] = await db.query(
    `SELECT COUNT(DISTINCT user_id) AS n FROM study_session_table
      WHERE room_id = ? AND started_at < FROM_UNIXTIME(?) AND (ended_at IS NULL OR ended_at > FROM_UNIXTIME(?))`,
    [roomId, e.endsAt / 1000, e.startsAt / 1000]);
  return Number(n.n);
}

async function info(now = Date.now()) {
  const e = current(now);
  const room = await eventRoom();
  const live_ = now >= e.startsAt;
  const prev = ofDay(ymd(e.startsAt - 86400000)); // 前の回（「きのうは○人」に使う）
  return {
    key: e.key, title: e.title, desc: e.desc, date: e.date, startsAt: e.startsAt, endsAt: e.endsAt,
    status: live_ ? 'live' : 'soon', serverNow: now,
    room: room && { room_id: room.room_id, room_name: room.room_name, theme: room.theme, floor_style: room.floor_style, ...live.count(room.room_id) },
    joined: room && live_ ? await joined(room.room_id, e) : null,
    lastJoined: room ? await joined(room.room_id, prev) : null,
  };
}

module.exports = { info, current, ofDay, DAILY, SPECIAL };
