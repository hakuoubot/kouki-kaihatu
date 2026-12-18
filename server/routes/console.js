// 管理画面（/admin/）の API。運営スタッフだけが使う（アプリのアカウントとは別。server/staff.js）
//  /api/staff/...  ログイン・ログアウト・自分のアカウント（パスワード・二段階認証）・最初のオーナーを作る
//  /api/admin/...  ダッシュボード・通報・利用停止・部屋・スタッフ・操作の記録
// ここにない管理の API（集計・お知らせ・お問い合わせ・写真アイコン）は、それぞれのファイルの adminRouter にある
const express = require('express');
const bcrypt = require('bcrypt');
const QRCode = require('qrcode');
const db = require('../db');
const live = require('../live');
const staff = require('../staff');

const auth = express.Router();
const admin = express.Router();
const wrap = (fn) => async (req, res) => {
  try { await fn(req, res); } catch (e) { if (!e.status) console.error(e); res.status(e.status || 500).json({ error: e.status ? e.message : 'エラーが起きました' }); }
};
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const iso = (d) => (d ? new Date(d).toISOString() : null);
const LOGIN_RE = /^[a-z0-9_.-]{4,32}$/;
const NAME_MAX = 30;

const shapeStaff = (s) => ({ staffId: s.staff_id, loginId: s.login_id, name: s.display_name, role: s.role, roleName: staff.ROLES[s.role]?.name,
  twoFactor: !!s.totp_enabled, mustChange: !!s.must_change_password, active: s.is_active === undefined ? true : !!s.is_active,
  lastLoginAt: iso(s.last_login_at), createdAt: iso(s.created_at) });
async function staffCount() { const [[n]] = await db.query('SELECT COUNT(*) AS n FROM staff_table'); return Number(n.n); }
function startSession(req, st) {
  return new Promise((resolve, reject) => req.session.regenerate((e) => {
    if (e) return reject(e);
    req.session.staffId = st.staff_id; req.session.staffLoginAt = Date.now(); req.session.staffSeenAt = Date.now();
    resolve();
  }));
}

// ---------- 最初のオーナー ----------
// スタッフがまだ1人もいないときだけ。いまの管理者アカウント（アプリの ADMIN_USERNAMES の人）のログインIDとパスワードか、
// サーバーの ADMIN_SETUP_CODE を知っている人だけが作れる。作ったあとは ADMIN_USERNAMES は使わない
auth.get('/setup', wrap(async (req, res) => {
  res.json({ needed: (await staffCount()) === 0, codeEnabled: !!process.env.ADMIN_SETUP_CODE });
}));
auth.post('/setup', wrap(async (req, res) => {
  const b = req.body || {};
  if ((await staffCount()) > 0) throw bad('もう管理者がいます。ログインしてください', 409);
  let ok = false;
  if (process.env.ADMIN_SETUP_CODE && b.setupCode && b.setupCode === process.env.ADMIN_SETUP_CODE) ok = true;
  if (!ok && b.appLoginId) {
    const legacy = new Set((process.env.ADMIN_USERNAMES || '').split(',').map((s) => s.trim()).filter(Boolean));
    const [[u]] = await db.query('SELECT username, password_hash FROM user_table WHERE login_id = ? AND is_deleted = FALSE', [String(b.appLoginId)]);
    ok = !!u && legacy.has(u.username) && (await bcrypt.compare(String(b.appPassword || ''), u.password_hash));
  }
  if (!ok) { await staff.audit(req, 'setup_failed', { staffId: null }); throw bad('確かめられませんでした。いまの管理者アカウントのログインIDとパスワードを入れてください', 403); }
  const loginId = String(b.loginId || '').trim().toLowerCase();
  const name = String(b.name || '').trim();
  if (!LOGIN_RE.test(loginId)) throw bad('ログインIDは 半角英小文字・数字・_.- で4〜32文字にしてください');
  if (!name || name.length > NAME_MAX) throw bad(`名前は1〜${NAME_MAX}文字にしてください`);
  const pwErr = staff.checkPassword(b.password); if (pwErr) throw bad(pwErr);
  const [r] = await db.query(
    `INSERT INTO staff_table (login_id, display_name, password_hash, role, must_change_password) VALUES (?, ?, ?, 'owner', FALSE)`,
    [loginId, name, await bcrypt.hash(String(b.password), 10)]);
  await staff.audit(req, 'staff.setup_owner', { staffId: r.insertId, type: 'staff', id: r.insertId });
  const [[st]] = await db.query('SELECT * FROM staff_table WHERE staff_id = ?', [r.insertId]);
  await startSession(req, st);
  res.json({ ok: true, staff: shapeStaff(st) });
}));

