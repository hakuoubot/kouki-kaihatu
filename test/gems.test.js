// GEM: ジェムの購入（テスト用の支払いだけ。本物のお金は動かない）
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');
const { startServer, signup } = require('./helpers');
const gemsLib = require('../server/gems');

let ctx;
before(async () => { ctx = await startServer(); });
const saved = { ...process.env };
const restore = () => {
  for (const k of ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'STRIPE_API_BASE', 'GEM_DEMO', 'NODE_ENV', 'GEM_MONTHLY_LIMIT_YEN']) {
    if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k];
  }
};
after(restore);
const gems = async (c) => (await c.get('/api/gacha')).body.gems;

test('GEM-01 キーがないときは、アプリの中のテスト用の支払い。1か月500円まで', async () => {
  restore();
  const a = await signup(ctx.base);
  const r = (await a.get('/api/gems')).body;
  assert.equal(r.mode, 'demo');
  assert.equal(r.test, true);
  assert.equal(r.limit, 500);
  assert.deepEqual(r.packs.map((p) => [p.gems, p.yen]), [[100, 100], [250, 240], [500, 480]]);
});

test('GEM-02 テスト用の支払いでジェムがふえる。2回押しても1回分だけ', async () => {
  restore();
  const a = await signup(ctx.base);
  const before = await gems(a);
  const c = await a.post('/api/gems/checkout', { pack: 'g100' });
  assert.equal(c.status, 200);
  assert.equal(c.body.demo, true);
  const p1 = await a.post('/api/gems/demo-pay', { purchaseId: c.body.purchaseId });
  assert.equal(p1.body.gems, 100);
  const p2 = await a.post('/api/gems/demo-pay', { purchaseId: c.body.purchaseId });
  assert.equal(p2.body.gems, 0);
  assert.equal(await gems(a), before + 100);
  const [[row]] = await ctx.db.query('SELECT store, status, price_yen FROM purchase_table WHERE purchase_id = ?', [c.body.purchaseId]);
  assert.deepEqual({ ...row }, { store: 'demo', status: 1, price_yen: 100 });
});

test('GEM-03 1か月の上限をこえては買えない。やめた分は上限に入らない', async () => {
  restore();
  const a = await signup(ctx.base);
  const c1 = await a.post('/api/gems/checkout', { pack: 'g500' }); // 480円
  await a.post('/api/gems/demo-pay', { purchaseId: c1.body.purchaseId, cancel: true });
  await new Promise((r) => setTimeout(r, 3100)); // 連打よけ
  const c2 = await a.post('/api/gems/checkout', { pack: 'g500' });
  assert.equal(c2.status, 200, 'やめた分は数えない');
  await a.post('/api/gems/demo-pay', { purchaseId: c2.body.purchaseId });
  await new Promise((r) => setTimeout(r, 3100));
  const c3 = await a.post('/api/gems/checkout', { pack: 'g100' });
  assert.equal(c3.status, 400);
  assert.match(c3.body.error, /500円まで/);
  const info = (await a.get('/api/gems')).body;
  assert.equal(info.left, 20);
  assert.ok(info.packs.every((p) => !p.ok));
});

test('GEM-04 ほかの人の購入は支払えない・ログインしていないと使えない', async () => {
  restore();
  const a = await signup(ctx.base), b = await signup(ctx.base);
  const c = await a.post('/api/gems/checkout', { pack: 'g100' });
  assert.equal((await b.post('/api/gems/demo-pay', { purchaseId: c.body.purchaseId })).status, 404);
  const anon = new (require('./helpers').Client)(ctx.base);
  assert.equal((await anon.get('/api/gems')).status, 401);
  await new Promise((r) => setTimeout(r, 3100));
  assert.equal((await a.post('/api/gems/checkout', { pack: 'g9999' })).status, 400);
});

test('GEM-05 本物のキー（sk_live_）では買えない。本番でキーがないときは「じゅんび中」', async () => {
  process.env.STRIPE_SECRET_KEY = 'sk_live_xxx';
  assert.equal(gemsLib.mode(), 'live_refused');
  const a = await signup(ctx.base);
  assert.equal((await a.get('/api/gems')).body.mode, 'off');
  const r = await a.post('/api/gems/checkout', { pack: 'g100' });
  assert.equal(r.status, 403);
  delete process.env.STRIPE_SECRET_KEY; process.env.NODE_ENV = 'production';
  assert.equal(gemsLib.mode(), 'off');
  process.env.GEM_DEMO = '1';
  assert.equal(gemsLib.mode(), 'demo');
  restore();
});

