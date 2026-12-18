// 画面のテスト（ブラウザを動かす）。Playwright が入っていないときは飛ばす。
//   入れかた: npm i --no-save playwright && npx playwright install chromium
//   動かしかた: npm run test:e2e
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, signup } = require('../helpers');

let chromium = null;
try { ({ chromium } = require('playwright')); } catch { /* 入っていない */ }
const skip = chromium ? false : 'Playwright が入っていないので飛ばします';

let ctx, browser;
before(async () => {
  if (skip) return;
  ctx = await startServer();
  browser = await chromium.launch();
});
after(async () => { if (browser) await browser.close(); });

async function page(viewport = { width: 390, height: 844 }) {
  const context = await browser.newContext({ viewport });
  const p = await context.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  return p;
}
// API で作った人として、ブラウザでもログインした状態にする
async function loginAs(p, c) {
  await p.goto(ctx.base);
  const r = await p.evaluate(async ({ loginId, password }) => (await fetch('/api/login', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ loginId, password }) })).status,
  { loginId: c.user.loginId, password: c.user.password });
  assert.equal(r, 200);
}
const visible = (p, id) => p.locator(`#${id}`).isVisible();

test('ACC-01 画面で新規登録すると、はじめてのキャラ作成 → 部屋一覧へ進む', { skip }, async () => {
  const p = await page();
  await p.goto(ctx.base);
  await p.click('#to-signup');
  await p.fill('#su-id', 'e2e_login');
  await p.fill('#su-pw', 'passw0rd1');
  await p.click('#su-next');
  await p.fill('#su-user', 'e2e_user');
  await p.fill('#su-nick', 'てすと');
  await p.selectOption('#su-area', '07423');
  await p.check('#su-parent');
  await p.check('#su-terms');
  await p.click('#su-btn');
  await p.waitForSelector('#scr-chara:not([hidden])');
  await p.click('#ch-save');
  await p.waitForSelector('#scr-lobby:not([hidden])');
  assert.deepEqual(p.errors, []);
});

test('ACC-08 ログインしないで開くと、ログイン画面になる', { skip }, async () => {
  const p = await page();
  await p.goto(ctx.base + '/#room');
  await p.waitForSelector('#scr-login:not([hidden])');
  assert.equal(await visible(p, 'scr-room'), false);
});

test('ACC-09 ログアウトしてから「戻る」を押しても、中には入れない', { skip }, async () => {
  const c = await signup(ctx.base);
  await ctx.db.query("INSERT INTO avatar_table (user_id, hair_style, hair_color, eye_type, mouth_type, skin_color) VALUES (?, 1, 1, 1, 1, 1)", [c.user.userId]).catch(() => {});
  const p = await page();
  await loginAs(p, c);
  await p.reload();
  await p.waitForSelector('#scr-lobby:not([hidden]), #scr-chara:not([hidden])');
  // 設定の「ログアウト」と同じ（API をよんでから読みこみなおす）
  await p.evaluate(() => fetch('/api/logout', { method: 'POST' }).then(() => location.reload()));
  await p.waitForSelector('#scr-login:not([hidden])');
  await p.goBack().catch(() => {});
  await p.goForward().catch(() => {});
  await p.waitForTimeout(500);
  assert.equal(await p.locator('#scr-lobby:not([hidden])').count(), 0);
  assert.equal((await p.evaluate(() => fetch('/api/me').then((r) => r.status))), 401);
});