// ---------- ログイン ----------
auth.post('/login', wrap(async (req, res) => {
  const b = req.body || {};
  const loginId = String(b.loginId || '').trim().toLowerCase();
  const [[st]] = await db.query('SELECT * FROM staff_table WHERE login_id = ?', [loginId]);
  const ng = async () => {
    await staff.audit(req, 'login_failed', { staffId: st?.staff_id ?? null, detail: st ? null : `ID ${loginId.slice(0, 32)}` });
    throw bad('ログインIDかパスワード（またはコード）がちがいます', 401);
  };
  if (!st || !st.is_active) return ng();
  if (st.locked_until && new Date(st.locked_until) > new Date()) throw bad(`${staff.LOCK_MIN}分ほど待ってからもう一度ためしてください`, 423);
  const pwOk = await bcrypt.compare(String(b.password || ''), st.password_hash);
  if (pwOk && st.totp_enabled && !b.code) return res.json({ need2fa: true }); // パスワードは合っている。次は6けたのコード
  const codeOk = !st.totp_enabled || staff.verifyTotp(st.totp_secret, b.code, st.staff_id);
  if (!pwOk || !codeOk) {
    const fails = st.failed_count + 1;
    await db.query(`UPDATE staff_table SET failed_count = ?, locked_until = IF(? >= ?, NOW() + INTERVAL ? MINUTE, NULL) WHERE staff_id = ?`,
      [fails >= staff.LOCK_TRIES ? 0 : fails, fails, staff.LOCK_TRIES, staff.LOCK_MIN, st.staff_id]);
    return ng();
  }
  await db.query('UPDATE staff_table SET failed_count = 0, locked_until = NULL, last_login_at = NOW() WHERE staff_id = ?', [st.staff_id]);
  await startSession(req, st);
  await staff.audit(req, 'login', { staffId: st.staff_id });
  res.json({ ok: true, staff: shapeStaff(st) });
}));
auth.post('/logout', (req, res) => {
  if (!req.session?.staffId) return res.json({ ok: true });
  const sid = req.session.staffId;
  staff.audit(req, 'logout', { staffId: sid }).catch(() => {});
  req.session.destroy(() => { res.clearCookie('sn_staff'); res.json({ ok: true }); });
});

// ---------- 自分のアカウント ----------
auth.get('/me', staff.need('self'), wrap(async (req, res) => {
  const [[st]] = await db.query('SELECT * FROM staff_table WHERE staff_id = ?', [req.staff.staff_id]);
  res.json({ ...shapeStaff(st), can: staff.ROLES[st.role].can, idleMinutes: staff.IDLE_MS / 60000 });
}));
auth.post('/password', staff.need('self'), wrap(async (req, res) => {
  const b = req.body || {};
  const [[st]] = await db.query('SELECT password_hash FROM staff_table WHERE staff_id = ?', [req.staff.staff_id]);
  if (!(await bcrypt.compare(String(b.current || ''), st.password_hash))) throw bad('いまのパスワードがちがいます');
  const err = staff.checkPassword(b.next); if (err) throw bad(err);
  if (b.next === b.current) throw bad('いまとちがうパスワードにしてください');
  await db.query('UPDATE staff_table SET password_hash = ?, must_change_password = FALSE WHERE staff_id = ?', [await bcrypt.hash(String(b.next), 10), req.staff.staff_id]);
  await staff.audit(req, 'self.password', { type: 'staff', id: req.staff.staff_id });
  res.json({ ok: true });
}));
// 二段階認証: 1) start で鍵とQRコード → 2) 認証アプリに出た6けたで enable
auth.post('/2fa/start', staff.need('self'), wrap(async (req, res) => {
  const secret = staff.newSecret();
  req.session.pendingTotp = secret;
  const url = staff.otpauthUrl(secret, req.staff.login_id);
  res.json({ secret, url, qr: await QRCode.toDataURL(url, { margin: 1, width: 220 }) });
}));
auth.post('/2fa/enable', staff.need('self'), wrap(async (req, res) => {
  const secret = req.session.pendingTotp;
  if (!secret) throw bad('はじめからやりなおしてください');
  if (!staff.verifyTotp(secret, req.body?.code, null)) throw bad('コードがちがいます。認証アプリの、いまの6けたを入れてください');
  await db.query('UPDATE staff_table SET totp_secret = ?, totp_enabled = TRUE WHERE staff_id = ?', [secret, req.staff.staff_id]);
  delete req.session.pendingTotp;
  await staff.audit(req, 'self.2fa_on', { type: 'staff', id: req.staff.staff_id });
  res.json({ ok: true });
}));
auth.post('/2fa/disable', staff.need('self'), wrap(async (req, res) => {
  const [[st]] = await db.query('SELECT password_hash FROM staff_table WHERE staff_id = ?', [req.staff.staff_id]);
  if (!(await bcrypt.compare(String(req.body?.password || ''), st.password_hash))) throw bad('パスワードがちがいます');
  await db.query('UPDATE staff_table SET totp_secret = NULL, totp_enabled = FALSE WHERE staff_id = ?', [req.staff.staff_id]);
  await staff.audit(req, 'self.2fa_off', { type: 'staff', id: req.staff.staff_id });
  res.json({ ok: true });
}));

