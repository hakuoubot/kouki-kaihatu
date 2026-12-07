// 見学用: ログインして「負荷テスト部屋」に入り、動画をとる
const { chromium } = require('playwright');
const [url, code, roomCode, secs, out, user] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, recordVideo: { dir: out, size: { width: 1280, height: 800 } } });
  const p = await ctx.newPage();
  const u = user || 'watcher01';
  let r = await p.request.post(url + '/api/signup', { data: { loginId: u, password: 'Watcher2026x', username: u, nickname: 'けんがく', areaCode: '07202', grade: 2, parentConsent: true, termsAgreed: true, code } });
  if (r.status() === 409) r = await p.request.post(url + '/api/login', { data: { loginId: u, password: 'Watcher2026x' } });
  await p.request.post(url + '/api/avatar', { data: { avatar: { style: 'short' } } }).catch(() => {});
  const room = await (await p.request.post(url + '/api/rooms/code', { data: { code: roomCode } })).json();
  await p.goto(url + '/'); await p.waitForTimeout(3000);
  await p.evaluate((rm) => openRoom(rm.room_id, rm.room_name, rm.theme, rm.floor_style), room);
  const t0 = Date.now();
  while (Date.now() - t0 < Number(secs) * 1000) { await p.waitForTimeout(10000); await p.screenshot({ path: `${out}/shot_${Math.round((Date.now() - t0) / 1000)}.png` }); }
  await ctx.close(); await b.close();
})();
