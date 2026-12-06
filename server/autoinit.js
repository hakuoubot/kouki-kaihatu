// はじめて公開したとき（テーブルがまだない DB）だけ、db/schema.sql と db/seed.sql を流す。
// テーブルがもうあれば何もしない（データは消さない）。
// ただし目標マスタ（goal_table）が空なら、db/goals.sql で選択肢を入れる（あとから足したマスタ）。
// きせかえマスタ（skin_table）は毎回、足りない分を入れる。
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const config = require('./dbconfig');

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