// ---------- ダッシュボード ----------
admin.get('/dashboard', staff.need('dashboard'), wrap(async (req, res) => {
  const q1 = async (sql, p = []) => Number((await db.query(sql, p))[0][0].n);
  let here = 0, seated = 0;
  for (const r of live.rooms.values()) for (const m of r.members.values()) { if (m.bot) continue; here++; if (m.seat != null) seated++; }
  res.json({
    now: { here, seated },
    today: {
      studied: await q1('SELECT COUNT(DISTINCT user_id) AS n FROM study_session_table WHERE started_at >= CURDATE()'),
      minutes: await q1('SELECT COALESCE(SUM(study_minutes), 0) AS n FROM study_session_table WHERE started_at >= CURDATE()'),
      signups: await q1('SELECT COUNT(*) AS n FROM user_table WHERE created_at >= CURDATE()'),
    },
    users: await q1('SELECT COUNT(*) AS n FROM user_table WHERE is_deleted = FALSE'),
    todo: {
      reports: await q1('SELECT COUNT(*) AS n FROM report_table WHERE status <> 3 AND reason <> 6'),
      icons: await q1('SELECT COUNT(DISTINCT target_user_id) AS n FROM report_table WHERE status = 1 AND reason = 6'),
      contacts: await q1("SELECT COUNT(*) AS n FROM contact_table WHERE status <> 'done'"),
      suspended: await q1('SELECT COUNT(*) AS n FROM user_table WHERE suspended_until > NOW()'),
    },
    noTwoFactor: !req.staff.totp_enabled,
  });
}));

