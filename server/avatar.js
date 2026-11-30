// アバター（キャラ作成）の読み書き。見た目の選択肢は public/js/chara.js と同じものを使う
const Chara = require('../public/js/chara.js');
const db = require('./db');

// Chara のキー ⇔ avatar_table のカラム
const COLS = {
  style: 'hair_style', hair: 'hair_color', eyeShape: 'eye_shape', eye: 'eye_color', mouth: 'mouth', skin: 'skin_color',
  top: 'top_style', topC: 'top_color', bottom: 'bottom_style', bottomC: 'bottom_color', sock: 'sock_color', acc: 'accessory',
};
const KEYS = Object.keys(COLS);

function fromRow(row) {
  if (!row) return null;
  const o = {};
  for (const k of KEYS) o[k] = row[COLS[k]];
  return Chara.normalize(o);
}

// 選べる値だけかどうか。ちがう値がひとつでもあれば null
function validate(input) {
  if (!input || typeof input !== 'object') return null;
  const n = Chara.normalize(input);
  for (const k of KEYS) if (n[k] !== input[k]) return null;
  return n;
}

async function load(userId) {
  const [[row]] = await db.query('SELECT * FROM avatar_table WHERE user_id = ? ORDER BY avatar_id LIMIT 1', [userId]);
  return fromRow(row);
}

// 部屋に入っている人のアバターをまとめて読む（userId -> avatar）
async function loadMany(userIds) {
  const map = new Map();
  if (!userIds.length) return map;
  const [rows] = await db.query('SELECT * FROM avatar_table WHERE user_id IN (?)', [userIds]);
  for (const r of rows) if (!map.has(r.user_id)) map.set(r.user_id, fromRow(r));
  return map;
}

async function save(userId, av) {
  const cols = KEYS.map((k) => COLS[k]);
  const vals = KEYS.map((k) => av[k]);
  const [r] = await db.query(`UPDATE avatar_table SET ${cols.map((c) => c + ' = ?').join(', ')} WHERE user_id = ?`, [...vals, userId]);
  if (r.affectedRows === 0) {
    await db.query(`INSERT INTO avatar_table (user_id, ${cols.join(', ')}) VALUES (?, ${cols.map(() => '?').join(', ')})`, [userId, ...vals]);
  }
}

module.exports = { load, loadMany, save, validate, KEYS };
