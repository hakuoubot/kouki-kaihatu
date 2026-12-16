// 自動テストの共通部品
// ・テスト用のDB（ふだんの DB_NAME に _test をつけた名前、TEST_DB_NAME で変えられる）を作りなおしてから、
//   サーバーを同じプロセスの中で起動する（port 0 = 空いている番号）
// ・ユーザーを作る、ログインした状態で API をよぶ、自習室に Socket.IO でつなぐ、をかんたんにする
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

const baseName = process.env.DB_NAME || 'studynest';
process.env.DB_NAME = process.env.TEST_DB_NAME || `${baseName}_test`;
if (!/_test$/.test(process.env.DB_NAME)) throw new Error('テスト用DBの名前は _test で終わるようにしてください（本番のDBを消さないため）');
process.env.NODE_ENV = 'test';
process.env.SIGNUP_CODE = '';
process.env.ADMIN_USERNAMES = 'test_admin';
process.env.ANTHROPIC_API_KEY = '';
process.env.BREVO_API_KEY = '';
process.env.SMTP_HOST = '';

let started = null;

// テスト用DBを作りなおす（schema.sql・seed.sql・goals.sql）
async function resetDb() {
  const cfg = require('../server/dbconfig')({ multipleStatements: true });
  const { database, ...noDb } = cfg;
  const c0 = await mysql.createConnection(noDb);
  await c0.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4`);
  await c0.end();
  const conn = await mysql.createConnection(cfg);
  for (const f of ['schema.sql', 'seed.sql', 'goals.sql']) {
    await conn.query(fs.readFileSync(path.join(__dirname, '..', 'db', f), 'utf8'));
  }
  await conn.end();
}

// サーバーを起動する（1つのテストファイルで1回だけ）
async function startServer() {
  if (started) return started;
  started = (async () => {
    await resetDb();
    const { start } = require('../server/index');
    const server = await start(0, { schedule: false });
    const base = `http://127.0.0.1:${server.address().port}`;
    return { base, server, db: require('../server/db'), live: require('../server/live') };
  })();
  return started;
}

let seq = 0;
// ログインした状態で API をよぶ人（クッキーを覚えておく）
class Client {
  constructor(base) { this.base = base; this.cookie = ''; }
  async req(method, url, body) {
    const res = await fetch(this.base + url, {
      method,
      headers: { 'content-type': 'application/json', ...(this.cookie ? { cookie: this.cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'manual',
    });
    const set = res.headers.get('set-cookie');
    if (set) this.cookie = set.split(';')[0];
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* HTML など */ }
    return { status: res.status, body: json, text };
  }
  get(url) { return this.req('GET', url); }
  post(url, body = {}) { return this.req('POST', url, body); }
  put(url, body = {}) { return this.req('PUT', url, body); }
  del(url, body) { return this.req('DELETE', url, body); }
}

// 新規登録して、ログインした Client を返す
async function signup(base, opts = {}) {
  seq += 1;
  const n = `${Date.now() % 100000}${seq}`;
  const c = new Client(base);
  const info = {
    loginId: opts.loginId || `login${n}`,
    password: opts.password || 'passw0rd1',
    username: opts.username || `u${n}`.slice(0, 15),
    nickname: opts.nickname || `ひと${seq}`.slice(0, 8),
    areaCode: opts.areaCode || '07202',
    grade: opts.grade || null,
    parentConsent: true, termsAgreed: true,
    ...(opts.email ? { email: opts.email } : {}),
  };
  const r = await c.post('/api/signup', info);
  if (r.status !== 200) throw new Error(`signup ${r.status} ${r.text}`);
  c.user = { ...info, userId: r.body.userId };
  return c;
}

// 自習室に Socket.IO でつなぐ。届いたイベントは s.events に、名前ごとにためる
function connect(base, client) {
  const { io } = require('socket.io-client');
  const s = io(base, { extraHeaders: { cookie: client.cookie }, transports: ['websocket'], forceNew: true, reconnection: false });
  s.events = {};
  s.onAny((name, ...args) => { (s.events[name] ||= []).push(args[0]); });
  // name のイベントが（pred を満たして）届くまで待つ。すでに届いていればそれを返す
  s.waitFor = (name, pred = () => true, ms = 3000) => new Promise((resolve, reject) => {
    const hit = (s.events[name] || []).find(pred);
    if (hit !== undefined) return resolve(hit);
    const t = setTimeout(() => { s.off(name, fn); reject(new Error(`${name} が ${ms}ms 以内に来ませんでした（届いたもの: ${JSON.stringify(s.events).slice(0, 300)}）`)); }, ms);
    function fn(v) { if (pred(v)) { clearTimeout(t); s.off(name, fn); resolve(v); } }
    s.on(name, fn);
  });
  // いままでに届いたイベントを忘れる（このあと届くものだけを待ちたいとき）
  s.clear = (name) => { if (name) delete s.events[name]; else s.events = {}; };
  s.emitAck = (name, ...args) => new Promise((resolve) => s.emit(name, ...args, resolve));
  return new Promise((resolve, reject) => {
    s.on('connect', () => resolve(s));
    s.on('connect_error', reject);
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 部屋に入って、自分が入った state が届くまで待つ
async function join(s, roomId, userId) {
  s.clear('state');
  s.emit('join', roomId);
  return s.waitFor('state', (st) => st.roomId === roomId && st.members.some((m) => m.userId === userId));
}

// 座っている人の「勉強した時間」を、時計を進めたことにして増やす（テストで25分待たないため）
function addStudyTime(live, roomId, userId, minutes) {
  const m = live.rooms.get(roomId).members.get(userId);
  if (m.visibleSince) m.visibleSince -= minutes * 60000;
  else m.visibleMs += minutes * 60000;
}

// 管理画面の運営スタッフを作って、管理画面にログインした Client を返す（アプリのアカウントとは別）
let staffSeq = 0;
async function staffLogin(ctx, role = 'owner', opts = {}) {
  const bcrypt = require('bcrypt');
  staffSeq += 1;
  const loginId = opts.loginId || `staff_${role}_${staffSeq}_${Date.now() % 100000}`;
  const password = opts.password || 'staffpass123';
  await ctx.db.query('INSERT INTO staff_table (login_id, display_name, password_hash, role, must_change_password) VALUES (?, ?, ?, ?, ?)',
    [loginId, opts.name || `スタッフ${staffSeq}`, await bcrypt.hash(password, 4), role, !!opts.mustChange]);
  const c = new Client(ctx.base);
  const r = await c.post('/api/staff/login', { loginId, password });
  if (r.status !== 200) throw new Error(`staff login ${r.status} ${r.text}`);
  c.staff = { loginId, password, role, staffId: r.body.staff.staffId };
  return c;
}

module.exports = { startServer, resetDb, Client, signup, connect, join, sleep, addStudyTime, staffLogin };