// ---------- 通報（写真アイコンの通報は、同じ画面の上に写真といっしょに出す: routes/icon.js） ----------
const REASONS = { 1: '悪口・いやがらせ', 2: '連絡先・SNS', 3: '会おうと言われた', 4: '名前・アバター', 5: 'なりすまし', 6: '写真アイコン', 9: 'その他' };
admin.get('/reports', staff.need('moderation'), wrap(async (req, res) => {
  const status = ['open', 'done', 'all'].includes(req.query.status) ? req.query.status : 'open';
  const where = status === 'open' ? 'AND r.status <> 3' : status === 'done' ? 'AND r.status = 3' : '';
  const [rows] = await db.query(
    `SELECT r.report_id, r.reason, r.detail, r.also_blocked, r.status, r.created_at, r.handled_at, r.room_id, rm.room_name,
            t.user_id AS t_id, t.nickname AS t_nick, t.username AS t_user, t.suspended_until AS t_susp,
            p.nickname AS p_nick, p.username AS p_user,
            (SELECT COUNT(DISTINCT x.reporter_user_id) FROM report_table x WHERE x.target_user_id = r.target_user_id AND x.created_at >= NOW() - INTERVAL 30 DAY) AS t_reporters
       FROM report_table r JOIN user_table t ON t.user_id = r.target_user_id
       LEFT JOIN user_table p ON p.user_id = r.reporter_user_id
       LEFT JOIN room_table rm ON rm.room_id = r.room_id
      WHERE r.reason <> 6 ${where} ORDER BY r.report_id DESC LIMIT 200`);
  res.json({ reports: rows.map((r) => ({
    id: r.report_id, reason: REASONS[r.reason] || r.reason, detail: r.detail, alsoBlocked: !!r.also_blocked, status: r.status,
    at: iso(r.created_at), handledAt: iso(r.handled_at), room: r.room_id ? { id: r.room_id, name: r.room_name } : null,
    target: { userId: r.t_id, nickname: r.t_nick, username: r.t_user, suspendedUntil: iso(r.t_susp), reporters30d: Number(r.t_reporters) },
    reporter: { nickname: r.p_nick, username: r.p_user },
  })) });
}));
// 通報の前後30分の、その部屋でのチャット（だれが何を言ったかを確かめる）
admin.get('/reports/:id/chat', staff.need('moderation'), wrap(async (req, res) => {
  const [[r]] = await db.query('SELECT room_id, target_user_id, created_at FROM report_table WHERE report_id = ?', [Number(req.params.id)]);
  if (!r) throw bad('通報が見つかりません', 404);
  if (!r.room_id) return res.json({ messages: [] });
  const [rows] = await db.query(
    `SELECT c.user_id, u.nickname, c.body, c.sent_at FROM chat_message_table c JOIN user_table u USING (user_id)
      WHERE c.room_id = ? AND c.sent_at BETWEEN ? - INTERVAL 30 MINUTE AND ? + INTERVAL 5 MINUTE ORDER BY c.message_id LIMIT 200`,
    [r.room_id, r.created_at, r.created_at]);
  await staff.audit(req, 'report.view_chat', { type: 'report', id: Number(req.params.id) });
  res.json({ messages: rows.map((m) => ({ target: m.user_id === r.target_user_id, nickname: m.nickname, body: m.body, at: iso(m.sent_at) })) });
}));
admin.post('/reports/:id', staff.need('moderation'), wrap(async (req, res) => {
  const id = Number(req.params.id), status = Number(req.body?.status);
  if (![1, 2, 3].includes(status)) throw bad('状態をえらんでください');
  const [r] = await db.query(`UPDATE report_table SET status = ?, handled_at = IF(? = 3, NOW(), handled_at) WHERE report_id = ?`, [status, status, id]);
  if (!r.affectedRows) throw bad('通報が見つかりません', 404);
  await staff.audit(req, 'report.status', { type: 'report', id, detail: `状態 ${status}` });
  res.json({ ok: true });
}));

