// 部屋一覧・部屋を作る・ルームコードで入る・自分の記録の API
// ・ふつうのアカウント … 部屋を作れる。見た目はいつも「いまの部屋」（classic）だけ
// ・管理者（ADMIN_USERNAMES）と、部屋をデザインできる人（ROOM_DESIGNER_USERNAMES）
//   … 内装と床を選べて、「公式の部屋」（room_type = 'official'）として出せる
const crypto = require('crypto');
const express = require('express');
const db = require('../db');
const live = require('../live');
const { hasProblem } = require('../filter');
const { isAdmin } = require('./admin');
const friends = require('../friends');

const router = express.Router();
router.use((req, res, next) => {
  if (!req.session.userId) return res.status(401).json({ error: 'ログインしていません' });
  next();
});

// public/js/room.js にある内装と床（ここにない名前は受けつけない）
const THEMES = ['classic', 'aizu', 'washitsu', 'library', 'cafe', 'attic', 'school', 'train', 'rooftop', 'spring'];
const FLOORS = ['planks', 'parquet', 'stone', 'hex', 'checker', 'carpet', 'rug', 'concrete', 'grass'];
const CATEGORIES = ['地域', '受験', 'テスト前', '資格', '進路', '生活', 'クラス・部活'];
const VISIBILITIES = ['public', 'code', 'friends']; // friends = 作った人の友だちだけ
const NAME_MAX = 16, DESC_MAX = 40, CAPACITY = 12; // 席の数は room.js の席(12)とあわせる
const OWN_MAX = 3;  // ふつうのアカウントが持てる部屋の数
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 見まちがえやすい I・O・0・1 は使わない