test('GEM-06 Stripe テストモード: 支払い画面へ行き、署名つきの知らせでジェムがふえる', async () => {
  // にせの Stripe（api.stripe.com のかわり）
  const sessions = new Map();
  const fake = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => (body += d));
    req.on('end', () => {
      assert.equal(req.headers.authorization, 'Bearer sk_test_abc');
      if (req.method === 'POST' && req.url === '/v1/checkout/sessions') {
        const f = new URLSearchParams(body);
        const id = 'cs_test_' + crypto.randomBytes(6).toString('hex');
        const s = { id, url: 'https://checkout.stripe.test/' + id, livemode: false, payment_status: 'unpaid',
          amount: f.get('line_items[0][price_data][unit_amount]'), currency: f.get('line_items[0][price_data][currency]'), success: f.get('success_url') };
        sessions.set(id, s);
        return res.end(JSON.stringify(s));
      }
      const m = req.url.match(/^\/v1\/checkout\/sessions\/(.+)$/);
      if (m && sessions.has(m[1])) return res.end(JSON.stringify(sessions.get(m[1])));
      res.statusCode = 404; res.end('{}');
    });
  });
  await new Promise((r) => fake.listen(0, r));
  try {
    process.env.STRIPE_SECRET_KEY = 'sk_test_abc';
    process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test';
    process.env.STRIPE_API_BASE = `http://127.0.0.1:${fake.address().port}`;
    const a = await signup(ctx.base);
    const before = await gems(a);
    const c = await a.post('/api/gems/checkout', { pack: 'g250' });
    assert.equal(c.status, 200);
    assert.match(c.body.url, /^https:\/\/checkout\.stripe\.test\/cs_test_/);
    const sid = c.body.url.split('/').pop();
    const s = sessions.get(sid);
    assert.equal(s.amount, '240'); assert.equal(s.currency, 'jpy');
    assert.match(s.success, /\?gems=done&sid=\{CHECKOUT_SESSION_ID\}$/);
    // まだ払っていない → ふえない
    assert.equal((await a.post('/api/gems/confirm', { sid })).body.pending, true);
    // 署名がちがう知らせは受けない
    s.payment_status = 'paid';
    const ev = JSON.stringify({ type: 'checkout.session.completed', livemode: false, data: { object: s } });
    const post = (sig) => fetch(ctx.base + '/api/gems/webhook', { method: 'POST', headers: { 'content-type': 'application/json', 'stripe-signature': sig }, body: ev });
    const t = Math.floor(Date.now() / 1000);
    assert.equal((await post(`t=${t},v1=${'0'.repeat(64)}`)).status, 400);
    assert.equal(await gems(a), before);
    const sig = crypto.createHmac('sha256', 'whsec_test').update(`${t}.${ev}`).digest('hex');
    assert.equal((await post(`t=${t},v1=${sig}`)).status, 200);
    assert.equal((await post(`t=${t},v1=${sig}`)).status, 200); // 2回来ても
    assert.equal(await gems(a), before + 250, '1回分だけふえる');
    const r = await a.post('/api/gems/confirm', { sid });
    assert.equal(r.body.already, true);
    assert.equal(await gems(a), before + 250);
  } finally { fake.close(); restore(); }
});

test('GEM-07 Stripe の知らせが来なくても、もどってきたときに Stripe に聞いてふやす', async () => {
  const fake = http.createServer((req, res) => {
    if (req.method === 'POST') return res.end(JSON.stringify({ id: 'cs_test_back1', url: 'https://x.test/', livemode: false }));
    res.end(JSON.stringify({ id: 'cs_test_back1', payment_status: 'paid', livemode: false }));
  });
  await new Promise((r) => fake.listen(0, r));
  try {
    process.env.STRIPE_SECRET_KEY = 'sk_test_abc';
    process.env.STRIPE_API_BASE = `http://127.0.0.1:${fake.address().port}`;
    const a = await signup(ctx.base), b = await signup(ctx.base);
    const before = await gems(a);
    await a.post('/api/gems/checkout', { pack: 'g100' });
    assert.equal((await b.post('/api/gems/confirm', { sid: 'cs_test_back1' })).status, 404, 'ほかの人は使えない');
    assert.equal((await a.post('/api/gems/confirm', { sid: 'cs_test_back1' })).body.gems, 100);
    assert.equal(await gems(a), before + 100);
  } finally { fake.close(); restore(); }
});

test('GEM-08 管理画面（サポート）で購入を確かめられる。アプリのアカウントでは見られない', async () => {
  restore();
  const { staffLogin } = require('./helpers');
  const a = await signup(ctx.base);
  const c = await a.post('/api/gems/checkout', { pack: 'g100' });
  await a.post('/api/gems/demo-pay', { purchaseId: c.body.purchaseId });
  const s = await staffLogin(ctx, 'support');
  const r = await s.get('/api/admin/purchases?q=@' + a.user.username);
  assert.equal(r.status, 200);
  assert.equal(r.body.items.length, 1);
  assert.equal(r.body.items[0].status, 1);
  assert.equal(r.body.mode, 'demo');
  assert.equal((await a.get('/api/admin/purchases')).status, 401);
  const mod = await staffLogin(ctx, 'moderator');
  assert.equal((await mod.get('/api/admin/purchases')).status, 403);
});