// ---------- 利用者（さがす・利用停止） ----------
admin.get('/users', staff.need('moderation'), wrap(async (req, res) => {
  const q = String(req.query.q || '').trim().replace(/^@/, '');
  const filter = req.query.filter === 'suspended';
  const page = Math.max(0, Math.floor(Number(req.query.page)) || 0);
  const PER = 50;
  // なにも入れていないときは、新しく登録した人から順に全員（50人ずつ）
  const [rows] = await db.query(
    `SELECT u.user_id, u.username, u.nickname, u.grade, a.area_name, u.created_at, u.suspended_until, u.suspend_reason, u.is_deleted,
            (SELECT COUNT(DISTINCT r.reporter_user_id) FROM report_table r WHERE r.target_user_id = u.user_id) AS reporters,
            (SELECT MAX(s.started_at) FROM study_session_table s WHERE s.user_id = u.user_id) AS last_study
       FROM user_table u LEFT JOIN area_table a ON a.area_code = u.area_code
      WHERE ${filter ? 'u.suspended_until > NOW()' : q ? '(u.username = ? OR u.login_id = ? OR u.nickname = ?)' : 'TRUE'}
      ORDER BY u.user_id DESC LIMIT ? OFFSET ?`, [...(filter || !q ? [] : [q, q, q]), PER + 1, page * PER]);
  const more = rows.length > PER;
  const [[{ n }]] = await db.query('SELECT COUNT(*) AS n FROM user_table');
  res.json({ page, more, total: Number(n), users: rows.slice(0, PER).map((u) => ({ userId: u.user_id, username: u.username, nickname: u.nickname, grade: u.grade, area: u.area_name,
    createdAt: iso(u.created_at), suspendedUntil: u.suspended_until && new Date(u.suspended_until) > new Date() ? iso(u.suspended_until) : null,
    suspendReason: u.suspend_reason, deleted: !!u.is_deleted, reporters: Number(u.reporters), lastStudy: iso(u.last_study) })) });
}));
const FOREVER = '9999-12-31 00:00:00';
admin.post('/users/:id/suspend', staff.need('moderation'), wrap(async (req, res) => {
  const id = Number(req.params.id), b = req.body || {};
  const days = Number(b.days);
  if (![1, 3, 7, 30, 0].includes(days)) throw bad('期間をえらんでください');
  const reason = String(b.reason || '').trim().slice(0, 100);
  if (!reason) throw bad('本人に見せる理由を書いてください');
  const [r] = await db.query(
    `UPDATE user_table SET suspended_until = ${days ? 'NOW() + INTERVAL ? DAY' : '?'}, suspend_reason = ? WHERE user_id = ? AND is_deleted = FALSE`,
    [days || FOREVER, reason, id]);
  if (!r.affectedRows) throw bad('利用者が見つかりません', 404);
  // いま使っている端末からも外す（部屋から出す）
  live.io?.in(`user:${id}`).disconnectSockets(true);
  await staff.audit(req, 'user.suspend', { type: 'user', id, detail: `${days ? days + '日' : '無期限'}・${reason}${b.note ? '・メモ: ' + String(b.note).slice(0, 200) : ''}` });
  res.json({ ok: true });
}));
admin.post('/users/:id/unsuspend', staff.need('moderation'), wrap(async (req, res) => {
  const id = Number(req.params.id);
  await db.query('UPDATE user_table SET suspended_until = NULL, suspend_reason = NULL WHERE user_id = ?', [id]);
  await staff.audit(req, 'user.unsuspend', { type: 'user', id });
  res.json({ ok: true });
}));

// ---------- 部屋（公式の部屋を作る・部屋を消す） ----------
const THEMES = ['classic', 'aizu', 'washitsu', 'library', 'cafe', 'attic', 'school', 'train', 'rooftop', 'spring'];
const FLOORS = ['planks', 'parquet', 'stone', 'hex', 'checker', 'carpet', 'rug', 'concrete', 'grass'];
const CATEGORIES = ['地域', '受験', 'テスト前', '資格', '進路', '生活', 'クラス・部活'];
admin.get('/rooms', staff.need('rooms'), wrap(async (req, res) => {
  const [rows] = await db.query(
    `SELECT r.room_id, r.room_name, r.room_type, r.category, r.visibility, r.room_code, r.description, r.theme, r.floor_style, r.created_at,
            u.nickname AS owner_nick, u.username AS owner_user
       FROM room_table r LEFT JOIN user_table u ON u.user_id = r.owner_user_id AND r.owner_user_id <> 0
      ORDER BY (r.room_type IN ('official', 'area', 'anonymous') OR r.owner_user_id IS NULL OR r.owner_user_id = 0) DESC, r.room_id DESC LIMIT 300`);
  res.json({ themes: THEMES, floors: FLOORS, categories: CATEGORIES, rooms: rows.map((r) => ({
    id: r.room_id, name: r.room_name, code: r.room_code, type: r.room_type, category: r.category, visibility: r.visibility, description: r.description,
    theme: r.theme, floor: r.floor_style, createdAt: iso(r.created_at), owner: r.owner_user ? { nickname: r.owner_nick, username: r.owner_user } : null,
    ...live.count(r.room_id) })) });
}));
admin.post('/rooms', staff.need('rooms'), wrap(async (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').normalize('NFKC').trim(), description = String(b.description || '').normalize('NFKC').trim();
  if (!name || [...name].length > 16) throw bad('部屋の名前は1〜16文字にしてください');
  if ([...description].length > 40) throw bad('説明は40文字までです');
  if (!CATEGORIES.includes(b.category)) throw bad('カテゴリを選んでください');
  if (b.theme && !THEMES.includes(b.theme)) throw bad('内装の名前がちがいます');
  if (b.floor && !FLOORS.includes(b.floor)) throw bad('床の名前がちがいます');
  const [r] = await db.query(
    `INSERT INTO room_table (room_name, room_type, category, visibility, room_code, description, capacity, owner_user_id, theme, floor_style)
     VALUES (?, 'official', ?, 'public', ?, ?, 12, NULL, ?, ?)`, [name, b.category, require('../roomcode').newCode(), description || null, b.theme || 'classic', b.floor || null]);
  await staff.audit(req, 'room.create', { type: 'room', id: r.insertId, detail: name });
  res.json({ ok: true, id: r.insertId });
}));
admin.post('/rooms/:id/delete', staff.need('rooms'), wrap(async (req, res) => {
  const id = Number(req.params.id);
  const [[r]] = await db.query('SELECT room_id, room_name, room_type FROM room_table WHERE room_id = ?', [id]);
  if (!r) throw bad('その部屋はありません', 404);
  if (['area', 'anonymous'].includes(r.room_type)) throw bad('はじめからある部屋（地域・全国）は消せません');
  if (live.count(id).here > 0) throw bad('部屋にだれかいるので、いまは消せません');
  await db.query('DELETE FROM room_member_table WHERE room_id = ?', [id]);
  await db.query('DELETE FROM room_table WHERE room_id = ?', [id]);
  await staff.audit(req, 'room.delete', { type: 'room', id, detail: `${r.room_name}${req.body?.reason ? '・' + String(req.body.reason).slice(0, 100) : ''}` });
  res.json({ ok: true });
}));

