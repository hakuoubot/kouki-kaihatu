// ジェムの購入（Stripe の「テストモード」だけ。本物のお金は動かない）
//
// どのモードで動くかは、環境変数で決まる（mode()）:
//   STRIPE_SECRET_KEY が sk_test_ / rk_test_ … Stripe のテスト用の支払い画面（Checkout）へ行く。テスト用カード 4242… で払える
//   STRIPE_SECRET_KEY が sk_live_ など       … 本物のお金が動くので、使わない（購入は止める）
//   キーなし ＋ GEM_DEMO=1 か、本番でない     … アプリの中の「テスト用の支払い」（Stripe にもつながない）
//   キーなし の本番                          … 購入は「じゅんび中」
//
// 1か月に買える金額は GEM_MONTHLY_LIMIT_YEN 円まで（初期値 500円。ユーザーは高校生が中心なので、ゲームの18歳未満の上限に合わせた）
const crypto = require('crypto');
const db = require('./db');

const PACKS = [
  { id: 'g100', gems: 100, yen: 100 },
  { id: 'g250', gems: 250, yen: 240 },
  { id: 'g500', gems: 500, yen: 480 },
];
const PENDING_MIN = 30; // 支払い画面に行ったまま30分たったら、上限の計算から外す
const monthlyLimit = () => Number(process.env.GEM_MONTHLY_LIMIT_YEN) || 500;
const err = (status, message) => Object.assign(new Error(message), { status });

// いまのモード: 'stripe_test' | 'demo' | 'off' | 'live_refused'
function mode() {
  const key = process.env.STRIPE_SECRET_KEY || '';
  if (key) return /^(sk|rk)_test_/.test(key) ? 'stripe_test' : 'live_refused';
  if (process.env.GEM_DEMO === '1' || process.env.NODE_ENV !== 'production') return 'demo';
  return 'off';
}
if (mode() === 'live_refused') console.warn('[gems] STRIPE_SECRET_KEY がテスト用（sk_test_）ではないので、ジェムの購入を止めています');

// 今月使った金額（支払い済み ＋ 30分以内に始めた手続き中）
async function spentThisMonth(userId, conn = db) {
  const [[r]] = await conn.query(
    `SELECT COALESCE(SUM(price_yen), 0) AS yen FROM purchase_table
      WHERE user_id = ? AND purchased_at >= DATE_FORMAT(NOW(), '%Y-%m-01')
        AND (status = 1 OR (status = 0 AND purchased_at > NOW() - INTERVAL ? MINUTE))`, [userId, PENDING_MIN]);
  return Number(r.yen);
}

async function info(userId) {
  const m = mode();
  const spent = await spentThisMonth(userId);
  const limit = monthlyLimit();
  return {
    mode: m === 'live_refused' ? 'off' : m,
    test: m === 'stripe_test' || m === 'demo',
    packs: PACKS.map((p) => ({ ...p, ok: p.yen <= limit - spent })),
    limit, spent, left: Math.max(0, limit - spent),
  };
}

