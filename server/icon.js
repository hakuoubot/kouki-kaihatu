// プロフィールの丸アイコン（キャラの顔 / なし / 写真）
//   user_table.icon_type: 0=キャラの顔 1=なし 2=写真（写真そのものは user_icon_table）
// アイコンは avatar の中に icon として入れて返す（{ t: 'chara'|'none'|'photo', u: userId, v: 写真の版 }）。
// こうすると、avatar を受け取っている画面（友だち・タイムライン・ブロック・クイズ対戦など）にそのまま届く
const db = require('./db');

const TYPES = ['chara', 'none', 'photo'];
const REPORT_REASON = 6;     // report_table.reason の 6=写真アイコン
const AUTO_REMOVE = 3;       // ちがう3人から通報されたら、管理者を待たずに写真をはずす

async function loadMany(userIds) {
  const map = new Map();
  if (!userIds.length) return map;
  const [rows] = await db.query(
    `SELECT u.user_id, u.icon_type, UNIX_TIMESTAMP(i.created_at) AS v
       FROM user_table u LEFT JOIN user_icon_table i USING (user_id) WHERE u.user_id IN (?)`, [userIds]);
  for (const r of rows) {
    const t = TYPES[r.icon_type] || 'chara';
    map.set(r.user_id, t === 'photo' ? (r.v ? { t, u: r.user_id, v: Number(r.v) } : { t: 'chara' }) : { t });
  }
  return map;
}

// JPEG だけ・100KB まで（ブラウザで 256×256 にしてから送る）
function parseJpeg(dataUrl) {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) return null;
  const buf = Buffer.from(m[1], 'base64');
  if (buf.length < 100 || buf.length > 100 * 1024) return null;
  if (buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) return null;
  return buf;
}

// 写真をはずしてキャラの顔にもどす（通報が多いとき・管理者が消したとき）
async function removePhoto(userId) {
  await db.query('DELETE FROM user_icon_table WHERE user_id = ?', [userId]);
  await db.query('UPDATE user_table SET icon_type = 0 WHERE user_id = ? AND icon_type = 2', [userId]);
  await db.query('UPDATE report_table SET status = 3, handled_at = NOW() WHERE target_user_id = ? AND reason = ? AND status <> 3',
    [userId, REPORT_REASON]);
}

module.exports = { TYPES, REPORT_REASON, AUTO_REMOVE, loadMany, parseJpeg, removePhoto };