// ---------- お試し用のボット（会津の部屋に今だけ出す。server/bots.js） ----------
const bots = require('../bots');
admin.get('/bots', staff.need('rooms'), wrap(async (req, res) => res.json(bots.status())));
admin.post('/bots', staff.need('rooms'), wrap(async (req, res) => {
  const b = req.body || {};
  if (b.on === false) {
    const st = bots.stop();
    await staff.audit(req, 'bots.stop', { type: 'room' });
    return res.json(st);
  }
  const st = await bots.start({ count: b.count, minutes: b.minutes });
  await staff.audit(req, 'bots.start', { type: 'room', detail: `${st.bots.length}人・${st.until}まで` });
  res.json(st);
}));

// ---------- スタッフ（オーナーだけ） ----------
admin.get('/staff', staff.need('staff'), wrap(async (req, res) => {
  const [rows] = await db.query('SELECT * FROM staff_table ORDER BY is_active DESC, staff_id');
  res.json({ staff: rows.map(shapeStaff), roles: Object.entries(staff.ROLES).map(([key, v]) => ({ key, name: v.name, can: v.can })) });
}));
admin.post('/staff', staff.need('staff'), wrap(async (req, res) => {
  const b = req.body || {};
  const loginId = String(b.loginId || '').trim().toLowerCase(), name = String(b.name || '').trim();
  if (!LOGIN_RE.test(loginId)) throw bad('ログインIDは 半角英小文字・数字・_.- で4〜32文字にしてください');
  if (!name || name.length > NAME_MAX) throw bad(`名前は1〜${NAME_MAX}文字にしてください`);
  if (!staff.ROLES[b.role]) throw bad('役割をえらんでください');
  const pw = staff.tempPassword();
  try {
    const [r] = await db.query('INSERT INTO staff_table (login_id, display_name, password_hash, role, created_by) VALUES (?, ?, ?, ?, ?)',
      [loginId, name, await bcrypt.hash(pw, 10), b.role, req.staff.staff_id]);
    await staff.audit(req, 'staff.create', { type: 'staff', id: r.insertId, detail: `${loginId}・${b.role}` });
    res.json({ ok: true, staffId: r.insertId, tempPassword: pw });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') throw bad('そのログインIDはもう使われています', 409);
    throw e;
  }
}));
async function ownersLeft(exceptId) {
  const [[n]] = await db.query("SELECT COUNT(*) AS n FROM staff_table WHERE role = 'owner' AND is_active = TRUE AND staff_id <> ?", [exceptId]);
  return Number(n.n);
}
admin.post('/staff/:id', staff.need('staff'), wrap(async (req, res) => {
  const id = Number(req.params.id), b = req.body || {};
  const [[st]] = await db.query('SELECT * FROM staff_table WHERE staff_id = ?', [id]);
  if (!st) throw bad('スタッフが見つかりません', 404);
  const out = { ok: true };
  if (b.role !== undefined && b.role !== st.role) {
    if (!staff.ROLES[b.role]) throw bad('役割をえらんでください');
    if (st.role === 'owner' && (await ownersLeft(id)) === 0) throw bad('オーナーが1人もいなくなるので変えられません');
    await db.query('UPDATE staff_table SET role = ? WHERE staff_id = ?', [b.role, id]);
    await staff.audit(req, 'staff.role', { type: 'staff', id, detail: `${st.role} → ${b.role}` });
  }
  if (b.active !== undefined && !!b.active !== !!st.is_active) {
    if (id === req.staff.staff_id) throw bad('自分は止められません');
    if (!b.active && st.role === 'owner' && (await ownersLeft(id)) === 0) throw bad('オーナーが1人もいなくなるので止められません');
    await db.query('UPDATE staff_table SET is_active = ? WHERE staff_id = ?', [!!b.active, id]);
    await staff.audit(req, b.active ? 'staff.activate' : 'staff.deactivate', { type: 'staff', id });
  }
  if (b.resetPassword) {
    const pw = staff.tempPassword();
    await db.query('UPDATE staff_table SET password_hash = ?, must_change_password = TRUE, failed_count = 0, locked_until = NULL WHERE staff_id = ?', [await bcrypt.hash(pw, 10), id]);
    await staff.audit(req, 'staff.reset_password', { type: 'staff', id });
    out.tempPassword = pw;
  }
  if (b.reset2fa) {
    await db.query('UPDATE staff_table SET totp_secret = NULL, totp_enabled = FALSE WHERE staff_id = ?', [id]);
    await staff.audit(req, 'staff.reset_2fa', { type: 'staff', id });
  }
  res.json(out);
}));

