// 画面設計書の画面写真をとる（赤い番号つき）。テスト用のDB（<DB_NAME>_test）を作りなおして、見本のデータを入れてからとる
//   node tools/screen_doc/shots.js [出力フォルダ]   （初期値 /tmp/screen_doc）
// 出力: G01.png … と manifest.json（tools/screen_doc/build.py が読む）。Playwright が必要
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const H = require('../../test/helpers');
const SCREENS = require('./screens');
const Chara = require('../../public/js/chara.js');

let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require(path.join(require('child_process').execSync('npm root -g').toString().trim(), 'playwright'))); }

const OUT = process.argv[2] || '/tmp/screen_doc';
const ONLY = process.argv[3] ? process.argv[3].split(',') : null;

async function seed(ctx) {
  const q = (sql, args) => ctx.db.query(sql, args);
  // キャラの見た目は毎回同じにする（public/js/chara.js の PRESETS をもとに、髪型だけ変える）
  const [P0, P1, P2] = Chara.PRESETS.map(({ id, name, acc, ...rest }) => rest);
  const user = async (o, look) => {
    const c = await H.signup(ctx.base, o);
    await c.post('/api/avatar', { avatar: look });
    return c;
  };
  const kei = await user({ nickname: 'けい', username: 'kei_aizu', areaCode: '07202', grade: 2 }, { ...P0, style: 'side', hair: '#E8B85A' });
  const haru = await user({ nickname: 'はる', username: 'haru_bange', areaCode: '07421', grade: 3 }, { ...P1, style: 'natural', hair: '#5A3626' });
  const sora = await user({ nickname: 'そら', username: 'sora_kita', areaCode: '07208', grade: 2 }, { ...P1, style: 'wolf' });
  const mio = await user({ nickname: 'みお', username: 'mio_0723', areaCode: '07202', grade: 1 }, P2);
  const taro = await user({ nickname: 'たろう', username: 'taro_x', areaCode: '07202' }, { ...P1, style: 'short' });
  const first = await H.signup(ctx.base, { nickname: 'あおい', username: 'aoi_new' }); // まだキャラがない人
  await q("UPDATE user_table SET bio = '毎晩21時から数学やってます' WHERE user_id = ?", [kei.user.userId]);
  await q('INSERT IGNORE INTO user_goal_table (user_id, goal_id) VALUES (?, 1), (?, 1), (?, 1)', [kei.user.userId, haru.user.userId, sora.user.userId]);
  // 友だち（けい ↔ はる・そら）、みお → けい の申請、けい は たろう をブロック…ではなく「ななし」をブロック
  for (const f of [haru, sora]) {
    await kei.post('/api/friends/request', { username: f.user.username });
    await f.post('/api/friends/accept', { userId: kei.user.userId });
  }
  await mio.post('/api/friends/request', { username: 'kei_aizu' });
  const nanashi = await user({ nickname: 'ななし', username: 'nanashi1', areaCode: '07208' }, P0);
  await q('INSERT INTO block_table (blocker_user_id, blocked_user_id, created_at) VALUES (?, ?, NOW() - INTERVAL 3 DAY)', [kei.user.userId, nanashi.user.userId]);
  // 勉強の記録（この8日）
  const subj = ['数学', '英語', '国語', '数学', '理科', '英語', '数学', '社会'];
  const memo = ['二次関数の問題集 p.30〜35', '英単語 300〜400', '古文の助動詞', '数列', '化学基礎 mol', '長文読解', '三角比', '日本史 年号'];
  const add = (uid, daysAgo, min, i, shared, room = 1) => q(
    `INSERT INTO study_session_table (user_id, room_id, seat_no, started_at, ended_at, study_minutes, subject, memo, is_shared, tickets_earned)
     VALUES (?, ?, 0, NOW() - INTERVAL ? DAY - INTERVAL ? MINUTE, NOW() - INTERVAL ? DAY, ?, ?, ?, ?, ?)`,
    [uid, room, daysAgo, min, daysAgo, min, subj[i % 8], memo[i % 8], shared, Math.floor(min / 30)]);
  for (let d = 0; d < 8; d++) await add(kei.user.userId, d, [45, 80, 30, 120, 60, 0, 95, 50][d] || 20, d, d % 2 === 0);
  for (let d = 0; d < 5; d++) { await add(haru.user.userId, d, 40 + d * 15, d + 1, true); await add(sora.user.userId, d, 30 + d * 20, d + 3, true); }
  // 陣取りマップ（町ごとに5人以上）
  for (const [code, n, min] of [['07202', 6, 70], ['07208', 5, 95], ['07421', 5, 80], ['07203', 5, 55]]) {
    for (let i = 0; i < n; i++) {
      const [r] = await q(`INSERT INTO user_table (login_id, password_hash, username, nickname, grade, area_code, parent_consent, terms_version, terms_agreed_at)
        VALUES (?, 'x', ?, ?, 2, ?, TRUE, 'v1', NOW())`, [`demo_${code}_${i}`, `d${code}${i}`, `デモ${i}`, code]);
      for (let d = 0; d < 4; d++) await add(r.insertId, d, min + i * 15, i, false);
    }
  }
  // ガチャ
  await q('INSERT INTO wallet_table (user_id, ticket_count, gem_count) VALUES (?, 4, 320) ON DUPLICATE KEY UPDATE ticket_count = 4, gem_count = 320', [kei.user.userId]);
  for (const [cat, n] of [['こもの', 4], ['ふく', 3]]) {
    await q('INSERT IGNORE INTO user_skin_table (user_id, skin_id, is_equipped, obtained_at) SELECT ?, skin_id, FALSE, NOW() FROM skin_table WHERE category = ? ORDER BY skin_id LIMIT ?', [kei.user.userId, cat, n]);
  }
  // 部屋
  await kei.post('/api/rooms', { name: '数学やる部屋', description: '21時から1時間', category: '受験', visibility: 'public' });
  await haru.post('/api/rooms', { name: '英単語もくもく', description: '1日100語', category: '受験', visibility: 'public' });
  await sora.post('/api/rooms', { name: '期末テスト前', description: '', category: 'テスト前', visibility: 'public' });
  // みんなでパズル: けい が はる と16ピース（6こはまっている）。そら から けい へのさそい
  const pz = await kei.post('/api/puzzles', { topic: '英単語', size: 16, friendIds: [haru.user.userId] });
  const puzzleId = pz.body.puzzleId;
  await haru.post(`/api/puzzles/${puzzleId}/join`);
  const [pq] = await q('SELECT question_id FROM puzzle_question_table WHERE puzzle_id = ? ORDER BY seq LIMIT 6', [puzzleId]);
  const placed = [[0, kei], [1, kei], [4, kei], [5, kei], [2, haru], [8, haru]];
  for (const [k, [no, who]] of placed.entries()) {
    await q('INSERT INTO puzzle_piece_table (puzzle_id, piece_no, opened_by, question_id, opened_at) VALUES (?, ?, ?, ?, NOW() - INTERVAL ? MINUTE)',
      [puzzleId, no, who.user.userId, pq[k] ? pq[k].question_id : null, 60 - k * 5]);
  }
  await q('UPDATE puzzle_member_table SET opened_count = IF(user_id = ?, 4, 2) WHERE puzzle_id = ?', [kei.user.userId, puzzleId]);
  await sora.post('/api/puzzles', { topic: '日本史', size: 16, friendIds: [kei.user.userId] });
  // 管理画面: スタッフ・お知らせ・お問い合わせ・通報・集計
  const staff = await H.staffLogin(ctx, 'owner', { loginId: 'tomo', password: 'ownerpass123', name: 'とも' });
  const ago = (d) => new Date(Date.now() + 9 * 3600e3 - d * 86400e3).toISOString().slice(0, 16);
  await staff.post('/api/admin/notices', { category: 'イベント', title: '冬休み、21時のみんなで勉強タイム', body: '12月20日から、毎晩21時に地域の部屋に集まろう。友だちもさそってね。', color: 'orange', pinned: true, important: true, linkTo: 'friends', startAt: ago(2) });
  await staff.post('/api/admin/notices', { category: 'アップデート', title: 'クイズ対戦ができました', body: '自習室のメニュー → クイズ対戦 で、同じ部屋の人やCPUと早おしで遊べます。', color: 'green', linkTo: 'log', startAt: ago(1) });
  await staff.post('/api/admin/notices', { category: 'メンテナンス', title: '12月22日 2時〜3時 メンテナンス', body: 'このあいだは使えません。', color: 'blue', startAt: ago(0.5) });
  const ct = await kei.post('/api/contacts', { category: 'ガチャ・きせかえ', body: 'きせかえの帽子が部屋で表示されないことがあります。' });
  const [[c1]] = await q('SELECT contact_id FROM contact_table WHERE user_id = ? ORDER BY contact_id DESC LIMIT 1', [kei.user.userId]);
  if (c1) await staff.post('/api/admin/contacts/' + c1.contact_id, { status: 'done', reply: 'お知らせありがとうございます。12/15 の更新で直しました。' });
  void ct;
  await q('INSERT INTO report_table (reporter_user_id, target_user_id, room_id, reason, detail, also_blocked, status, created_at) VALUES (?, ?, 1, 1, ?, FALSE, 1, NOW())',
    [mio.user.userId, taro.user.userId, 'チャットで何回も悪口を言われた']).catch((e) => console.warn('report', e.message));
  // 通報された写真アイコン（見本の写真は絵で作ったもの）
  await q('INSERT INTO user_icon_table (user_id, image) VALUES (?, ?)', [nanashi.user.userId, fs.readFileSync(path.join(__dirname, 'sample_icon.jpg'))]);
  await q('UPDATE user_table SET icon_type = 2 WHERE user_id = ?', [nanashi.user.userId]);
  for (const [who, d] of [[mio, '知らない人の顔が写っているように見えます'], [haru, '']]) {
    await q('INSERT INTO report_table (reporter_user_id, target_user_id, room_id, reason, detail, also_blocked, status, created_at) VALUES (?, ?, NULL, 6, ?, FALSE, 1, NOW())', [who.user.userId, nanashi.user.userId, d]);
  }
  const day = (d) => new Date(Date.now() + 9 * 3600e3 - d * 86400e3).toISOString().slice(0, 10);
  await staff.post('/api/admin/rebuild', { from: day(8), to: day(0) });
  await kei.post('/api/gems/checkout', { pack: 'g100' }).then((r) => r.body && r.body.purchaseId && kei.post('/api/gems/demo-pay', { purchaseId: r.body.purchaseId }));
  // パスワードを作りなおすリンク
  const resetToken = crypto.randomBytes(24).toString('base64url');
  await q('INSERT INTO password_reset_table (user_id, token_hash, expires_at) VALUES (?, ?, NOW() + INTERVAL 30 MINUTE)',
    [kei.user.userId, crypto.createHash('sha256').update(resetToken).digest('hex')]);
  // 部屋1に はる・そら がいる（はるは座っていて、画面を閉じている）
  const sh = await H.connect(ctx.base, haru), ss = await H.connect(ctx.base, sora);
  await H.join(sh, 1, haru.user.userId); await H.join(ss, 1, sora.user.userId);
  sh.emit('sit', 0); await H.sleep(200); sh.emit('visibility', false);
  return { kei, first, haru, sora, staff, resetToken, puzzleId, sockets: [sh, ss], friend: { id: haru.user.userId, name: 'はる' }, reported: 'taro_x' };
}

