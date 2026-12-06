// はじめて公開したとき（テーブルがまだない DB）だけ、db/schema.sql と db/seed.sql を流す。
// テーブルがもうあれば何もしない（データは消さない）。あとから足したテーブルだけは、ないときに作る。
// ただし目標マスタ（goal_table）が空なら、db/goals.sql で選択肢を入れる（あとから足したマスタ）。
// きせかえマスタ（skin_table）は毎回、足りない分を入れる。
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const config = require('./dbconfig');

// 公開中の DB に、あとから足したテーブル（例: お知らせ）がなければ、schema.sql の CREATE TABLE で作る。
// 今あるテーブルには何もしない（DROP は流さない）。
async function createMissingTables(conn) {
  const text = fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8');
  const [rows] = await conn.query('SELECT table_name AS t FROM information_schema.tables WHERE table_schema = DATABASE()');
  const have = new Set(rows.map((r) => String(r.t ?? r.TABLE_NAME).toLowerCase()));
  for (const m of text.matchAll(/CREATE TABLE `(\w+)` \([\s\S]*?\) ENGINE=[^;]*;/g)) {
    if (have.has(m[1].toLowerCase())) continue;
    await conn.query(m[0]);
    console.log(`テーブル ${m[1]} を足しました`);
  }
}

module.exports = async function autoInit() {
  const conn = await mysql.createConnection(config({ multipleStatements: true }));
  try {
    const [[r]] = await conn.query(
      "SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'user_table'");
    const sql = (f) => conn.query(fs.readFileSync(path.join(__dirname, '..', 'db', f), 'utf8'));
    let created = false;
    if (Number(r.n) === 0) {
      for (const f of ['schema.sql', 'seed.sql']) await sql(f);
      console.log('はじめての起動なので、テーブルを作りました');
      created = true;
    }
    if (!created) await createMissingTables(conn);
    const [[g]] = await conn.query('SELECT COUNT(*) AS n FROM goal_table');
    if (Number(g.n) === 0) { await sql('goals.sql'); console.log('目標の選択肢を入れました'); }
    // きせかえマスタ（public/js/chara.js の ITEMS）を入れる・前のこものをきせかえに移す
    const gacha = require('./gacha');
    await gacha.seedSkins(conn);
    await gacha.migrateOldAccessories(conn);
    return created;
  } finally {
    await conn.end();
  }
};
