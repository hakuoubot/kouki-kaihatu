// ADM: 運営スタッフ専用の管理画面（アプリのアカウントとは別）
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, signup, Client, connect, join, sleep, staffLogin } = require('./helpers');

let ctx, legacy;
const sockets = [];
before(async () => {
  ctx = await startServer();
  legacy = await signup(ctx.base, { username: 'test_admin' }); // 前の管理者（アプリの ADMIN_USERNAMES）
});
after(() => sockets.forEach((s) => s.close()));
const staff = () => require('../server/staff');
const code = (secret, offset = 0) => staff().totp(secret, Math.floor(Date.now() / 30000) + offset);

test('ADM-01 スタッフが1人もいないときだけ、前の管理者のアカウントで最初のオーナーを作れる', async () => {
  const c = new Client(ctx.base);
  assert.equal((await c.get('/api/staff/setup')).body.needed, true);
  const body = { loginId: 'owner1', name: 'とも', password: 'ownerpass123' };
  const p = await signup(ctx.base); // ふつうの生徒では作れない
  assert.equal((await c.post('/api/staff/setup', { ...body, appLoginId: p.user.loginId, appPassword: p.user.password })).status, 403);
  assert.equal((await c.post('/api/staff/setup', { ...body, appLoginId: legacy.user.loginId, appPassword: 'wrong-pass1' })).status, 403);
  const r = await c.post('/api/staff/setup', { ...body, appLoginId: legacy.user.loginId, appPassword: legacy.user.password });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.body.staff.role, 'owner');
  assert.equal((await c.get('/api/staff/me')).body.name, 'とも');
  assert.equal((await new Client(ctx.base).post('/api/staff/setup', { ...body, loginId: 'owner2', appLoginId: legacy.user.loginId, appPassword: legacy.user.password })).status, 409);
  assert.equal((await new Client(ctx.base).get('/api/staff/setup')).body.needed, false);
});

test('ADM-02 アプリのログインと管理画面のログインは別（おたがいに使えない）', async () => {
  const s = await staffLogin(ctx);
  assert.equal((await s.get('/api/me')).status, 401, 'スタッフのクッキーではアプリに入れない');
  assert.equal((await legacy.get('/api/admin/dashboard')).status, 401, '前の管理者のアプリのアカウントでは管理画面に入れない');
  assert.equal((await legacy.get('/api/me')).body.isAdmin, undefined);
  assert.match(s.cookie, /^sn_staff=/);
});

test('ADM-03 パスワードを5回まちがえるとロックされ、失敗も記録に残る', async () => {
  const s = await staffLogin(ctx, 'support');
  const c = new Client(ctx.base);
  for (let i = 0; i < 5; i++) assert.equal((await c.post('/api/staff/login', { loginId: s.staff.loginId, password: 'nope-nope-1' })).status, 401);
  assert.equal((await c.post('/api/staff/login', { loginId: s.staff.loginId, password: s.staff.password })).status, 423);
  const [[n]] = await ctx.db.query("SELECT COUNT(*) AS n FROM staff_audit_table WHERE action = 'login_failed' AND staff_id = ?", [s.staff.staffId]);
  assert.equal(Number(n.n), 5);
});

test('ADM-04 二段階認証: つけると、ログインに6けたのコードがいる（同じコードは2回使えない）', async () => {
  const s = await staffLogin(ctx, 'moderator');
  const st = await s.post('/api/staff/2fa/start', {});
  assert.match(st.body.qr, /^data:image\/png;base64,/);
  assert.equal((await s.post('/api/staff/2fa/enable', { code: '000000' })).status, 400);
  assert.equal((await s.post('/api/staff/2fa/enable', { code: code(st.body.secret, -1) })).status, 200);
  const c = new Client(ctx.base);
  const first = await c.post('/api/staff/login', { loginId: s.staff.loginId, password: s.staff.password });
  assert.equal(first.body.need2fa, true);
  assert.equal((await c.get('/api/staff/me')).status, 401, 'パスワードだけではまだ入れない');
  assert.equal((await c.post('/api/staff/login', { loginId: s.staff.loginId, password: s.staff.password, code: '123456' })).status, 401);
  const now = code(st.body.secret);
  assert.equal((await c.post('/api/staff/login', { loginId: s.staff.loginId, password: s.staff.password, code: now })).status, 200);
  assert.equal((await new Client(ctx.base).post('/api/staff/login', { loginId: s.staff.loginId, password: s.staff.password, code: now })).status, 401, '同じコードの使いまわし');
});

