// はじめて公開したとき（テーブルがまだない DB）だけ、db/schema.sql と db/seed.sql を流す。
// テーブルがもうあれば何もしない（データは消さない）。あとから足したテーブル・カラムだけは、ないときに作る。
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

// 今あるテーブルに、あとから足したカラム（例: 勉強記録の memo）がなければ ALTER TABLE で足す。
// 主キー・UNIQUE・自動採番のカラムは足さない（あとから足すことはない想定）
async function addMissingColumns(conn) {
  const text = fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8');
  const [rows] = await conn.query('SELECT table_name AS t, column_name AS c FROM information_schema.columns WHERE table_schema = DATABASE()');
  const have = new Map();
  for (const r of rows) {
    const t = String(r.t ?? r.TABLE_NAME).toLowerCase();
    if (!have.has(t)) have.set(t, new Set());
    have.get(t).add(String(r.c ?? r.COLUMN_NAME).toLowerCase());
  }
  for (const m of text.matchAll(/CREATE TABLE `(\w+)` \(([\s\S]*?)\n\) ENGINE=/g)) {
    const cols = have.get(m[1].toLowerCase());
    if (!cols) continue;
    let prev = null;
    for (const line of m[2].split('\n')) {
      const c = line.match(/^\s*`(\w+)` (.+?),?$/);
      if (!c) continue;
      if (!cols.has(c[1].toLowerCase()) && !/UNIQUE|AUTO_INCREMENT/.test(c[2])) {
        await conn.query(`ALTER TABLE \`${m[1]}\` ADD COLUMN \`${c[1]}\` ${c[2]}${prev ? ` AFTER \`${prev}\`` : ''}`);
        console.log(`${m[1]} に ${c[1]} を足しました`);
      }
      prev = c[1];
    }
  }
}

// schema.sql で VARCHAR の長さをふやしたカラム（例: memo 20→100）は、公開中の DB でも長くする（短くはしない）
async function widenColumns(conn) {
  const text = fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8');
  const [rows] = await conn.query(
    `SELECT table_name AS t, column_name AS c, character_maximum_length AS n FROM information_schema.columns
      WHERE table_schema = DATABASE() AND data_type = 'varchar'`);
  const len = new Map(rows.map((r) => [`${String(r.t ?? r.TABLE_NAME).toLowerCase()}.${String(r.c ?? r.COLUMN_NAME).toLowerCase()}`, Number(r.n ?? r.CHARACTER_MAXIMUM_LENGTH)]));
  for (const m of text.matchAll(/CREATE TABLE `(\w+)` \(([\s\S]*?)\n\) ENGINE=/g)) {
    for (const line of m[2].split('\n')) {
      const c = line.match(/^\s*`(\w+)` (VARCHAR\((\d+)\).+?),?$/);
      if (!c || /UNIQUE|AUTO_INCREMENT|PRIMARY/.test(c[2])) continue;
      const now = len.get(`${m[1].toLowerCase()}.${c[1].toLowerCase()}`);
      if (now && now < Number(c[3])) {
        await conn.query(`ALTER TABLE \`${m[1]}\` MODIFY COLUMN \`${c[1]}\` ${c[2]}`);
        console.log(`${m[1]}.${c[1]} を ${c[3]} 文字にしました`);
      }
    }
  }
}

// 目標の「大学受験（国公立）」「大学受験（私立）」を1つの「大学受験」にまとめる（2026-12-13）。
// 私立を選んでいた人は「大学受験」に移す（両方選んでいた人は1つになる）。何度動いても同じ結果になる
async function mergeUniversityGoals(conn) {
  const id = async (name) => {
    const [[r]] = await conn.query('SELECT goal_id FROM goal_table WHERE goal_name = ? ORDER BY goal_id LIMIT 1', [name]);
    return r ? r.goal_id : null;
  };
  let keep = await id('大学受験');
  const pub = await id('大学受験（国公立）');
  const pri = await id('大学受験（私立）');
  if (!pub && !pri) return;
  if (!keep) {
    keep = pub || pri;
    await conn.query("UPDATE goal_table SET goal_name = '大学受験', is_active = TRUE WHERE goal_id = ?", [keep]);
  }
  for (const old of [pub, pri]) {
    if (!old || old === keep) continue;
    await conn.query('INSERT IGNORE INTO user_goal_table (user_id, goal_id, created_at) SELECT user_id, ?, created_at FROM user_goal_table WHERE goal_id = ?', [keep, old]);
    await conn.query('DELETE FROM user_goal_table WHERE goal_id = ?', [old]);
    await conn.query('DELETE FROM goal_table WHERE goal_id = ?', [old]);
  }
  console.log('目標の「大学受験（国公立）」「大学受験（私立）」を「大学受験」にまとめました');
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
    if (!created) { await createMissingTables(conn); await addMissingColumns(conn); await widenColumns(conn); }
    const [[g]] = await conn.query('SELECT COUNT(*) AS n FROM goal_table');
    if (Number(g.n) === 0) { await sql('goals.sql'); console.log('目標の選択肢を入れました'); }
    await mergeUniversityGoals(conn);
    // きせかえマスタ（public/js/chara.js の ITEMS）を入れる・前のこものをきせかえに移す
    const gacha = require('./gacha');
    await gacha.seedSkins(conn);
    await gacha.migrateOldAccessories(conn);
    // 公式の部屋は「会津地域」と「全国」の2つだけにする（2026-12-13）。前に入れた「テスト前の部屋」は、
    // 記録が残るように消さずに、一覧に出さない（visibility = 'hidden'）
    await conn.query("UPDATE room_table SET visibility = 'hidden' WHERE (owner_user_id IS NULL OR owner_user_id = 0) AND room_name = 'テスト前の部屋' AND visibility = 'public'");
    await require('./roomcode').migrate(conn);
    return created;
  } finally {
    await conn.end();
  }
};
