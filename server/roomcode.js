// ルームID（room_table.room_code）。英大文字と数字の6けた。見まちがえやすい I・O・0・1 は使わない
const crypto = require('crypto');

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function newCode() {
  return Array.from(crypto.randomBytes(6), (b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
}

// 起動のとき（autoinit）: 公開範囲を「だれでも / プライベート」の2つにし、ルームIDのない部屋にIDをつける（2026-12-14）
async function migrate(conn) {
  // 前の「友だちだけ」の部屋は、作った人の友だちが入れなくならないよう、いまの友だちを「参加中」にしてからプライベートにする
  const [fr] = await conn.query("SELECT room_id, owner_user_id FROM room_table WHERE visibility = 'friends'");
  for (const r of fr) {
    await conn.query(
      `INSERT IGNORE INTO room_member_table (room_id, user_id, joined_at)
       SELECT ?, CASE WHEN f.from_user_id = ? THEN f.to_user_id ELSE f.from_user_id END, NOW()
         FROM friend_table f WHERE f.status = 2 AND (f.from_user_id = ? OR f.to_user_id = ?)`,
      [r.room_id, r.owner_user_id, r.owner_user_id, r.owner_user_id]).catch((e) => console.warn('友だちの部屋の移しかえ', e.message));
  }
  await conn.query("UPDATE room_table SET visibility = 'private' WHERE visibility IN ('code', 'friends')");
  const [rows] = await conn.query('SELECT room_id FROM room_table WHERE room_code IS NULL');
  for (const r of rows) {
    for (let i = 0; i < 5; i++) {
      try { await conn.query('UPDATE room_table SET room_code = ? WHERE room_id = ?', [newCode(), r.room_id]); break; } catch (e) { if (e.code !== 'ER_DUP_ENTRY') throw e; }
    }
  }
  if (rows.length) console.log(`ルームIDのない部屋 ${rows.length} 個にIDをつけました`);
}

module.exports = { newCode, migrate, CODE_CHARS };
