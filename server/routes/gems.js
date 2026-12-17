// ジェムの購入 API（server/gems.js）。Stripe のテストモードか、アプリの中のテスト用の支払いだけ
//  GET  /api/gems                 買えるもの・今月の上限と使った金額・モード
//  POST /api/gems/checkout        買いはじめる {pack} → {url}（Stripe）か {demo, purchaseId}
//  POST /api/gems/demo-pay        テスト用の支払い {purchaseId, cancel}
//  POST /api/gems/confirm         Stripe の支払い画面からもどってきた {sid}
//  POST /api/gems/webhook         Stripe からの知らせ（server/index.js で、JSON にする前に受ける）
const express = require('express');
const gems = require('../gems');

const router = express.Router();
const need = (req, res, next) => (req.session.userId ? next() : res.status(401).json({ error: 'ログインしていません' }));
const wrap = (fn) => async (req, res) => {
  try { await fn(req, res); } catch (e) { if (!e.status) console.error(e); res.status(e.status || 500).json({ error: e.status ? e.message : 'エラーが起きました' }); }
};
const appUrl = (req) => (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
// 連打よけ: 1人 3秒に1回まで
const last = new Map();

router.get('/gems', need, wrap(async (req, res) => res.json(await gems.info(req.session.userId))));
router.post('/gems/checkout', need, wrap(async (req, res) => {
  const id = req.session.userId, now = Date.now();
  if (now - (last.get(id) || 0) < 3000) return res.status(429).json({ error: 'ちょっと待ってからもう一度' });
  last.set(id, now);
  res.json(await gems.checkout(id, req.body && req.body.pack, appUrl(req)));
}));
router.post('/gems/demo-pay', need, wrap(async (req, res) =>
  res.json(await gems.demoPay(req.session.userId, Number(req.body && req.body.purchaseId), !!(req.body && req.body.cancel)))));
router.post('/gems/confirm', need, wrap(async (req, res) => res.json(await gems.confirm(req.session.userId, req.body && req.body.sid))));

// Webhook は署名をたしかめるのに、送られてきたままの文字がいる
const webhook = [express.raw({ type: '*/*', limit: '100kb' }), wrap(async (req, res) =>
  res.json(await gems.webhook(Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '', req.get('stripe-signature'))))];

module.exports = { router, webhook };