const listOf = (key) => new Set((process.env[key] || '').split(',').map((s) => s.trim()).filter(Boolean));
// 部屋の見た目を選べるか（管理者 or 部屋をデザインできる人）
async function canDesign(userId) {
  if (await isAdmin(userId)) return true;
  const [[u]] = await db.query('SELECT username FROM user_table WHERE user_id = ? AND is_deleted = FALSE', [userId]);
  return !!u && listOf('ROOM_DESIGNER_USERNAMES').has(u.username);
}
function newCode() {
  return Array.from(crypto.randomBytes(6), (b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
}
const shape = (r, userId) => ({
  room_id: r.room_id, room_name: r.room_name, room_type: r.room_type, category: r.category, description: r.description,
  capacity: r.capacity, theme: r.theme, floor_style: r.floor_style, visibility: r.visibility,
  // 公式 = 管理者が「公式」で作った部屋と、はじめから入っている部屋（作った人がいない部屋）
  official: r.room_type === 'official' || !r.owner_user_id, // はじめからある部屋は owner_user_id が 0 か NULL
  mine: r.owner_user_id === userId,
  room_code: r.owner_user_id === userId ? r.room_code : undefined, // コードは作った人にだけ見せる
  owner_name: r.visibility === 'friends' && r.owner_user_id !== userId ? r.owner_name : undefined, // 友だちの部屋は「〇〇さんの部屋」と出す
  // みんなが作った部屋は、作った人の名前を出す（公式・自分の部屋・友だちだけの部屋はのぞく）
  maker: r.room_type !== 'official' && !!r.owner_user_id && r.owner_user_id !== userId && r.visibility !== 'friends' && r.room_type !== 'anonymous' ? r.owner_name : undefined,
  joined: !!r.joined, // 一回でも入ったことがある（room_member_table にいる）
  friend: !!r.is_friend, // 友だちが作った部屋
  ...live.count(r.room_id),
});

// GET /api/rooms  入れる部屋の一覧（いまいる人数つき）
// みんな(public)の部屋 ＋ 自分が作った部屋 ＋ ルームコードで入ったことのある部屋 ＋ 友だちが作った「友だちだけ」の部屋。
// 公式の部屋を先に出す
router.get('/rooms', async (req, res) => {
  const uid = req.session.userId;
  const fids = await friends.friendIds(uid);
  const [rows] = await db.query(
    `SELECT r.*, o.nickname AS owner_name,
        EXISTS (SELECT 1 FROM room_member_table m WHERE m.room_id = r.room_id AND m.user_id = ?) AS joined,
        r.owner_user_id IN (?) AS is_friend
      FROM room_table r LEFT JOIN user_table o ON o.user_id = r.owner_user_id
      WHERE (r.visibility = 'public' OR r.owner_user_id = ?
         OR (r.visibility = 'code' AND EXISTS (SELECT 1 FROM room_member_table m WHERE m.room_id = r.room_id AND m.user_id = ?))
         OR (r.visibility = 'friends' AND r.owner_user_id IN (?)))
      ORDER BY (r.room_type = 'official' OR r.owner_user_id IS NULL OR r.owner_user_id = 0) DESC, r.room_id`, [uid, fids.length ? fids : [-1], uid, uid, fids.length ? fids : [-1]]);
  res.json(rows.map((r) => shape(r, uid)));
});

// GET /api/rooms/options  部屋を作る画面で使う（見た目を選べるか、カテゴリ）
router.get('/rooms/options', async (req, res) => {
  const [[n]] = await db.query('SELECT COUNT(*) AS n FROM room_table WHERE owner_user_id = ?', [req.session.userId]);
  res.json({ canDesign: await canDesign(req.session.userId), categories: CATEGORIES, themes: THEMES, floors: FLOORS,
    ownCount: Number(n.n), ownMax: OWN_MAX });
});

// POST /api/rooms  部屋を作る {name, category, visibility, description, theme, floor, official}
router.post('/rooms', async (req, res) => {
  const uid = req.session.userId;
  const b = req.body || {};
  const name = String(b.name || '').normalize('NFKC').trim();
  const description = String(b.description || '').normalize('NFKC').trim();
  if (!name || [...name].length > NAME_MAX) return res.status(400).json({ error: `部屋の名前は1〜${NAME_MAX}文字にしてください` });
  if ([...description].length > DESC_MAX) return res.status(400).json({ error: `説明は${DESC_MAX}文字までです` });
  if (hasProblem(name)) return res.status(400).json({ error: '部屋の名前に、使えない言葉か連絡先が入っています' });
  if (description && hasProblem(description)) return res.status(400).json({ error: '説明に、使えない言葉か連絡先が入っています' });
  if (!CATEGORIES.includes(b.category)) return res.status(400).json({ error: 'カテゴリを選んでください' });
  if (!VISIBILITIES.includes(b.visibility)) return res.status(400).json({ error: '公開範囲を選んでください' });

  const designer = await canDesign(uid);
  let theme = null, floor = null, type = 'user';
  if (designer) {
    // 見た目を選べる人だけ。選ばなければ classic・内装のままの床
    if (b.theme && !THEMES.includes(b.theme)) return res.status(400).json({ error: '内装の名前がちがいます' });
    if (b.floor && !FLOORS.includes(b.floor)) return res.status(400).json({ error: '床の名前がちがいます' });
    theme = b.theme || null; floor = b.floor || null;
    if (b.official) type = 'official';
  } else {
    // ふつうのアカウントが見た目を送ってきても使わない（いつものデフォルトの部屋）
    const [[n]] = await db.query('SELECT COUNT(*) AS n FROM room_table WHERE owner_user_id = ?', [uid]);
    if (n.n >= OWN_MAX) return res.status(400).json({ error: `作れる部屋は${OWN_MAX}つまでです` });
  }

  for (let i = 0; i < 5; i++) {
    const code = b.visibility === 'code' ? newCode() : null;
    try {
      const [ins] = await db.query(
        `INSERT INTO room_table (room_name, room_type, category, visibility, room_code, description, capacity, owner_user_id, theme, floor_style)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [name, type, b.category, b.visibility, code, description || null, CAPACITY, uid, theme, floor]);
      await db.query('INSERT IGNORE INTO room_member_table (room_id, user_id, joined_at) VALUES (?, ?, NOW())', [ins.insertId, uid]);
      const [[r]] = await db.query('SELECT * FROM room_table WHERE room_id = ?', [ins.insertId]);
      return res.json(shape(r, uid));
    } catch (e) {
      if (e.code !== 'ER_DUP_ENTRY' || !code) throw e; // ルームコードがたまたま重なったら作りなおす
    }
  }
  res.status(500).json({ error: 'もう一度ためしてください' });
});

// POST /api/rooms/code  ルームコードで入る {code} → その部屋（「参加中の部屋」に入る）
const codeTries = new Map(); // userId -> 直近1分のまちがい回数（総当たりを防ぐ）
router.post('/rooms/code', async (req, res) => {
  const uid = req.session.userId;
  const now = Date.now();
  const t = (codeTries.get(uid) || []).filter((x) => now - x < 60000);
  if (t.length >= 5) return res.status(429).json({ error: '少し待ってから、もう一度入れてください' });
  const code = String((req.body || {}).code || '').normalize('NFKC').toUpperCase().replace(/[\s-]/g, '');
  const [[r]] = /^[A-Z0-9]{6}$/.test(code)
    ? await db.query("SELECT * FROM room_table WHERE room_code = ? AND visibility = 'code'", [code]) : [[]];
  if (!r) { t.push(now); codeTries.set(uid, t); return res.status(404).json({ error: 'そのルームコードの部屋はありません' }); }
  await db.query('INSERT IGNORE INTO room_member_table (room_id, user_id, joined_at) VALUES (?, ?, NOW())', [r.room_id, uid]);
  res.json(shape(r, uid));
});

// POST /api/rooms/:id/delete  自分が作った部屋を消す（管理者はどの部屋でも）。だれもいないときだけ
router.post('/rooms/:id/delete', async (req, res) => {
  const uid = req.session.userId;
  const [[r]] = await db.query('SELECT room_id, owner_user_id FROM room_table WHERE room_id = ?', [Number(req.params.id)]);
  if (!r) return res.status(404).json({ error: 'その部屋はありません' });
  if (r.owner_user_id !== uid && !(await isAdmin(uid))) return res.status(403).json({ error: '作った人だけが消せます' });
  if (live.count(r.room_id).here > 0) return res.status(400).json({ error: '部屋にだれかいるので、いまは消せません' });
  await db.query('DELETE FROM room_member_table WHERE room_id = ?', [r.room_id]);
  await db.query('DELETE FROM room_table WHERE room_id = ?', [r.room_id]);
  res.json({ ok: true });
});

// GET /api/me/today  今日の勉強時間とチケット
router.get('/me/today', async (req, res) => {
  const [[s]] = await db.query(
    `SELECT COALESCE(SUM(study_minutes), 0) AS minutes FROM study_session_table
      WHERE user_id = ? AND started_at >= CURDATE()`, [req.session.userId]);
  const [[w]] = await db.query('SELECT ticket_count FROM wallet_table WHERE user_id = ?', [req.session.userId]);
  res.json({ minutes: Number(s.minutes), tickets: w ? w.ticket_count : 0 });
});

module.exports = router;
module.exports.canJoin = canJoin;

// この人がこの部屋に入れるか（socket.js の join で使う）
async function canJoin(room, userId) {
  if (room.visibility === 'public' || room.owner_user_id === userId) return true;
  if (room.visibility === 'friends') {
    // 作った人の友だちだけ（ブロックの関係はのぞく）
    return room.owner_user_id != null && (await friends.isFriend(userId, room.owner_user_id))
      && !(await friends.blockedEither(userId, room.owner_user_id));
  }
  if (room.visibility !== 'code') return false;
  const [[m]] = await db.query('SELECT 1 AS ok FROM room_member_table WHERE room_id = ? AND user_id = ?', [room.room_id, userId]);
  return !!m || (await isAdmin(userId));
}
