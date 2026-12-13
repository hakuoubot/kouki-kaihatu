// G18 設定 / G19 パスワード変更 / G20 退会 / G21 ブロック一覧 の API
//  GET  /api/settings                   ログインID・ユーザー名・お知らせ設定・タイムライン公開・ブロック人数
//  POST /api/settings/email             メールアドレスを登録・変える・消す {email, password}
//  POST /api/settings/notify            お知らせのオン・オフ {key: friend|cheer|event, on}
//  POST /api/settings/password          パスワードを変える {oldPassword, newPassword}
//  POST /api/settings/delete            退会する {password, confirm}
//  GET  /api/blocks                     ブロックした人の一覧
//  POST /api/blocks/:userId/unblock     ブロックを解除する
const express = require('express');
const bcrypt = require('bcrypt');
const db = require('../db');
const live = require('../live');
const avatarLib = require('../avatar');

const router = express.Router();
const need = (req, res, next) => (req.session.userId ? next() : res.status(401).json({ error: 'ログインしていません' }));
const NOTIFY = { friend: 'notify_friend', cheer: 'notify_cheer', event: 'notify_event', comeback: 'notify_comeback' };

// いまのパスワードを5回まちがえたら、15分は変更・退会できない（なりすまし対策。サーバーのメモリで数える）
const pwFails = new Map();
const LOCK_MS = 15 * 60000, MAX_FAIL = 5;
async function checkPassword(userId, password) {
  const f = pwFails.get(userId), now = Date.now();
  if (f && f.until > now) return { status: 429, error: 'パスワードを何度もまちがえたので、15分ほど待ってください' };
  const [[u]] = await db.query('SELECT password_hash FROM user_table WHERE user_id = ? AND is_deleted = FALSE', [userId]);
  if (u && (await bcrypt.compare(String(password || ''), u.password_hash))) { pwFails.delete(userId); return null; }
  const n = (f && !f.until ? f.n : 0) + 1;
  pwFails.set(userId, n >= MAX_FAIL ? { n: 0, until: now + LOCK_MS } : { n, until: 0 });
  return { status: 403, error: 'パスワードがちがいます' };
}

router.get('/settings', need, async (req, res) => {
  const uid = req.session.userId;
  const [[u]] = await db.query(
    `SELECT login_id, username, email, notify_friend, notify_cheer, notify_event, notify_comeback, share_timeline FROM user_table WHERE user_id = ?`, [uid]);
  if (!u) return res.status(404).json({ error: 'ユーザーが見つかりません' });
  const [[b]] = await db.query('SELECT COUNT(*) AS n FROM block_table WHERE blocker_user_id = ?', [uid]);
  res.json({
    loginId: u.login_id, username: u.username, email: u.email || '', blockCount: Number(b.n), shareTimeline: !!u.share_timeline,
    notify: { friend: !!u.notify_friend, cheer: !!u.notify_cheer, event: !!u.notify_event, comeback: !!u.notify_comeback },
  });
});

// POST /api/settings/email {email, password}  メールアドレスを登録・変える・消す（空なら消す）
// 乗っとられたときに勝手に変えられないよう、いまのパスワードもたしかめる
router.post('/settings/email', need, async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (email && !require('../mail').isEmail(email)) return res.status(400).json({ error: 'メールアドレスの形がちがいます' });
  const ng = await checkPassword(req.session.userId, req.body?.password);
  if (ng) return res.status(ng.status).json({ error: ng.error });
  await db.query('UPDATE user_table SET email = ? WHERE user_id = ?', [email || null, req.session.userId]);
  res.json({ ok: true, email });
});

router.post('/settings/notify', need, async (req, res) => {
  const col = NOTIFY[req.body?.key];
  if (!col) return res.status(400).json({ error: 'その設定はありません' });
  await db.query(`UPDATE user_table SET ${col} = ? WHERE user_id = ?`, [!!req.body.on, req.session.userId]);
  res.json({ ok: true });
});

router.post('/settings/password', need, async (req, res) => {
  const { oldPassword, newPassword } = req.body || {};
  const pw = String(newPassword || '');
  // 新規登録と同じルール（8文字以上・英字と数字をまぜる。画面設計書 G19）
  if (pw.length < 8 || pw.length > 64 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)) {
    return res.status(400).json({ error: '新しいパスワードは8文字以上で、英字と数字をまぜてください' });
  }
  if (pw === oldPassword) return res.status(400).json({ error: 'いまと同じパスワードです' });
  const ng = await checkPassword(req.session.userId, oldPassword);
  if (ng) return res.status(ng.status).json({ error: ng.status === 403 ? 'いまのパスワードがちがいます' : ng.error });
  await db.query('UPDATE user_table SET password_hash = ?, must_change_password = FALSE WHERE user_id = ?', [await bcrypt.hash(pw, 10), req.session.userId]);
  res.json({ ok: true });
});

