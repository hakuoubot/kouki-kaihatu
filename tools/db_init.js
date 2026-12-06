// db/schema.sql と db/seed.sql を流して、テーブルを作りなおす（中のデータは消えます）
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

(async () => {
  const conn = await mysql.createConnection(require('../server/dbconfig')({ multipleStatements: true }));
  for (const f of ['schema.sql', 'seed.sql', 'goals.sql']) {
    await conn.query(fs.readFileSync(path.join(__dirname, '..', 'db', f), 'utf8'));
    console.log(`${f} を流しました`);
  }
  await conn.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
