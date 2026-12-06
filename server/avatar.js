// アバター（キャラ作成）の読み書き。見た目の選択肢は public/js/chara.js と同じものを使う
const Chara = require('../public/js/chara.js');
const db = require('./db');

const gacha = require('./gacha');

// Chara のキー ⇔ avatar_table のカラム（キャラ作成で選ぶもの）。
// こもの（acc）とふく（outfit）はガチャで手に入れて user_skin_table の is_equipped で着る。avatar_table.accessory はもう使わない（'none'）
const COLS = {
  style: 'hair_style', hair: 'hair_color', eyeShape: 'eye_shape', eye: 'eye_color', mouth: 'mouth', skin: 'skin_color',
  top: 'top_style', topC: 'top_color', bottom: 'bottom_style', bottomC: 'bottom_color', sock: 'sock_color',
};
const KEYS = Object.keys(COLS);

function fromRow(row, eq) {
  if (!row) return null;
  const o = Object.assign({}, eq || {});
  for (const k of KEYS) o[k] = row[COLS[k]];
  return Chara.normalize(o);
}

// 選べる値だけかどうか。ちがう値がひとつでもあれば null
function validate(input) {
  if (!input || typeof input !== 'object') return null;
  const n = Chara.normalize(input);
  for (const k of KEYS) if (n[k] !== input[k]) return null;
  const o = {};
  for (const k of KEYS) o[k] = n[k];
  return o;
}

async function load(userId) {
  const [[row]] = await db.query('SELECT * FROM avatar_table WHERE user_id = ? ORDER BY avatar_id LIMIT 1', [userId]);
  if (!row) return null;
  return fromRow(row, (await gacha.equippedMany([userId])).get(userId));
}

// 部屋に入っている人のアバターをまとめて読む（userId -> avatar）
async function loadMany(userIds) {
  const map = new Map();
  if (!userIds.length) return map;
  const [rows] = await db.query('SELECT * FROM avatar_table WHERE user_id IN (?)', [userIds]);
  const eq = await gacha.equippedMany(userIds);
  for (const r of rows) if (!map.has(r.user_id)) map.set(r.user_id, fromRow(r, eq.get(r.user_id)));
  return map;
}

async function save(userId, av) {
  const cols = KEYS.map((k) => COLS[k]);
  const vals = KEYS.map((k) => av[k]);
  const [r] = await db.query(`UPDATE avatar_table SET ${cols.map((c) => c + ' = ?').join(', ')} WHERE user_id = ?`, [...vals, userId]);
  if (r.affectedRows === 0) {
    await db.query(`INSERT INTO avatar_table (user_id, ${cols.join(', ')}, accessory) VALUES (?, ${cols.map(() => '?').join(', ')}, 'none')`, [userId, ...vals]);
  }
}

module.exports = { load, loadMany, save, validate, KEYS };
