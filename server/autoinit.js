// はじめて公開したとき（テーブルがまだない DB）だけ、db/schema.sql と db/seed.sql を流す。
// テーブルがもうあれば何もしない（データは消さない）。
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const config = require('./dbconfig');

module.exports = async function autoInit() {
  const conn = await mysql.createConnection(config({ multipleStatements: true }));
  try {
    const [[r]] = await conn.query(
      "SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'user_table'");
    if (r.n > 0) return false;
    for (const f of ['schema.sql', 'seed.sql']) {
      await conn.query(fs.readFileSync(path.join(__dirname, '..', 'db', f), 'utf8'));
    }
    console.log('はじめての起動なので、テーブルを作りました');
    return true;
  } finally {
    await conn.end();
  }
};
