// 運営スタッフ（管理画面だけのアカウント）
// アプリのアカウント（生徒）とは別の表 staff_table で管理し、ログインの記録も別（クッキー sn_staff）。
// ほかのサービス（Mastodon・Google Workspace など）と同じように:
//  ・1人1つのアカウント（共有しない）。だれが何をしたかは staff_audit_table に残す
//  ・役割ごとにできることを分ける（必要なことだけできるようにする）
//  ・二段階認証（認証アプリの6けたのコード）を使える
//  ・何もしないで30分たつか、ログインから12時間でログアウト
const crypto = require('crypto');
const db = require('./db');

// 役割と、できること
const ROLES = {
  owner: { name: 'オーナー', can: ['dashboard', 'stats', 'notices', 'moderation', 'rooms', 'support', 'staff', 'audit'] },
  admin: { name: '管理者', can: ['dashboard', 'stats', 'notices', 'moderation', 'rooms', 'support', 'audit'] },
  moderator: { name: '見まもり', can: ['dashboard', 'moderation', 'rooms'] },
  support: { name: 'サポート', can: ['dashboard', 'support'] },
};
const IDLE_MS = 30 * 60 * 1000;
const MAX_MS = 12 * 60 * 60 * 1000;
const LOCK_TRIES = 5, LOCK_MIN = 15;

const can = (role, perm) => !!ROLES[role]?.can.includes(perm);

// 操作の記録
async function audit(req, action, { type = null, id = null, detail = null, staffId } = {}) {
  const sid = staffId !== undefined ? staffId : req.staff?.staff_id ?? null;
  const ip = (req.ip || '').slice(0, 45) || null;
  await db.query('INSERT INTO staff_audit_table (staff_id, action, target_type, target_id, detail, ip) VALUES (?, ?, ?, ?, ?, ?)',
    [sid, action, type, id, detail ? String(detail).slice(0, 500) : null, ip]);
}

// ログインしているスタッフを req.staff に入れる。perm があれば、その役割でできるかも確かめる
function need(perm) {
  return async (req, res, next) => {
    try {
      const s = req.session;
      const now = Date.now();
      if (!s?.staffId) return res.status(401).json({ error: '管理画面にログインしてください', login: true });
      if (now - (s.staffLoginAt || 0) > MAX_MS || now - (s.staffSeenAt || 0) > IDLE_MS) {
        return s.destroy(() => res.status(401).json({ error: '時間がたったので、もう一度ログインしてください', login: true }));
      }
      const [[st]] = await db.query('SELECT staff_id, login_id, display_name, role, totp_enabled, must_change_password, is_active FROM staff_table WHERE staff_id = ?', [s.staffId]);
      if (!st || !st.is_active) return s.destroy(() => res.status(401).json({ error: 'このアカウントは使えません', login: true }));
      s.staffSeenAt = now;
      req.staff = st;
      // 最初のパスワードのままなら、パスワードを変えるまで何もできない
      if (st.must_change_password && perm !== 'self') return res.status(403).json({ error: 'はじめにパスワードを変えてください', mustChange: true });
      if (perm && perm !== 'self' && !can(st.role, perm)) return res.status(403).json({ error: 'あなたの役割ではできません' });
      next();
    } catch (e) { next(e); }
  };
}

// ---- 二段階認証（TOTP, RFC 6238）。認証アプリと同じ6けたのコード ----
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function newSecret() {
  const bytes = crypto.randomBytes(20);
  let bits = '', out = '';
  for (const b of bytes) bits += b.toString(2).padStart(8, '0');
  for (let i = 0; i + 5 <= bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5), 2)];
  return out;
}
function b32decode(s) {
  let bits = '';
  for (const c of s.replace(/=+$/, '').toUpperCase()) { const v = B32.indexOf(c); if (v < 0) continue; bits += v.toString(2).padStart(5, '0'); }
  const out = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(out);
}
function totp(secret, counter) {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', b32decode(secret)).update(buf).digest();
  const o = h[h.length - 1] & 0xf;
  const n = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1000000).padStart(6, '0');
}
const usedCodes = new Map(); // staffId -> 最後に使ったカウンタ（同じコードを2回使わせない）
function verifyTotp(secret, code, staffId, now = Date.now()) {
  code = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(code) || !secret) return false;
  const c = Math.floor(now / 30000);
  for (const d of [0, -1, 1]) {
    if (totp(secret, c + d) === code) {
      if (staffId != null && (usedCodes.get(staffId) ?? -1) >= c + d) return false;
      if (staffId != null) usedCodes.set(staffId, c + d);
      return true;
    }
  }
  return false;
}
const otpauthUrl = (secret, loginId) =>
  `otpauth://totp/${encodeURIComponent('StudyNest管理:' + loginId)}?secret=${secret}&issuer=${encodeURIComponent('StudyNest管理')}&digits=6&period=30`;

// 仮パスワード（まぎらわしい文字をのぞく）
function tempPassword() {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from(crypto.randomBytes(12), (b) => chars[b % chars.length]).join('').replace(/(.{4})(?=.)/g, '$1-');
}
// パスワードのきまり（スタッフは長め）
function checkPassword(pw) {
  pw = String(pw || '');
  if (pw.length < 10 || pw.length > 72) return '10〜72文字にしてください';
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return '英字と数字をどちらも入れてください';
  return null;
}

module.exports = { ROLES, can, need, audit, newSecret, totp, verifyTotp, otpauthUrl, tempPassword, checkPassword, LOCK_TRIES, LOCK_MIN, IDLE_MS, __usedCodes: usedCodes };