// Stripe の API をよぶ（SDK は使わず、フォームの形で送る）
async function stripe(method, path, form) {
  const base = process.env.STRIPE_API_BASE || 'https://api.stripe.com'; // テストではにせの Stripe を使う
  const res = await fetch(base + '/v1' + path, {
    method,
    headers: { authorization: 'Bearer ' + process.env.STRIPE_SECRET_KEY, 'content-type': 'application/x-www-form-urlencoded' },
    body: form ? new URLSearchParams(form).toString() : undefined,
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) { console.error('[gems] stripe', res.status, j.error && j.error.message); throw err(502, '支払いの準備ができませんでした。時間をおいてもう一度') ; }
  return j;
}

// 買いはじめる → { url }（Stripe の支払い画面）か { demo: true, purchaseId }
async function checkout(userId, packId, appUrl) {
  const m = mode();
  if (m !== 'stripe_test' && m !== 'demo') throw err(403, 'ジェムの購入はじゅんび中です');
  const pack = PACKS.find((p) => p.id === packId);
  if (!pack) throw err(400, 'えらんだものがちがいます');
  const conn = await db.getConnection();
  let purchaseId;
  try {
    await conn.beginTransaction();
    // 同じ人が同時に2つ始めて上限をこえないように、ウォレットの行でじゅんばんにする
    await conn.query('INSERT IGNORE INTO wallet_table (user_id, ticket_count, gem_count) VALUES (?, 0, 0)', [userId]);
    await conn.query('SELECT user_id FROM wallet_table WHERE user_id = ? FOR UPDATE', [userId]);
    const spent = await spentThisMonth(userId, conn);
    if (spent + pack.yen > monthlyLimit()) throw err(400, `1か月に買えるのは${monthlyLimit()}円までです（今月はあと${Math.max(0, monthlyLimit() - spent)}円）`);
    const tmp = 'pending_' + crypto.randomBytes(12).toString('hex');
    const [r] = await conn.query(
      `INSERT INTO purchase_table (user_id, gem_amount, price_yen, store, transaction_id, status, purchased_at)
       VALUES (?, ?, ?, ?, ?, 0, NOW())`, [userId, pack.gems, pack.yen, m === 'demo' ? 'demo' : 'web', tmp]);
    purchaseId = r.insertId;
    await conn.commit();
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }

  if (m === 'demo') {
    await db.query('UPDATE purchase_table SET transaction_id = ? WHERE purchase_id = ?', ['demo_' + purchaseId, purchaseId]);
    return { demo: true, purchaseId };
  }
  try {
    const s = await stripe('POST', '/checkout/sessions', {
      mode: 'payment',
      'line_items[0][quantity]': '1',
      'line_items[0][price_data][currency]': 'jpy',
      'line_items[0][price_data][unit_amount]': String(pack.yen),
      'line_items[0][price_data][product_data][name]': `StudyNest ジェム ${pack.gems}`,
      client_reference_id: String(purchaseId),
      'metadata[purchase_id]': String(purchaseId),
      success_url: `${appUrl}/?gems=done&sid={CHECKOUT_SESSION_ID}`,
      cancel_url: `${appUrl}/?gems=cancel`,
    });
    if (s.livemode) throw err(403, 'ジェムの購入はじゅんび中です'); // 念のため（テスト用でない支払い画面は使わない）
    await db.query('UPDATE purchase_table SET transaction_id = ? WHERE purchase_id = ?', [s.id, purchaseId]);
    return { url: s.url };
  } catch (e) {
    await db.query('UPDATE purchase_table SET status = 3 WHERE purchase_id = ?', [purchaseId]);
    throw e;
  }
}

// 支払いがすんだ → ジェムをふやす（何回よばれても1回だけ）。ふやしたら true
async function grant(where, value) {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const [[p]] = await conn.query(`SELECT * FROM purchase_table WHERE ${where} = ? FOR UPDATE`, [value]);
    if (!p || p.status !== 0) { await conn.rollback(); return p ? { purchase: p, granted: false } : null; }
    await conn.query('UPDATE purchase_table SET status = 1, purchased_at = NOW() WHERE purchase_id = ?', [p.purchase_id]);
    await conn.query('UPDATE wallet_table SET gem_count = gem_count + ? WHERE user_id = ?', [p.gem_amount, p.user_id]);
    await conn.commit();
    return { purchase: p, granted: true };
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
}

// アプリの中のテスト用の支払い（demo のときだけ）
async function demoPay(userId, purchaseId, cancel) {
  if (mode() !== 'demo') throw err(403, 'いまは使えません');
  const [[p]] = await db.query('SELECT * FROM purchase_table WHERE purchase_id = ? AND user_id = ? AND store = ?', [purchaseId, userId, 'demo']);
  if (!p) throw err(404, '見つかりません');
  if (cancel) { await db.query('UPDATE purchase_table SET status = 3 WHERE purchase_id = ? AND status = 0', [purchaseId]); return { gems: 0 }; }
  const g = await grant('purchase_id', purchaseId);
  return { gems: g && g.granted ? p.gem_amount : 0 };
}

// 支払い画面からもどってきたとき: Stripe に聞いて、払えていたらふやす（Webhook がまだ来ていなくても）
async function confirm(userId, sid) {
  if (mode() !== 'stripe_test') throw err(403, 'いまは使えません');
  if (!/^cs_test_[A-Za-z0-9_]+$/.test(sid || '')) throw err(400, 'ちがいます');
  const [[p]] = await db.query('SELECT * FROM purchase_table WHERE transaction_id = ? AND user_id = ?', [sid, userId]);
  if (!p) throw err(404, '見つかりません');
  if (p.status === 1) return { gems: p.gem_amount, already: true };
  const s = await stripe('GET', '/checkout/sessions/' + encodeURIComponent(sid));
  if (s.payment_status !== 'paid' || s.livemode) return { gems: 0, pending: true };
  const g = await grant('transaction_id', sid);
  return { gems: p.gem_amount, already: !(g && g.granted) };
}

// Stripe からの知らせ（Webhook）。署名をたしかめる（Stripe-Signature: t=…,v1=…）
function verifySignature(raw, header, secret, toleranceSec = 300) {
  if (!secret || !header) return false;
  const parts = Object.fromEntries(header.split(',').map((x) => x.split('=')).filter((x) => x.length === 2).map(([k, v]) => [k, v]));
  const all = header.split(',').filter((x) => x.startsWith('v1=')).map((x) => x.slice(3));
  const t = Number(parts.t);
  if (!t || Math.abs(Date.now() / 1000 - t) > toleranceSec) return false;
  const want = crypto.createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex');
  return all.some((v) => v.length === want.length && crypto.timingSafeEqual(Buffer.from(v), Buffer.from(want)));
}

async function webhook(raw, header) {
  if (mode() !== 'stripe_test') throw err(404, 'not found');
  if (!verifySignature(raw, header, process.env.STRIPE_WEBHOOK_SECRET)) throw err(400, 'bad signature');
  const ev = JSON.parse(raw);
  if (ev.livemode) return { ignored: true };
  const s = ev.data && ev.data.object;
  if ((ev.type === 'checkout.session.completed' || ev.type === 'checkout.session.async_payment_succeeded') && s && s.payment_status === 'paid') {
    await grant('transaction_id', s.id);
  } else if (ev.type === 'checkout.session.expired' && s) {
    await db.query('UPDATE purchase_table SET status = 3 WHERE transaction_id = ? AND status = 0', [s.id]);
  }
  return { ok: true };
}

module.exports = { PACKS, mode, info, checkout, demoPay, confirm, webhook, verifySignature, spentThisMonth };