test('CHAT-01/09 部屋のチャットに <script> を送っても、文字として出るだけ', { skip }, async () => {
  const c = await signup(ctx.base);
  const p = await page();
  await loginAs(p, c);
  await p.reload();
  await p.waitForSelector('#scr-lobby:not([hidden]), #scr-chara:not([hidden])');
  if (await visible(p, 'scr-chara')) { await p.click('#ch-save'); await p.waitForSelector('#scr-lobby:not([hidden])'); }
  await p.evaluate(() => { window.__xss = 0; openRoom(1, '会津地域の部屋', 'aizu', null); });
  await p.waitForSelector('#scr-room:not([hidden])');
  await p.waitForTimeout(500);
  if (!(await p.locator('#chat-in').isVisible())) await p.click('#chat-open');
  await p.fill('#chat-in', '<img src=x onerror="window.__xss=1">');
  await p.press('#chat-in', 'Enter');
  await p.waitForFunction(() => document.querySelector('#chat-log').textContent.includes('<img'));
  assert.equal(await p.evaluate(() => window.__xss), 0);
  assert.equal(await p.locator('#chat-log img').count(), 0);
  assert.deepEqual(p.errors, []);
});

test('MAP-02 陣取りマップは、勉強時間が多い町ほど色が濃い', { skip }, async () => {
  const add = async (area, minutes) => {
    for (let i = 0; i < 5; i++) {
      const u = await signup(ctx.base, { areaCode: area });
      await ctx.db.query(`INSERT INTO study_session_table (user_id, room_id, seat_no, started_at, ended_at, study_minutes, tickets_earned, is_shared)
        VALUES (?, 1, 0, NOW() - INTERVAL 1 MINUTE, NOW(), ?, 0, 0)`, [u.user.userId, minutes]);
    }
  };
  await add('07445', 600); // 金山町: 多い
  await add('07446', 60);  // 昭和村: 少ない
  const c = await signup(ctx.base);
  const p = await page();
  await loginAs(p, c);
  await p.reload();
  await p.waitForSelector('#scr-lobby:not([hidden]), #scr-chara:not([hidden])');
  if (await visible(p, 'scr-chara')) { await p.click('#ch-save'); await p.waitForSelector('#scr-lobby:not([hidden])'); }
  // マップの町の四角（rect）の色を、町の名前の文字から探す
  await p.waitForFunction(() => [...document.querySelectorAll('svg text')].some((t) => t.textContent === '金山町'));
  const lum = await p.evaluate(() => {
    const fill = (name) => [...document.querySelectorAll('svg text')].find((t) => t.textContent === name).previousElementSibling.getAttribute('fill');
    return { many: fill('金山町'), few: fill('昭和村') };
  });
  const L = (c) => {
    const v = c.startsWith('#') ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) : c.match(/\d+/g).map(Number);
    return v[0] * 0.3 + v[1] * 0.59 + v[2] * 0.11;
  };
  assert.ok(L(lum.many) < L(lum.few), `${lum.many} は ${lum.few} より濃い`);
});

test('ADM-15 管理画面: スタッフでログインして、市や町に渡すレポート（PDF用）が出る。左のメニューは役割で変わる', { skip }, async () => {
  const { staffLogin } = require('../helpers');
  const owner = await staffLogin(ctx, 'owner', { loginId: 'e2e_owner', password: 'ownerpass123' });
  await staffLogin(ctx, 'support', { loginId: 'e2e_support', password: 'supportpass1' });
  const p = await page({ width: 1280, height: 900 });
  await p.goto(ctx.base + '/admin/report.html');
  await p.waitForURL(/login\.html/); // ログインしていないとログイン画面へ
  await p.fill('#lg-id', 'e2e_owner'); await p.fill('#lg-pw', 'ownerpass123'); await p.click('#lg button[type=submit]');
  await p.waitForURL(/report\.html/);
  await p.waitForSelector('#report h1');
  assert.match(await p.textContent('#report'), /5人未満/);
  assert.ok(await p.locator('.con-nav a[href="/admin/staff.html"]').count());
  const pdf = await p.pdf({ format: 'A4' });
  assert.ok(pdf.length > 10000);
  assert.deepEqual(p.errors, []);
  const q = await page({ width: 1280, height: 900 });
  await q.goto(ctx.base + '/admin/login.html');
  await q.fill('#lg-id', 'e2e_support'); await q.fill('#lg-pw', 'supportpass1'); await q.click('#lg button[type=submit]');
  await q.waitForSelector('.con-nav a');
  assert.equal(await q.locator('.con-nav a[href="/admin/staff.html"]').count(), 0);
  assert.equal(await q.locator('.con-nav a[href="/admin/report.html"]').count(), 0);
  assert.equal(await q.locator('.con-nav a[href="/admin/contacts.html"]').count(), 1);
  void owner;
});