// ---------- 操作の記録 ----------
admin.get('/audit', staff.need('audit'), wrap(async (req, res) => {
  const page = Math.max(0, Number(req.query.page) || 0);
  const action = String(req.query.action || '').replace(/[^a-z_.]/g, '');
  const [rows] = await db.query(
    `SELECT a.*, s.display_name, s.login_id FROM staff_audit_table a LEFT JOIN staff_table s ON s.staff_id = a.staff_id
      ${action ? 'WHERE a.action LIKE ?' : ''} ORDER BY a.audit_id DESC LIMIT 100 OFFSET ?`, action ? [action + '%', page * 100] : [page * 100]);
  res.json({ page, items: rows.map((a) => ({ at: iso(a.created_at), staff: a.display_name ? `${a.display_name}（${a.login_id}）` : null,
    action: a.action, target: a.target_type ? `${a.target_type} ${a.target_id ?? ''}`.trim() : null, detail: a.detail, ip: a.ip })) });
}));

// ジェムの購入（お問い合わせ「ジェムがふえない」などの確認用。テスト用の支払いだけ）
admin.get('/purchases', staff.need('support'), wrap(async (req, res) => {
  const q = String(req.query.q || '').trim().replace(/^@/, '');
  const [rows] = await db.query(
    `SELECT p.*, u.username, u.nickname FROM purchase_table p JOIN user_table u ON u.user_id = p.user_id
      ${q ? 'WHERE u.username = ? OR u.login_id = ?' : ''} ORDER BY p.purchase_id DESC LIMIT 100`, q ? [q, q] : []);
  const [[m]] = await db.query(
    `SELECT COUNT(*) AS n, COALESCE(SUM(price_yen), 0) AS yen FROM purchase_table WHERE status = 1 AND purchased_at >= DATE_FORMAT(NOW(), '%Y-%m-01')`);
  res.json({ mode: require('../gems').mode(), month: { count: Number(m.n), yen: Number(m.yen) },
    items: rows.map((p) => ({ id: p.purchase_id, at: iso(p.purchased_at), user: `${p.nickname}（@${p.username}）`, gems: p.gem_amount,
      yen: p.price_yen, store: p.store, ref: p.transaction_id, status: p.status })) });
}));

module.exports = { auth, admin };
