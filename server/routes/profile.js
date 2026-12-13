// プロフィール（G12）と 記録（G24）の API
//  GET  /api/profile          自分のプロフィール + 目標の選択肢 + これまでの勉強
//  POST /api/profile          プロフィールを保存（なまえ・@ユーザー名・学年・市町村・市町村表示・ひとこと・目標）
//  GET  /api/records          自分の記録（合計・この7日間・連続日数・いちばん長い日・さいきんの記録（教科・内容）・教科ごとの時間）
//  POST /api/records/share    記録をタイムラインに出すか
const express = require('express');
const db = require('../db');
const { hasProblem } = require('../filter');
const stats = require('../stats');

const router = express.Router();
const need = (req, res, next) => (req.session.userId ? next() : res.status(401).json({ error: 'ログインしていません' }));
const GRADES = require('../../public/js/grades.js').CODES; // 学年の番号（public/js/grades.js）
const NAME_MAX = 8, BIO_MAX = 30, GOAL_MAX = 22;
const adminNames = () => new Set((process.env.ADMIN_USERNAMES || '').split(',').map((s) => s.trim()).filter(Boolean));

// 日ごとの勉強時間（分）。日付は日本時間の YYYY-MM-DD
async function dailyMinutes(userId) {
  const [rows] = await db.query(
    `SELECT DATE_FORMAT(started_at, '%Y-%m-%d') AS d, SUM(study_minutes) AS m FROM study_session_table
      WHERE user_id = ? AND study_minutes > 0 GROUP BY d ORDER BY d`, [userId]);
  return new Map(rows.map((r) => [r.d, Number(r.m)]));
}
// 今日（今日まだなら昨日）からさかのぼって、毎日勉強した日数
function streak(days) {
  let t = stats.dayStart(stats.today());
  if (!days.has(stats.ymd(t))) t -= 86400000;
  let n = 0;
  while (days.has(stats.ymd(t))) { n++; t -= 86400000; }
  return n;
}
async function summary(userId) {
  const days = await dailyMinutes(userId);
  let total = 0, best = 0;
  for (const m of days.values()) { total += m; best = Math.max(best, m); }
  return { totalMinutes: total, streakDays: streak(days), bestDayMinutes: best, days };
}

router.get('/profile', need, async (req, res) => {
  const uid = req.session.userId;
  const [[u]] = await db.query(
    `SELECT u.nickname, u.username, u.grade, u.area_code, a.area_name, u.show_town, u.bio, u.share_timeline
       FROM user_table u LEFT JOIN area_table a USING (area_code) WHERE u.user_id = ?`, [uid]);
  if (!u) return res.status(404).json({ error: 'ユーザーが見つかりません' });
  const [goals] = await db.query(
    'SELECT goal_id AS id, goal_group AS grp, goal_name AS name FROM goal_table WHERE is_active = TRUE ORDER BY sort_order');
  const [mine] = await db.query('SELECT goal_id FROM user_goal_table WHERE user_id = ?', [uid]);
  const s = await summary(uid);
  res.json({
    nickname: u.nickname, username: u.username, grade: u.grade, areaCode: u.area_code, areaName: u.area_name,
    showTown: !!u.show_town, bio: u.bio || '', shareTimeline: !!u.share_timeline,
    goals: mine.map((g) => g.goal_id), goalOptions: goals,
    totalMinutes: s.totalMinutes, streakDays: s.streakDays,
  });
});

