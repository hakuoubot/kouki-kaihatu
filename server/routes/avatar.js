// G15 キャラ作成 の API
const express = require('express');
const avatar = require('../avatar');

const router = express.Router();
const need = (req, res, next) => (req.session.userId ? next() : res.status(401).json({ error: 'ログインしていません' }));

// GET /api/avatar  自分のアバター（まだ作っていなければ null）
router.get('/avatar', need, async (req, res) => {
  res.json({ avatar: await avatar.load(req.session.userId) });
});

// POST /api/avatar  自分のアバターを保存
router.post('/avatar', need, async (req, res) => {
  const av = avatar.validate(req.body && req.body.avatar);
  if (!av) return res.status(400).json({ error: 'えらべない見た目がふくまれています' });
  await avatar.save(req.session.userId, av);
  res.json({ avatar: await avatar.load(req.session.userId) }); // 着ているきせかえもいっしょに返す
});

module.exports = router;