test('ADM-05 オーナーが足したスタッフは、仮パスワードを変えるまで何もできない', async () => {
  const owner = await staffLogin(ctx);
  const r = await owner.post('/api/admin/staff', { loginId: 'helper1', name: '手伝い', role: 'support' });
  assert.equal(r.status, 200, r.text);
  const c = new Client(ctx.base);
  assert.equal((await c.post('/api/staff/login', { loginId: 'helper1', password: r.body.tempPassword })).status, 200);
  const d = await c.get('/api/admin/contacts');
  assert.equal(d.status, 403);
  assert.equal(d.body.mustChange, true);
  assert.equal((await c.post('/api/staff/password', { current: r.body.tempPassword, next: 'short' })).status, 400);
  assert.equal((await c.post('/api/staff/password', { current: r.body.tempPassword, next: 'helperpass123' })).status, 200);
  assert.equal((await c.get('/api/admin/contacts')).status, 200);
});

test('ADM-06 役割ごとに、できることが分かれている', async () => {
  const sup = await staffLogin(ctx, 'support'), mod = await staffLogin(ctx, 'moderator'), adm = await staffLogin(ctx, 'admin');
  assert.equal((await sup.get('/api/admin/contacts')).status, 200);
  assert.equal((await sup.get('/api/admin/reports')).status, 403);
  assert.equal((await sup.get('/api/admin/summary')).status, 403);
  assert.equal((await mod.get('/api/admin/reports')).status, 200);
  assert.equal((await mod.get('/api/admin/contacts')).status, 403);
  assert.equal((await mod.get('/api/admin/notices')).status, 403);
  assert.equal((await adm.get('/api/admin/notices')).status, 200);
  assert.equal((await adm.get('/api/admin/staff')).status, 403, 'スタッフの管理はオーナーだけ');
  assert.equal((await adm.get('/api/admin/audit')).status, 200);
  assert.deepEqual((await sup.get('/api/staff/me')).body.can, ['dashboard', 'support']);
});

test('ADM-07 オーナーが1人もいなくなる変更・自分を止めることはできない', async () => {
  await ctx.db.query("UPDATE staff_table SET is_active = FALSE WHERE role = 'owner'");
  const o = await staffLogin(ctx);
  assert.equal((await o.post(`/api/admin/staff/${o.staff.staffId}`, { role: 'admin' })).status, 400);
  assert.equal((await o.post(`/api/admin/staff/${o.staff.staffId}`, { active: false })).status, 400);
  const o2 = await staffLogin(ctx);
  assert.equal((await o.post(`/api/admin/staff/${o2.staff.staffId}`, { role: 'admin' })).status, 200);
  const reset = await o.post(`/api/admin/staff/${o2.staff.staffId}`, { resetPassword: true });
  assert.ok(reset.body.tempPassword);
  assert.equal((await o2.get('/api/admin/dashboard')).status, 403, '仮パスワードにしたので、変えるまで使えない');
});

test('ADM-08 利用を止めると、部屋から出され、ログインもできず、理由が出る。止めるのをやめるとまた使える', async () => {
  const mod = await staffLogin(ctx, 'moderator');
  const u = await signup(ctx.base);
  const s = await connect(ctx.base, u); sockets.push(s);
  await join(s, 2, u.user.userId);
  const found = await mod.get('/api/admin/users?q=' + u.user.username);
  assert.equal(found.body.users[0].userId, u.user.userId);
  const all = await mod.get('/api/admin/users'); // なにも入れないと全員（新しい順）
  assert.equal(all.body.users[0].userId, u.user.userId);
  assert.ok(all.body.total >= 1);
  assert.equal((await mod.post(`/api/admin/users/${u.user.userId}/suspend`, { days: 7 })).status, 400, '理由がいる');
  assert.equal((await mod.post(`/api/admin/users/${u.user.userId}/suspend`, { days: 7, reason: '通報が続いたため', note: '3人から悪口' })).status, 200);
  await sleep(200);
  assert.equal(s.connected, false, '部屋から出された');
  const me = await u.get('/api/me');
  assert.equal(me.status, 401);
  const login = await new Client(ctx.base).post('/api/login', { loginId: u.user.loginId, password: u.user.password });
  assert.equal(login.status, 403);
  assert.match(login.body.error, /通報が続いたため/);
  assert.equal((await mod.get('/api/admin/users?filter=suspended')).body.users.length >= 1, true);
  assert.equal((await mod.post(`/api/admin/users/${u.user.userId}/unsuspend`, {})).status, 200);
  assert.equal((await new Client(ctx.base).post('/api/login', { loginId: u.user.loginId, password: u.user.password })).status, 200);
  const [rows] = await ctx.db.query("SELECT action, detail FROM staff_audit_table WHERE target_type = 'user' AND target_id = ? ORDER BY audit_id", [u.user.userId]);
  assert.deepEqual(rows.map((r) => r.action), ['user.suspend', 'user.unsuspend']);
  assert.match(rows[0].detail, /3人から悪口/);
});