router.post('/profile', need, async (req, res) => {
  const uid = req.session.userId;
  const b = req.body || {};
  const nickname = String(b.nickname || '').normalize('NFKC').trim();
  const username = String(b.username || '').trim().replace(/^@/, '');
  const bio = String(b.bio || '').normalize('NFKC').replace(/[\r\n\t]/g, ' ').trim();
  const grade = b.grade === '' || b.grade == null ? null : Number(b.grade);
  const goals = [...new Set((Array.isArray(b.goals) ? b.goals : []).map(Number).filter(Number.isInteger))];
  const bad = (msg) => res.status(400).json({ error: msg });

  if (!nickname) return bad('なまえを入れてください');
  if ([...nickname].length > NAME_MAX) return bad(`なまえは${NAME_MAX}文字までです`);
  if (!/^[A-Za-z0-9_]{4,15}$/.test(username)) return bad('ユーザー名は半角の英数字と _ で4〜15文字です');
  if (grade !== null && !GRADES.includes(grade)) return bad('学年をえらびなおしてください');
  if ([...bio].length > BIO_MAX) return bad(`ひとことは${BIO_MAX}文字までです`);
  if (hasProblem(nickname)) return bad('なまえに、連絡先や使えない言葉が入っています');
  if (bio && hasProblem(bio)) return bad('ひとことに、連絡先（電話番号・SNSのID・URL）や使えない言葉が入っています');
  if (goals.length > GOAL_MAX) return bad('目標が多すぎます');

  const [[area]] = await db.query('SELECT area_code FROM area_table WHERE area_code = ?', [String(b.areaCode || '')]);
  if (!area) return bad('住んでいる市町村をえらんでください');
  if (goals.length) {
    const [ok] = await db.query('SELECT goal_id FROM goal_table WHERE is_active = TRUE AND goal_id IN (?)', [goals]);
    if (ok.length !== goals.length) return bad('えらべない目標がふくまれています');
  }
  const [[cur]] = await db.query('SELECT username FROM user_table WHERE user_id = ?', [uid]);
  if (!cur) return res.status(404).json({ error: 'ユーザーが見つかりません' });
  // 大文字・小文字だけちがう名前も「同じ」とみなす（まぎらわしいなりすましを防ぐ）
  const [[dup]] = await db.query(
    'SELECT user_id FROM user_table WHERE LOWER(username) = LOWER(?) AND user_id <> ?', [username, uid]);
  if (dup) return res.status(409).json({ error: 'そのユーザー名はもう使われています' });
  // 管理者は .env の ADMIN_USERNAMES（ユーザー名）で決めているので、変えると集計画面が見られなくなる
  const admins = adminNames();
  if (admins.has(cur.username) && !admins.has(username) && !b.confirmAdmin) {
    return res.status(409).json({
      needConfirm: true,
      error: `いまのユーザー名「${cur.username}」は管理者です。変えると集計画面が見られなくなります。変えたあとで Render の ADMIN_USERNAMES も「${username}」に直してください。それでも変えるなら、もう一度「保存する」を押してください`,
    });
  }

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query(
      `UPDATE user_table SET nickname = ?, username = ?, grade = ?, area_code = ?, show_town = ?, bio = ? WHERE user_id = ?`,
      [nickname, username, grade, area.area_code, !!b.showTown, bio || null, uid]);
    await conn.query('DELETE FROM user_goal_table WHERE user_id = ?', [uid]);
    if (goals.length) await conn.query('INSERT INTO user_goal_table (user_id, goal_id) VALUES ?', [goals.map((g) => [uid, g])]);
    await conn.commit();
  } catch (e) {
    await conn.rollback();
    if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'そのユーザー名はもう使われています' });
    throw e;
  } finally {
    conn.release();
  }
  res.json({ ok: true, nickname, username });
});

router.get('/records', need, async (req, res) => {
  const uid = req.session.userId;
  const s = await summary(uid);
  // この7日間（6日前〜今日）
  const t0 = stats.dayStart(stats.today());
  const week = [];
  for (let i = 6; i >= 0; i--) {
    const d = stats.ymd(t0 - i * 86400000);
    week.push({ date: d, minutes: s.days.get(d) || 0 });
  }
  // さいきんの記録は「なにを勉強したか」（教科・内容）を出す。部屋の名前は出さない
  const [recent] = await db.query(
    `SELECT s.session_id AS id, DATE_FORMAT(s.started_at, '%Y-%m-%d %H:%i') AS startedAt, s.study_minutes AS minutes, s.subject, s.memo,
            (SELECT COUNT(*) FROM cheer_table c WHERE c.session_id = s.session_id) AS cheers
       FROM study_session_table s
      WHERE s.user_id = ? AND s.study_minutes > 0 ORDER BY s.started_at DESC LIMIT 10`, [uid]);
  // 教科ごとの時間（この30日間）。教科をえらばなかった記録は「教科なし」
  const [bySubject] = await db.query(
    `SELECT COALESCE(subject, '') AS subject, SUM(study_minutes) AS minutes FROM study_session_table
      WHERE user_id = ? AND study_minutes > 0 AND started_at >= CURDATE() - INTERVAL 29 DAY
      GROUP BY COALESCE(subject, '') ORDER BY minutes DESC`, [uid]);
  const [[u]] = await db.query('SELECT share_timeline FROM user_table WHERE user_id = ?', [uid]);
  res.json({
    totalMinutes: s.totalMinutes, streakDays: s.streakDays, bestDayMinutes: s.bestDayMinutes,
    weekMinutes: week.reduce((a, w) => a + w.minutes, 0), week, shareTimeline: !!u?.share_timeline,
    recent: recent.map((r) => ({ ...r, cheers: Number(r.cheers) })),
    bySubject: bySubject.map((b) => ({ subject: b.subject, minutes: Number(b.minutes) })),
  });
});

router.post('/records/share', need, async (req, res) => {
  const share = !!(req.body && req.body.share);
  await db.query('UPDATE user_table SET share_timeline = ? WHERE user_id = ?', [share, req.session.userId]);
  res.json({ shareTimeline: share });
});

module.exports = router;
