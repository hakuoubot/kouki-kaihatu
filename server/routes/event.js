// GET /api/event  21時の「みんなで勉強タイム」（つぎの回・いまの回）
const express = require('express');
const db = require('../db');
const events = require('../events');

const router = express.Router();
router.get('/event', async (req, res) => {
  if (!req.session.userId) return res.status(401).json({ error: 'ログインしていません' });
  const [[u]] = await db.query('SELECT notify_event FROM user_table WHERE user_id = ?', [req.session.userId]);
  res.json({ ...(await events.info()), notify: !!(u && u.notify_event) });
});
module.exports = router;
