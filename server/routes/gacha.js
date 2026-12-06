// ガチャ（G08）と きせかえ（G13 ふく）の API
const express = require('express');
const gacha = require('../gacha');
const avatar = require('../avatar');

const router = express.Router();
const need = (req, res, next) => (req.session.userId ? next() : res.status(401).json({ error: 'ログインしていません' }));
const wrap = (fn) => async (req, res) => {
  try { await fn(req, res); } catch (e) { if (!e.status) console.error(e); res.status(e.status || 500).json({ error: e.status ? e.message : 'エラーが起きました' }); }
};

// 連打よけ: 1人 1秒に1回まで
const lastPull = new Map();

// GET /api/gacha  チケット・ジェム、いまのピックアップと次の予告、ラインナップと確率
router.get('/gacha', need, wrap(async (req, res) => res.json(await gacha.overview(req.session.userId))));

// POST /api/gacha/pull {pay: 'ticket' | 'gem'}
router.post('/gacha/pull', need, wrap(async (req, res) => {
  const id = req.session.userId, now = Date.now();
  if (now - (lastPull.get(id) || 0) < 1000) return res.status(429).json({ error: 'ちょっと待ってからもう一度' });
  lastPull.set(id, now);
  res.json(await gacha.pull(id, req.body && req.body.pay));
}));

// GET /api/closet  きせかえ一覧
router.get('/closet', need, wrap(async (req, res) => res.json({ items: await gacha.closet(req.session.userId) })));

// POST /api/closet/equip {skinId, on}  着る・はずす → 新しいアバターを返す
router.post('/closet/equip', need, wrap(async (req, res) => {
  const skinId = Number(req.body && req.body.skinId);
  if (!Number.isInteger(skinId)) return res.status(400).json({ error: 'きせかえがちがいます' });
  await gacha.equip(req.session.userId, skinId, !!req.body.on);
  res.json({ avatar: await avatar.load(req.session.userId) });
}));

module.exports = router;
