// StudyNest 負荷テスト用のボット
//  ボットが「新規登録(またはログイン) → キャラ作成 → 部屋に入る → 歩く・座る・立つ・チャット」をくり返し、
//  人数を 50 → 100 → 200 … と増やしながら、反応の速さ（ミリ秒）とエラーを測る。
//
//  使い方:
//   node tools/loadtest/bots.js --url https://studynest-xxxx.onrender.com --code 合言葉 \
//        --steps 50,100,200 --hold 120 --watch 20 --run lt1
//  --watch : 見学用の「負荷テスト部屋」に入れるボットの数（のこりは12人ずつ別のルームコード部屋）
//  --run   : ボットの名前につける印（ユーザー名は ltbot_<run>_<番号>。あとで消すときの目印）
//  見学: 表示される「ルームコード」をアプリの「ルームコードで入る」に入れると、ボットが動くのが見える
//  安全装置: 1つの段階で、反応が5秒をこえる割合が3割以上か、エラーが2割以上なら、そこで止める
const { io } = require('socket.io-client');
// クラウドなど、プロキシ（HTTPS_PROXY）を通すときは、WebSocket もプロキシ経由にする（fetch は NODE_USE_ENV_PROXY=1 で通る）
const PROXY = process.env.HTTPS_PROXY || process.env.https_proxy;
const agent = PROXY ? new (require('https-proxy-agent').HttpsProxyAgent)(PROXY) : undefined;
const fs = require('fs');

const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => {
  if (x.startsWith('--')) a.push([x.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : 'true']);
  return a;
}, []));
const BASE = (args.url || 'http://localhost:3000').replace(/\/$/, '');
const CODE = args.code || '';
const STEPS = (args.steps || '50,100,200').split(',').map(Number);
const HOLD = Number(args.hold || 120) * 1000;
const WATCH_N = Number(args.watch || 20);
const RUN = (args.run || 'lt').replace(/[^A-Za-z0-9]/g, '').slice(0, 4);
const OUT = args.out || `loadtest_${RUN}_${Date.now()}.json`;
const PASSWORD = 'Loadtest2026x';
const SLOW_MS = 5000;

const CHATS = ['がんばろう', 'いま数学やってる', 'ねむい…', 'あと30分！', '英単語おわった', 'おつかれさま', '休けいする', 'もうひとふんばり'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];

// ---- 測定 ----
let step = 0; // 今の段階（人数）
const stats = {}; // step -> { kind -> [ms...] , errors, okCount }
function S() { return (stats[step] ||= { lat: {}, errors: 0, ok: 0, slow: 0, disconnects: 0 }); }
function record(kind, ms) { const s = S(); (s.lat[kind] ||= []).push(ms); s.ok++; if (ms > SLOW_MS) s.slow++; }
function fail(kind, why) { const s = S(); s.errors++; (s.errs ||= {})[kind + ': ' + why] = ((s.errs || {})[kind + ': ' + why] || 0) + 1; }
const pct = (a, p) => { if (!a || !a.length) return null; const b = [...a].sort((x, y) => x - y); return Math.round(b[Math.min(b.length - 1, Math.floor(b.length * p))]); };