// 退会（user_table は消さずに is_deleted を立てる）
//  消すもの: ログインID・ユーザー名・なまえ・ひとこと・パスワード（ほかの人が同じIDを使えるように別の値に置きかえる）、
//            キャラ・きせかえ・チケット・ジェム・目標・友だち・ブロック・送ったがんばれ・参加中の部屋・自分が作った部屋
//  残すもの: 勉強の記録・調査の答え・学年・市町村（だれのものか分からない形で、地区の集計にだけ使う）、
//            チャット・通報（運営が通報を確認するため）、購入の記録
router.post('/settings/delete', need, async (req, res) => {
  const uid = req.session.userId;
  if (!req.body?.confirm) return res.status(400).json({ error: '確認のチェックを入れてください' });
  const ng = await checkPassword(uid, req.body.password);
  if (ng) return res.status(ng.status).json({ error: ng.error });

  // いま部屋にいたら、先に立ち上がらせて記録を閉じてから、つながりを切る
  for (const s of (await live.io?.in(`user:${uid}`).fetchSockets()) || []) {
    try { await s.data.leave?.(); } catch (e) { console.error(e); }
    s.disconnect(true);
  }

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query(
      `UPDATE user_table SET is_deleted = TRUE, deleted_at = NOW(),
         login_id = CONCAT('~deleted~', user_id), email = NULL, username = CONCAT('~d', user_id), nickname = '退会した人',
         bio = NULL, password_hash = '!', show_town = FALSE, share_timeline = FALSE,
         notify_friend = FALSE, notify_cheer = FALSE, notify_event = FALSE, notify_comeback = FALSE, icon_type = 0
       WHERE user_id = ?`, [uid]);
    await conn.query(
      `UPDATE friend_table SET status = 3, responded_at = NOW() WHERE status IN (1, 2) AND (from_user_id = ? OR to_user_id = ?)`, [uid, uid]);
    await conn.query('DELETE FROM block_table WHERE blocker_user_id = ? OR blocked_user_id = ?', [uid, uid]);
    await conn.query('DELETE FROM cheer_table WHERE from_user_id = ?', [uid]); // 送った「がんばれ」
    for (const t of ['avatar_table', 'user_skin_table', 'wallet_table', 'user_goal_table', 'room_member_table', 'notice_read_table', 'user_icon_table', 'password_reset_table', 'push_subscription_table']) {
      await conn.query(`DELETE FROM ${t} WHERE user_id = ?`, [uid]);
    }
    // 自分が作った部屋（公式の部屋は運営のものなので残す）
    const [own] = await conn.query("SELECT room_id FROM room_table WHERE owner_user_id = ? AND room_type = 'user'", [uid]);
    if (own.length) {
      const ids = own.map((r) => r.room_id);
      await conn.query('DELETE FROM room_member_table WHERE room_id IN (?)', [ids]);
      await conn.query('DELETE FROM room_table WHERE room_id IN (?)', [ids]);
    }
    await conn.commit();
  } catch (e) {
    await conn.rollback();
    console.error(e);
    return res.status(500).json({ error: 'サーバーでエラーが起きました' });
  } finally {
    conn.release();
  }
  pwFails.delete(uid);
  req.session.destroy(() => res.json({ ok: true }));
});

router.get('/blocks', need, async (req, res) => {
  const [rows] = await db.query(
    `SELECT b.blocked_user_id AS user_id, u.nickname, u.is_deleted, a.area_name, DATE_FORMAT(b.created_at, '%c/%e') AS since
       FROM block_table b JOIN user_table u ON u.user_id = b.blocked_user_id LEFT JOIN area_table a ON a.area_code = u.area_code
      WHERE b.blocker_user_id = ? ORDER BY b.created_at DESC`, [req.session.userId]);
  const avs = await avatarLib.loadMany(rows.map((r) => r.user_id));
  res.json(rows.filter((r) => !r.is_deleted).map((r) => ({
    userId: r.user_id, nickname: r.nickname, areaName: r.area_name || '', since: r.since, avatar: avs.get(r.user_id) || null,
  })));
});

router.post('/blocks/:userId/unblock', need, async (req, res) => {
  const uid = req.session.userId, other = Number(req.params.userId);
  const [r] = await db.query('DELETE FROM block_table WHERE blocker_user_id = ? AND blocked_user_id = ?', [uid, other]);
  if (!r.affectedRows) return res.status(404).json({ error: 'その人はブロックしていません' });
  // 相手からもブロックされていなければ、いま部屋にいる2人がまたおたがいに見えるようにする
  const [[back]] = await db.query('SELECT 1 AS x FROM block_table WHERE blocker_user_id = ? AND blocked_user_id = ?', [other, uid]);
  if (!back) {
    for (const [roomId, room] of live.rooms) {
      const a = room.members.get(uid), b = room.members.get(other);
      a?.blocks.delete(other); b?.blocks.delete(uid);
      if (a || b) live.broadcast?.(roomId);
    }
  }
  res.json({ ok: true });
});

module.exports = router;
