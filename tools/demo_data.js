// 発表・動作確認用のデモデータを入れる（地区ごとの人数と、5週間ぶんの勉強記録）
//   npm run db:demo
// デモのユーザーはログインできません（login_id が demo_ で始まる）。消すときは npm run db:init で作りなおす。
require('dotenv').config();
const mysql = require('mysql2/promise');

// 地区ごとの人数（5人未満の町は、マップで数字が出ないことを確かめるため）
const PEOPLE = { '07202': 60, '07208': 25, '07421': 14, '07447': 12, '07408': 9, '07368': 8, '07362': 6, '07405': 5, '07423': 5,
  '07367': 3, '07402': 2, '07422': 2, '07407': 3, '07444': 1, '07445': 1, '07446': 1, '07364': 1 };
// 質問1の答えの出やすさ（1=雪・天気 2=バスがない 3=遠い 4=施設が閉まってる 5=家のほうが楽 6=その他）
const WHY = { '07202': [4, 4, 4, 5, 6], '07368': [1, 4, 4, 3], '07367': [1, 1, 3], '07362': [1, 2, 3], '07421': [2, 2, 3, 5], '07423': [2, 2, 3], '07208': [3, 4, 4, 5] };
// 質問1以外の答えの出やすさ（選択肢ごとの重み。番号は server/survey.js）
const OTHER = { 4: [3, 4, 3, 1, 1], 5: [2, 4, 2, 3], 6: [3, 4, 2, 1, 2], 7: [1, 3, 4, 2, 1], 3: [4, 2, 3, 2, 1, 1],
  8: [0, 0, 1, 1, 1, 3, 3, 5, 5, 3, 4, 1], 9: [4, 2, 4, 1, 1, 1] };
const pickW = (w) => { let r = Math.random() * w.reduce((a, b) => a + b, 0); for (let i = 0; i < w.length; i++) { r -= w[i]; if (r < 0) return i + 1; } return w.length; };
// 学年（public/js/grades.js の番号）: 高校生が半分、中学生と大学生・専門学生が4分の1ずつ
const GRADE = [1, 2, 3, 1, 2, 3, 11, 12, 13, 21, 22, 31];
// 1日の勉強時間のめやす（分）。学年ごとにちがい、人ごとに 0.5〜1.6倍、日ごとに 0.6〜1.4倍ゆれる
const BASE = { 1: 95, 2: 95, 3: 125, 11: 85, 12: 85, 13: 85, 21: 80, 22: 80, 31: 70 };
const WEEKS = 5; // 何週間ぶん入れるか（市や町に渡すレポートの「週ごとの変化」を見るため）
const TEST_WEEK = 2; // 何週間前をテスト前にするか（中学生・高校生が長く勉強する）
const NAMES = ['ゆず', 'しずく', 'たろう', 'kei', 'もち', 'そら', 'りん', 'なな', 'はる', 'みお', 'ゆう', 'ひな', 'そうた', 'あおい', 'こはる'];

(async () => {
  const db = await mysql.createConnection(require('../server/dbconfig')());
  await db.query("SET time_zone = '+09:00'");
  await db.query("DELETE s FROM study_session_table s JOIN user_table u USING (user_id) WHERE u.login_id LIKE 'demo\\_%'");
  await db.query("DELETE a FROM survey_answer_table a JOIN user_table u USING (user_id) WHERE u.login_id LIKE 'demo\\_%'");
  await db.query("DELETE FROM user_table WHERE login_id LIKE 'demo\\_%'");
  let n = 0, sessions = 0;
  // 日本時間で考える（パソコンの時計がどの国の設定でも同じになるように）
  const JST = 9 * 3600000, now = Date.now(), jst = new Date(now + JST);
  const dow = (jst.getUTCDay() + 6) % 7; // 月曜=0
  const fmt = (t) => new Date(t + JST).toISOString().slice(0, 19).replace('T', ' ');
  const midnight = Date.UTC(jst.getUTCFullYear(), jst.getUTCMonth(), jst.getUTCDate()) - JST; // 今日の0時（日本時間）
  for (const [area, count] of Object.entries(PEOPLE)) {
    for (let i = 0; i < count; i++) {
      n++;
      const [r] = await db.query(
        `INSERT INTO user_table (login_id, password_hash, username, nickname, grade, area_code, parent_consent, terms_version, terms_agreed_at)
         VALUES (?, '!', ?, ?, ?, ?, TRUE, '2026-11', NOW())`,
        [`demo_${n}`, `demo_${n}`, NAMES[n % NAMES.length], GRADE[n % GRADE.length], area]);
      // 5週間前〜今日まで、夕方〜夜(17〜22時)に何回か勉強したことにする
      const grade = GRADE[n % GRADE.length], person = 0.5 + Math.random() * 1.1, school = grade <= 13;
      const often = 0.2 + Math.random() * 0.65; // 勉強する日の多さ（人ごと）
      for (let d = dow - WEEKS * 7 + 1; d <= dow; d++) {
        if (Math.random() > often) continue;
        const h = 17 + Math.floor(Math.random() * 5) + (area === '07202' ? 0 : 1);
        const start = midnight - (dow - d) * 86400000 + (Math.min(h, 23) * 60 + Math.floor(Math.random() * 60)) * 60000;
        if (start > now) continue;
        const testWeek = school && Math.floor(d / 7) === -TEST_WEEK ? 1.25 : 1; // d = 今週の月曜からの日数（先週は -7〜-1）
        const min = Math.max(15, Math.min(240, Math.round(BASE[grade] * person * (0.6 + Math.random() * 0.8) * testWeek)));
        await db.query(
          `INSERT INTO study_session_table (user_id, room_id, seat_no, started_at, ended_at, study_minutes, is_shared, tickets_earned)
           VALUES (?, 1, NULL, ?, ?, ?, TRUE, ?)`, [r.insertId, fmt(start), fmt(start + min * 60000), min, Math.floor(min / 30)]);
        sessions++;
        // ワンタップ調査（質問1: なぜ家で勉強？）にも、この1週間は半分くらい答えたことにする
        if (d > dow - 8 && Math.random() < 0.6) {
          const why = WHY[area] || [2, 3, 4];
          await db.query(
            `INSERT INTO survey_answer_table (user_id, area_code, question_no, answer_no, answered_at) VALUES (?, ?, 1, ?, ?)`,
            [r.insertId, area, why[Math.floor(Math.random() * why.length)], fmt(start)]);
        }
      }
      // ほかの質問（町が好きか・進路・幸せ度など）にも8割くらいの人が答えたことにする
      for (const [q, weights] of Object.entries(OTHER)) {
        if (Math.random() < 0.2) continue;
        const day = dow - Math.floor(Math.random() * 8);
        const at = midnight - (dow - day) * 86400000 + (19 * 60 + Math.floor(Math.random() * 180)) * 60000;
        if (at > now) continue;
        await db.query(
          `INSERT INTO survey_answer_table (user_id, area_code, question_no, answer_no, answered_at) VALUES (?, ?, ?, ?, ?)`,
          [r.insertId, area, Number(q), pickW(weights), fmt(at)]);
      }
    }
  }
  console.log(`デモのユーザー ${n}人・勉強記録 ${sessions}件 を入れました`);
  await db.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