test('ADM-09 通報の一覧と、前後のチャット・状態の変更', async () => {
  const mod = await staffLogin(ctx, 'moderator');
  const a = await signup(ctx.base), b = await signup(ctx.base);
  const sa = await connect(ctx.base, a), sb = await connect(ctx.base, b); sockets.push(sa, sb);
  await join(sa, 2, a.user.userId); await join(sb, 2, b.user.userId);
  sa.emit('chat', 'いやなことば');
  await sb.waitFor('chat', (c) => c.body === 'いやなことば');
  sb.emit('report', { to: a.user.userId, reason: 1, detail: 'チャットで悪口' });
  await sb.waitFor('done_msg');
  const list = (await mod.get('/api/admin/reports')).body.reports;
  const rp = list.find((r) => r.target.userId === a.user.userId);
  assert.equal(rp.reason, '悪口・いやがらせ');
  assert.equal(rp.detail, 'チャットで悪口');
  const chat = (await mod.get(`/api/admin/reports/${rp.id}/chat`)).body.messages;
  assert.ok(chat.some((m) => m.body === 'いやなことば' && m.target));
  assert.equal((await mod.post(`/api/admin/reports/${rp.id}`, { status: 3 })).status, 200);
  assert.ok(!(await mod.get('/api/admin/reports')).body.reports.some((r) => r.id === rp.id), '「まだ」から消える');
});

test('ADM-10 公式の部屋は管理画面で作る（アプリからは作れない）。はじめからある部屋は消せない', async () => {
  const mod = await staffLogin(ctx, 'moderator');
  const r = await mod.post('/api/admin/rooms', { name: '冬の公式部屋', category: '受験', theme: 'aizu', floor: 'carpet' });
  assert.equal(r.status, 200, r.text);
  const u = await signup(ctx.base);
  const room = (await u.get('/api/rooms')).body.find((x) => x.room_id === r.body.id);
  assert.equal(room.official, true);
  assert.equal(room.theme, 'aizu');
  const mine = await u.post('/api/rooms', { name: 'ずる', category: '受験', visibility: 'public', official: true });
  assert.equal(mine.body.official, false, 'アプリから official を送っても公式にならない');
  assert.equal((await mod.post('/api/admin/rooms/1/delete', {})).status, 400);
  assert.equal((await mod.post(`/api/admin/rooms/${r.body.id}/delete`, { reason: 'ためし' })).status, 200);
});

test('ADM-11 操作の記録はオーナー・管理者だけが見られ、だれが何をしたか分かる', async () => {
  const o = await staffLogin(ctx, 'owner', { name: '記録見る人' });
  const items = (await o.get('/api/admin/audit')).body.items;
  assert.ok(items.some((x) => x.action === 'room.create'));
  assert.ok(items.some((x) => x.action === 'login' && x.staff.startsWith('記録見る人')));
  assert.equal((await (await staffLogin(ctx, 'moderator')).get('/api/admin/audit')).status, 403);
});

test('ADM-12 何もしないで30分たつとログアウトになる', async () => {
  const s = await staffLogin(ctx, 'support');
  // セッションの「最後に使った時刻」を31分前にする
  const [rows] = await ctx.db.query('SELECT session_id, data FROM sessions');
  for (const r of rows) {
    const d = JSON.parse(r.data);
    if (d.staffId === s.staff.staffId) { d.staffSeenAt = Date.now() - 31 * 60000; await ctx.db.query('UPDATE sessions SET data = ? WHERE session_id = ?', [JSON.stringify(d), r.session_id]); }
  }
  const r = await s.get('/api/staff/me');
  assert.equal(r.status, 401);
  assert.equal(r.body.login, true);
});

test('ADM-13 前の管理画面のURLは、新しい管理画面へうつる', async () => {
  const r = await fetch(ctx.base + '/admin.html', { redirect: 'manual' });
  assert.equal(r.status, 301);
  assert.equal(r.headers.get('location'), '/admin/stats.html');
  const p = await fetch(ctx.base + '/admin/login.html');
  assert.equal(p.headers.get('x-robots-tag'), 'noindex');
});