test('GEM-09 ガチャの画面の ＋ からジェムを買う（テスト用の支払い）', { skip }, async () => {
  const c = await signup(ctx.base);
  const p = await page();
  await loginAs(p, c);
  await p.reload();
  await p.waitForSelector('#scr-lobby:not([hidden]), #scr-chara:not([hidden])');
  if (await visible(p, 'scr-chara')) { await p.click('#ch-save'); await p.waitForSelector('#scr-lobby:not([hidden])'); }
  await p.click('#pc-nav [data-go=gacha]'); // スマホは画面の下のタブから
  await p.waitForSelector('#scr-gacha:not([hidden])');
  const before = Number(await p.textContent('#ga-gem'));
  await p.click('#gm-buy');
  await p.waitForSelector('#gm-dlg:not([hidden]) .gm-pack');
  assert.match(await p.textContent('#gm-test'), /本物のお金は動きません/);
  await p.click('[data-pack=g250]');
  await p.waitForSelector('#gm-pay:not([hidden])');
  if (process.env.SHOT_DIR) await p.screenshot({ path: process.env.SHOT_DIR + '/ジェムを買う.png' });
  await p.click('#gm-pay-ok');
  await p.waitForSelector('#gm-dlg', { state: 'hidden' });
  await p.waitForFunction((n) => Number(document.getElementById('ga-gem').textContent) === n, before + 250);
});

test('NAV-01 スマホは画面の下のタブで画面を切りかえる。自分の顔からプロフィール。自習室の中ではタブを出さない', { skip }, async () => {
  const c = await signup(ctx.base);
  const p = await page();
  await loginAs(p, c);
  await p.reload();
  await p.waitForSelector('#scr-lobby:not([hidden]), #scr-chara:not([hidden])');
  if (await visible(p, 'scr-chara')) { await p.click('#ch-save'); await p.waitForSelector('#scr-lobby:not([hidden])'); }
  assert.equal(await visible(p, 'pc-nav'), true);
  assert.equal(await p.locator('#scr-lobby .me-nav').isVisible(), false); // ホームのボタンは出さない
  assert.equal(await p.locator('#pc-nav [data-go=profile]').isVisible(), false); // タブは5つ
  const current = () => p.getAttribute('#pc-nav [aria-current=page]', 'data-go');
  for (const [go, scr] of [['log', 'scr-log'], ['friends', 'scr-friends'], ['gacha', 'scr-gacha'], ['closet', 'scr-closet'], ['lobby', 'scr-lobby']]) {
    await p.click(`#pc-nav [data-go=${go}]`);
    await p.waitForSelector(`#${scr}:not([hidden])`);
    assert.equal(await current(), go);
  }
  await p.click('#scr-lobby .me-btn');
  await p.waitForSelector('#scr-profile:not([hidden])');
  assert.equal(await current(), 'lobby');
  await p.evaluate(() => openRoom(1, '会津地域の部屋', 'aizu', null));
  await p.waitForSelector('#scr-room:not([hidden])');
  assert.equal(await visible(p, 'pc-nav'), false);
  // パソコンは今までどおり左のメニュー（プロフィールもある）
  const w = await page({ width: 1280, height: 800 });
  await loginAs(w, c);
  await w.reload();
  await w.waitForSelector('#scr-lobby:not([hidden])');
  assert.equal(await w.locator('#pc-nav [data-go=profile]').isVisible(), true);
  assert.deepEqual([...p.errors, ...w.errors], []);
});
