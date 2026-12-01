// MySQL への接続（ほかのファイルは require('./db') で使う）
const mysql = require('mysql2/promise');

const pool = mysql.createPool(require('./dbconfig')({ timezone: '+09:00', connectionLimit: 10 }));

// NOW() や CURDATE()（「今日」の集計）を日本時間にする
pool.pool.on('connection', (conn) => conn.query("SET time_zone = '+09:00'"));

module.exports = pool;