// 赤い番号と枠をつける
async function badges(page, parts) {
  return page.evaluate((parts) => {
    const found = [];
    const vw = innerWidth, vh = innerHeight;
    parts.forEach(([sel], i) => {
      if (!sel) { found.push(false); return; }
      const seen = (e) => {
        const q = e.getBoundingClientRect();
        let L = Math.max(q.left, 0), T = Math.max(q.top, 0), R = Math.min(q.right, vw), B = Math.min(q.bottom, vh);
        for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
          const cs = getComputedStyle(a);
          if (cs.position === 'fixed') break;
          if (/(auto|scroll)/.test(cs.overflowY)) { const k = a.getBoundingClientRect(); T = Math.max(T, k.top); B = Math.min(B, k.bottom); L = Math.max(L, k.left); R = Math.min(R, k.right); }
        }
        return R - L > 0 && B - T > 0 ? { left: L, top: T, width: R - L, height: B - T } : null;
      };
      let el = null;
      for (const s of sel.split(/,\s*(?![^()]*\))/)) {
        el = [...document.querySelectorAll(s)].find((e) => seen(e));
        if (el) break;
      }
      if (!el) { found.push(false); return; }
      const r0 = seen(el);
      // 画面いっぱいの部品（部屋の絵など）は、真ん中に番号だけ出す
      const big = r0.width > vw * 0.9 && r0.height > vh * 0.6;
      const r = big ? { left: vw / 2, top: vh * 0.35, width: 0, height: 0 } : r0;
      const box = document.createElement('div');
      Object.assign(box.style, { position: 'fixed', left: r.left - 2 + 'px', top: r.top - 2 + 'px', width: r.width + 4 + 'px', height: r.height + 4 + 'px',
        border: '2px solid rgba(220,0,0,.85)', borderRadius: '6px', zIndex: 99998, pointerEvents: 'none' });
      const b = document.createElement('div');
      b.textContent = i + 1;
      Object.assign(b.style, { position: 'fixed', left: Math.min(vw - 24, Math.max(2, r.left - 9)) + 'px', top: Math.min(vh - 24, Math.max(2, r.top - 9)) + 'px',
        width: '22px', height: '22px', borderRadius: '50%', background: '#DC0000', color: '#fff', font: 'bold 13px/22px sans-serif', textAlign: 'center',
        zIndex: 99999, boxShadow: '0 0 0 2px #fff', pointerEvents: 'none' });
      if (big) document.body.append(b); else document.body.append(box, b);
      found.push(true);
    });
    return found;
  }, parts);
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  process.env.GEM_DEMO = '1';
  const ctx = await H.startServer();
  const data = await seed(ctx);
  const browser = await chromium.launch();
  { // けい・はる・そら のキャラを、画面から1回だけ作る（アバターの形をそろえる）
    const c0 = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p0 = await c0.newPage();
    for (const u of [data.kei, data.haru, data.sora]) {
      await p0.goto(ctx.base);
      await p0.evaluate(async ({ loginId, password }) => fetch('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ loginId, password }) }), { loginId: u.user.loginId, password: u.user.password });
      await p0.goto(ctx.base);
      await p0.waitForSelector('#scr-lobby:not([hidden]), #scr-chara:not([hidden])');
      if (await p0.locator('#scr-chara:not([hidden])').count()) { await p0.click('#ch-presets button:nth-child(' + (1 + [data.kei, data.haru, data.sora].indexOf(u)) + ')').catch(() => {}); await p0.click('#ch-save'); await p0.waitForSelector('#scr-lobby:not([hidden])'); }
      await p0.evaluate(() => fetch('/api/logout', { method: 'POST' }));
    }
    await c0.close();
  }
  const manifest = [];
  for (const s of SCREENS) {
    if (ONLY && !ONLY.includes(s.id)) continue;
    const h = s.h || 844, w = s.w || 390;
    const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: w > 500 ? 1.5 : 2 });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const login = async (c) => {
      await page.goto(ctx.base);
      await page.evaluate(async ({ loginId, password }) => fetch('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ loginId, password }) }),
        { loginId: c.user.loginId, password: c.user.password });
      await page.goto(ctx.base);
    };
    const t = {
      page, base: ctx.base, data,
      keepPop: false,
      async app(state, opts = {}) {
        if (state === 'chara-first') return login(data.first);
        await login(data.kei);
        await page.waitForSelector('#scr-lobby:not([hidden]), #scr-chara:not([hidden])');
        if (await page.locator('#scr-chara:not([hidden])').count()) { await page.click('#ch-save'); await page.waitForSelector('#scr-lobby:not([hidden])'); }
        // お知らせを読みおわる（赤い数字が出る）のを待ってから、重要なお知らせのポップアップをとじる
        await page.waitForFunction(() => !document.getElementById('nt-badge').hidden, null, { timeout: 4000 }).catch(() => {});
        t.keepPop = !!opts.keepPop;
        if (!t.keepPop) await page.evaluate(() => { document.getElementById('nt-pop').hidden = true; });
        await page.waitForTimeout(300);
      },
      async room() {
        await t.app('lobby');
        await page.evaluate(() => openRoom(1, '会津地域の部屋', 'aizu', null));
        await page.waitForSelector('#scr-room:not([hidden])');
        await page.waitForTimeout(1200);
      },
      async admin(p) {
        await page.goto(ctx.base + '/admin/login.html');
        await page.fill('#lg-id', 'tomo'); await page.fill('#lg-pw', 'ownerpass123'); await page.click('#lg button[type=submit]');
        await page.waitForURL(/\/admin\/$/);
        if (p !== '/admin/') await page.goto(ctx.base + p);
      },
    };
    let ok = true;
    try {
      await s.go(t);
      await page.waitForTimeout(1100); // 座ったあとの調査は 0.9秒後に出る
      if (!t.keepPop) await page.evaluate(() => { const p = document.getElementById('nt-pop'); if (p) p.hidden = true; });
      await page.evaluate(() => { const v = document.getElementById('survey'); if (v && !document.getElementById('sv-q').textContent.includes('どうして')) v.hidden = true; const tt = document.getElementById('toast'); if (tt && !tt.textContent.includes('保存しました')) tt.hidden = true; });
      await page.waitForTimeout(300);
    } catch (e) { ok = false; console.warn(s.id, 'go:', e.message.split('\n')[0]); }
    const found = await badges(page, s.parts);
    await page.screenshot({ path: path.join(OUT, s.id + '.png') });
    const missing = s.parts.filter((p, i) => p[0] && !found[i]).map((p) => p[1]);
    if (missing.length) console.warn(s.id, '番号をつけられなかった:', missing.join(' / '));
    if (errors.length) console.warn(s.id, 'ページのエラー:', errors.join(' / '));
    manifest.push({ id: s.id, name: s.name, kind: s.kind, from: s.from, to: s.to, tables: s.tables, w, h, made: s.made || null, ok,
      parts: s.parts.map(([sel, name, desc], i) => ({ no: i + 1, name, desc, shown: !!found[i] })) });
    await context.close();
  }
  fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 1));
  await browser.close();
  data.sockets.forEach((x) => x.close());
  console.log('ok', manifest.length, OUT);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