// ---- HTTP（クッキーを自分で持つ） ----
async function http(bot, method, path, body, kind) {
  const t0 = Date.now();
  try {
    const res = await fetch(BASE + path, {
      method, headers: { 'content-type': 'application/json', ...(bot.cookie ? { cookie: bot.cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30000),
    });
    const sc = res.headers.getSetCookie?.() || [];
    for (const c of sc) if (c.startsWith('connect.sid=')) bot.cookie = c.split(';')[0];
    const data = await res.json().catch(() => ({}));
    if (kind) { if (res.ok || res.status === 409) record(kind, Date.now() - t0); else fail(kind, String(res.status)); }
    return { status: res.status, data };
  } catch (e) {
    if (kind) fail(kind, e.name === 'TimeoutError' ? 'timeout' : e.message.slice(0, 40));
    return { status: 0, data: {} };
  }
}

// ---- ボット1人 ----
function makeBot(i) { return { i, username: `ltbot_${RUN}_${String(i).padStart(3, '0')}`.slice(0, 15), cookie: null, sock: null, alive: true }; }

async function setup(bot, areaCode) {
  const u = { loginId: bot.username, password: PASSWORD, username: bot.username, nickname: `ボット${bot.i}`, areaCode,
    grade: 2, parentConsent: true, termsAgreed: true, code: CODE };
  let r = await http(bot, 'POST', '/api/signup', u, 'signup');
  if (r.status === 409) r = await http(bot, 'POST', '/api/login', { loginId: bot.username, password: PASSWORD }, 'login');
  if (r.status !== 200) throw new Error(`登録/ログインできない (${r.status} ${r.data.error || ''})`);
  // キャラを作る（見た目はランダム）。アプリと同じ chara.js を使う
  const Chara = require('../../public/js/chara.js');
  const av = Chara.random(); delete av.acc; delete av.outfit;
  await http(bot, 'POST', '/api/avatar', { avatar: av }, 'avatar');
}

function connect(bot, room) {
  return new Promise((resolve) => {
    let t0 = Date.now();
    const sock = io(BASE, { transports: ['websocket'], agent, extraHeaders: { cookie: bot.cookie }, reconnection: true, timeout: 20000 });
    bot.sock = sock; bot.seat = null; bot.pos = null; bot.pending = new Map();
    let first = true;
    // サーバーは接続直後に DB を読んでから 'join' を受けつけるので、届かなかったら入りなおす（アプリ本体の app.js と同じ問題）
    let joinTimer = null;
    const tryJoin = () => { sock.emit('join', room.room_id); clearTimeout(joinTimer); joinTimer = setTimeout(() => { if (first && sock.connected) { bot.rejoins = (bot.rejoins || 0) + 1; tryJoin(); } }, 3000); };
    sock.on('connect', () => { if (!first) { first = true; t0 = Date.now(); } tryJoin(); });
    sock.on('state', (st) => {
      if (first) { first = false; clearTimeout(joinTimer); record('入室', Date.now() - t0); resolve(); }
      const me = st.members.find((m) => m.userId === bot.userId);
      bot.taken = new Set(st.members.filter((m) => m.seat != null).map((m) => m.seat).concat(st.hiddenSeats || []));
      if (me) {
        const p = bot.pending.get('move');
        if (p && me.pos && me.pos[0] === p.x && me.pos[1] === p.y) { record('歩く', Date.now() - p.t); bot.pending.delete('move'); }
        const s = bot.pending.get('stand');
        if (s && me.seat == null) { record('立つ', Date.now() - s.t); bot.pending.delete('stand'); }
        bot.seat = me.seat;
      }
    });
    sock.on('sat', () => { const p = bot.pending.get('sit'); if (p) { record('座る', Date.now() - p.t); bot.pending.delete('sit'); } });
    sock.on('chat', (c) => { if (c.userId === bot.userId) { const p = bot.pending.get('chat'); if (p) { record('チャット', Date.now() - p.t); bot.pending.delete('chat'); } } });
    sock.on('survey', (q) => sock.emit('survey_skip'));
    sock.on('error_msg', (m) => { if (!/待って|使われて|もう座って/.test(m)) fail('socket', m.slice(0, 20)); });
    sock.on('disconnect', (why) => { if (bot.alive) S().disconnects++; });
    sock.on('connect_error', (e) => { fail('接続', e.message.slice(0, 30)); });
    setTimeout(() => { if (first) { fail('入室', 'timeout'); resolve(); } }, 30000);
  });
}

// 返事が来なかった操作は、15秒でエラーにする
function sweep(bot) {
  for (const [k, p] of bot.pending) if (Date.now() - p.t > 15000) { fail(k, 'no reply'); bot.pending.delete(k); }
}

async function behave(bot) {
  let lastChat = Date.now() - rnd(0, 40000), lastLobby = Date.now() - rnd(0, 30000);
  while (bot.alive) {
    await sleep(rnd(4000, 9000));
    if (!bot.alive || !bot.sock?.connected) continue;
    sweep(bot);
    const now = Date.now();
    if (now - lastChat > rnd(40000, 80000)) { // チャットは1分に1回くらい
      lastChat = now; bot.pending.set('chat', { t: now }); bot.sock.emit('chat', pick(CHATS));
    } else if (now - lastLobby > 30000) { // 部屋一覧を見る（ふつうの API の速さ）
      lastLobby = now; await http(bot, 'GET', '/api/rooms', null, '部屋一覧');
    } else if (bot.seat == null) {
      if (Math.random() < 0.3) { // 空いている席に座る
        const free = [...Array(12).keys()].filter((s) => !bot.taken?.has(s));
        if (free.length) { bot.pending.set('sit', { t: now }); bot.sock.emit('sit', pick(free)); continue; }
      }
      const x = Math.floor(rnd(0, 12)), y = Math.floor(rnd(0, 10));
      bot.pending.set('move', { t: now, x, y }); bot.sock.emit('move', { x, y });
    } else if (Math.random() < 0.15) { // ときどき立つ
      bot.pending.set('stand', { t: now }); bot.sock.emit('stand');
    }
  }
}

// ---- 全体 ----
function summary(n) {
  const s = stats[n]; if (!s) return null;
  const kinds = {};
  for (const [k, a] of Object.entries(s.lat)) kinds[k] = { n: a.length, p50: pct(a, 0.5), p95: pct(a, 0.95), max: pct(a, 1) };
  const total = s.ok + s.errors;
  return { bots: n, kinds, errors: s.errors, errorRate: total ? +(s.errors / total).toFixed(3) : 0, slowRate: s.ok ? +(s.slow / s.ok).toFixed(3) : 0,
    disconnects: s.disconnects, errs: s.errs || {} };
}
function line(n) {
  const x = summary(n); if (!x) return '';
  const k = (name) => x.kinds[name] ? `${name} ${x.kinds[name].p50}/${x.kinds[name].p95}ms` : '';
  return `[${n}人] ${['歩く', '座る', 'チャット', '部屋一覧', '入室'].map(k).filter(Boolean).join(' | ')} | エラー ${x.errors} 切断 ${x.disconnects}`;
}

(async () => {
  console.log(`対象: ${BASE}  段階: ${STEPS.join('→')}人  各${HOLD / 1000}秒  印: ltbot_${RUN}_`);
  const t = Date.now(); const h = await fetch(BASE + '/healthz').then((r) => r.text()).catch((e) => e.message);
  console.log(`healthz: ${h} (${Date.now() - t}ms)`);
  // 安全確認: 合言葉が合う公開先か（合言葉は項目チェックより先に見られる。403 = ちがう公開先なので止める）
  const pre = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: CODE }) });
  if (pre.status !== 400) { console.log(`合言葉が合いません (${pre.status})。テスト用の公開先ではないかもしれないので止めます`); process.exit(1); }
  const areas = await fetch(BASE + '/api/areas').then((r) => r.json());
  const areaCode = (areas.find((a) => a.area_name === '会津若松市') || areas[0]).area_code;

  const bots = []; const rooms = []; const roomMaking = []; // rooms[k] = { room_id, room_code }
  const results = { url: BASE, run: RUN, startedAt: new Date().toISOString(), steps: [] };
  const roomFor = async (i) => {
    // 0..WATCH_N-1 は見学用の部屋、そのあとは12人ずつ
    const k = i < WATCH_N ? 0 : 1 + Math.floor((i - WATCH_N) / 12);
    if (!rooms[k] && !roomMaking[k]) {
      let done; roomMaking[k] = new Promise((r) => { done = r; });
      const owner = bots[i];
      const r = await http(owner, 'POST', '/api/rooms', { name: k === 0 ? '負荷テスト部屋' : `負荷テスト${k}`, category: '受験', visibility: 'code',
        description: 'ボットのテスト用（あとで消します）' }, '部屋を作る');
      if (r.status !== 200) { done(); roomMaking[k] = null; throw new Error('部屋を作れない: ' + (r.data.error || r.status)); }
      rooms[k] = r.data;
      if (k === 0) { console.log(`\n★ 見学用ルームコード: ${r.data.room_code}  （アプリの「ルームコードで入る」に入れてください）\n`); results.watchCode = r.data.room_code; }
      done();
    } else {
      await roomMaking[k];
      await http(bots[i], 'POST', '/api/rooms/code', { code: rooms[k].room_code }, 'コードで入る');
    }
    return rooms[k];
  };

  let stop = false;
  for (const n of STEPS) {
    step = n;
    console.log(`\n=== ${n}人に増やします ===`);
    const t0 = Date.now();
    // 人数をふやす（同時に4人ずつ登録。bcrypt が重いので）
    const add = []; for (let i = bots.length; i < n; i++) add.push(i);
    for (let j = 0; j < add.length; j += 4) {
      await Promise.all(add.slice(j, j + 4).map(async (i) => {
        const b = makeBot(i); bots[i] = b;
        try {
          await setup(b, areaCode);
          b.userId = (await http(b, 'GET', '/api/me')).data.user_id;
          b.room = await roomFor(i);
          await connect(b, b.room);
          behave(b);
        } catch (e) { fail('準備', e.message.slice(0, 40)); b.alive = false; }
      }));
    }
    console.log(`  ${n}人そろうまで ${Math.round((Date.now() - t0) / 1000)}秒`);
    // しばらくそのまま動かして測る
    const until = Date.now() + HOLD;
    while (Date.now() < until) {
      await sleep(10000);
      console.log('  ' + line(n));
      const x = summary(n);
      if (x && x.ok + x.errors > 50 && (x.slowRate >= 0.3 || x.errorRate >= 0.2)) { console.log('  !! 遅すぎる／エラーが多いので、ここで止めます'); stop = true; break; }
    }
    const sm = summary(n); sm.rampSec = Math.round((Date.now() - t0 - HOLD) / 1000); results.steps.push(sm);
    fs.writeFileSync(OUT, JSON.stringify(results, null, 1));
    if (stop) break;
  }

  // おわり: 立って、部屋を出て、切断する
  console.log('\nボットを部屋から出します…');
  for (const b of bots) { if (!b) continue; b.alive = false; try { b.sock?.emit('stand'); b.sock?.emit('leave'); } catch {} }
  await sleep(3000);
  for (const b of bots) b?.sock?.close();
  results.endedAt = new Date().toISOString(); results.rooms = rooms.map((r) => r && r.room_id);
  fs.writeFileSync(OUT, JSON.stringify(results, null, 1));
  console.log(`結果: ${OUT}`);
  process.exit(0);
})();
