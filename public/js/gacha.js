// G08 ガチャ と G13 きせかえ（ふく・こもの）（app.js の $, api, show, toast, esc, me, openLobby, drawMeFace を使う）
const Gacha = (function () {
  const RAR_COLOR = { N: '#6E6276', R: '#146E5B', SR: '#6A4FC4', SSR: '#B8335F' };
  const RAR_LABEL = { N: 'N', R: '★ R', SR: '★★ SR', SSR: '★★★ SSR' };
  const CAT = { fuku: 'ふく', komono: 'こもの' };
  const reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let data = null, offset = 0, cdTimer = null, lastItem = null, busy = false;

  // キャラにきせかえを着せて描く。opts.locked なら黒いシルエット＋？
  function paint(cv, key, opts) {
    opts = opts || {};
    const d = Math.min(2, window.devicePixelRatio || 1), w = parseFloat(cv.style.width) || cv.clientWidth, h = parseFloat(cv.style.height) || cv.clientHeight;
    cv.width = Math.round(w * d); cv.height = Math.round(h * d);
    const c = cv.getContext('2d');
    c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, w, h);
    let ch = me.avatar || Chara.DEFAULT;
    if (key) ch = Chara.wear(ch, key);
    const head = opts.head; // 顔のアップ（こもの用）
    const sc = head ? Math.min(w, h) / 66 : (h - 8) / 92;
    c.save();
    c.translate(w / 2, head ? h / 2 + 62 * sc : h - 4); c.scale(sc, sc);
    Chara.drawChar(c, Chara.REST, ch);
    c.restore();
    if (opts.locked) {
      // まだ持っていない：形だけ分かるように黒くぬりつぶし（シルエット）、上に「？」
      c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
      c.globalCompositeOperation = 'source-atop'; c.fillStyle = '#2B2530'; c.fillRect(0, 0, cv.width, cv.height);
      c.restore();
      const fs = Math.round(Math.min(w, h) * 0.34);
      c.font = `bold ${fs}px sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.lineWidth = Math.max(3, fs * 0.12); c.lineJoin = 'round'; c.strokeStyle = '#2B2530'; c.strokeText('?', w / 2, h / 2);
      c.fillStyle = '#fff'; c.fillText('?', w / 2, h / 2);
    }
  }
  const pad = (n) => String(n).padStart(2, '0');
  const hms = (sec) => `${Math.floor(sec / 3600)}:${pad(Math.floor(sec % 3600 / 60))}:${pad(sec % 60)}`;
  const clock = (ms) => { const t = new Date(ms); return `${t.getMonth() + 1}/${t.getDate()} ${t.getHours()}:${pad(t.getMinutes())}`; };

  // ---------- G08 ガチャ ----------
  async function open() {
    show('gacha');
    $('ga-stage').hidden = true; offset = 0;
    await refresh();
    clearInterval(cdTimer);
    cdTimer = setInterval(() => { if ($('scr-gacha').hidden) return clearInterval(cdTimer); tick(); }, 1000);
  }
  async function refresh() {
    try { data = await api('/gacha'); data.skew = Date.now() - data.now; } catch (e) { return toast(e.message); }
    renderWallet(); renderPickup(); renderLineup();
  }
  function renderWallet() {
    $('ga-tk').textContent = data.tickets; $('ga-gem').textContent = data.gems;
    $('today-tk').textContent = data.tickets;
    $('ga-pull-t').disabled = busy || data.tickets < data.ticketCost;
    $('ga-pull-g').disabled = busy || data.gems < data.gemCost;
    $('ga-pull-t').textContent = data.tickets < data.ticketCost ? 'チケットがありません（30分勉強で1枚）' : `チケットで引く（${data.ticketCost}枚）`;
    $('ga-pull-g').textContent = `ジェムで引く（${data.gemCost}）`;
  }
  const banner = () => (offset === 0 ? data.pickup : data.next[offset - 1]);
  function tick() {
    const now = Date.now() - data.skew, b = banner();
    if (offset === 0 && now >= data.pickup.endAt) return refresh(); // 入れかわった
    $('pk-cd').textContent = offset === 0
      ? `開催中 ・ 終了まで ${hms(Math.max(0, Math.floor((b.endAt - now) / 1000)))}`
      : `あと ${hms(Math.max(0, Math.floor((b.startAt - now) / 1000)))} で開始（${clock(b.startAt)}〜）`;
  }
  function renderPickup() {
    const b = banner(), all = [data.pickup, ...data.next];
    $('pk').classList.toggle('preview', offset > 0);
    $('pk-k').textContent = offset ? 'ピックアップ予告（まだ引けません）' : 'ピックアップガチャ';
    $('pk-title').textContent = b.title;
    $('pk-name').textContent = b.main.name;
    $('pk-rar').textContent = RAR_LABEL[b.main.rarity] + ' ・ 出やすさ3倍' + (b.main.owned ? ' ・ 持っている' : '');
    $('pk-rar').style.color = RAR_COLOR[b.main.rarity];
    $('pk-note').textContent = b.main.limited ? '勉強限定。チケットで引いたときだけ出ます' : 'チケットでもジェムでも出ます';
    paint($('pk-av'), b.main.key);
    const subs = $('pk-subs'); subs.textContent = '';
    b.subs.forEach((s) => {
      const d = document.createElement('div'); d.className = 'pk-sub';
      const cv = document.createElement('canvas'); cv.style.width = '48px'; cv.style.height = '58px'; cv.setAttribute('aria-hidden', 'true');
      const t = document.createElement('div');
      t.innerHTML = `<span class="pk-badge sub">当たり</span><div class="pk-nm">${esc(s.name)}</div><div class="pk-note">${RAR_LABEL[s.rarity]} ・ 2倍</div>`;
      d.append(cv, t); subs.append(d); paint(cv, s.key, { head: s.cat === 'komono' });
    });
    const dots = $('pk-dots'); dots.textContent = '';
    all.forEach((_, j) => { const i = document.createElement('i'); if (j === offset) i.className = 'on'; dots.append(i); });
    $('pk-next').textContent = offset >= data.next.length ? 'いまのピックアップにもどる' : '次のピックアップを見る';
    tick();
  }
  // 提供割合（「提供割合」ボタンで開くダイアログ）。チケット／ジェムで切りかえ
  let ratePay = 'ticket';
  function renderLineup() {
    if (!data) return;
    const gem = ratePay === 'gem', r = gem ? data.rarityRates.gem : data.rarityRates.ticket;
    $('ga-rate-pk').textContent = `いまのピックアップ: ${data.pickup.title}`;
    document.querySelectorAll('.ga-rate-seg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pay === ratePay)));
    const tbl = $('ga-rate-rar'); tbl.textContent = '';
    ['SSR', 'SR', 'R', 'N'].filter((k) => r[k] != null).forEach((k) => {
      const tr = document.createElement('tr');
      tr.innerHTML = `<th style="color:${RAR_COLOR[k]}">${k}</th><td>${r[k]}%</td>`;
      tbl.append(tr);
    });
    const el = $('ga-lineup'); el.textContent = '';
    data.lineup.filter((it) => !(gem && it.limited)).forEach((it) => {
      const d = document.createElement('div'); d.className = 'ga-li' + (it.owned ? ' own' : '');
      d.innerHTML = `<b style="color:${RAR_COLOR[it.rarity]}">${it.rarity}</b><span class="nm">${it.limited ? '★ ' : ''}${esc(it.name)}<small>${CAT[it.cat] || ''}${it.owned ? ' ・ 持っている' : ''}</small></span>`
        + `<span class="rt">${gem ? it.rateGem : it.rateTicket}%</span>`;
      el.append(d);
    });
  }
  $('ga-rate-btn').onclick = () => { ratePay = 'ticket'; renderLineup(); $('ga-rate-dlg').hidden = false; };
  $('ga-rate-x').onclick = () => ($('ga-rate-dlg').hidden = true);
  $('ga-rate-dlg').addEventListener('click', (e) => { if (e.target.id === 'ga-rate-dlg') $('ga-rate-dlg').hidden = true; });
  document.querySelectorAll('.ga-rate-seg button').forEach((b) => (b.onclick = () => { ratePay = b.dataset.pay; renderLineup(); }));
  async function pull(pay) {
    if (busy) return;
    busy = true; renderWallet();
    const stage = $('ga-stage');
    stage.hidden = false; $('ga-idle').hidden = false; $('ga-result').hidden = true;
    stage.classList.remove('shake'); void stage.offsetWidth; stage.classList.add('shake');
    stage.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
    let r;
    try { r = await api('/gacha/pull', { pay }); } catch (e) { busy = false; stage.hidden = true; renderWallet(); return toast(e.message); }
    await new Promise((ok) => setTimeout(ok, reduceMotion ? 0 : 700));
    busy = false; lastItem = r.item;
    data.tickets = r.tickets; data.gems = r.gems; renderWallet();
    $('ga-idle').hidden = true; $('ga-result').hidden = false;
    $('ga-rar').textContent = RAR_LABEL[r.item.rarity]; $('ga-rar').style.color = RAR_COLOR[r.item.rarity];
    $('ga-name').textContent = `${r.item.name}（${CAT[r.item.cat]}）`;
    $('ga-lim').hidden = !r.item.limited;
    $('ga-note').textContent = r.duplicate ? `もう持っていたので、ジェム${r.dupGems}に変わりました` : 'きせかえに入れました';
    $('ga-wear').hidden = r.duplicate && isWearing(r.item.key);
    paint($('ga-av'), r.item.key);
    // 持っているかどうかの表示を新しくする
    for (const b of [data.pickup, ...data.next]) for (const it of [b.main, ...b.subs]) if (it.skinId === r.item.skinId) it.owned = true;
    data.lineup.forEach((it) => { if (it.skinId === r.item.skinId) it.owned = true; });
    renderLineup();
  }
  const isWearing = (key) => me.avatar && (me.avatar.acc === key || me.avatar.outfit === key);
  async function wearIt(skinId) {
    const r = await api('/closet/equip', { skinId, on: true });
    me.avatar = r.avatar; drawMeFace();
  }

  $('to-gacha').onclick = open;
  $('ga-back').onclick = () => openLobby();
  $('pk-next').onclick = () => { offset = (offset + 1) % (data.next.length + 1); renderPickup(); };
  $('ga-pull-t').onclick = () => pull('ticket');
  $('ga-pull-g').onclick = () => pull('gem');
  $('ga-wear').onclick = async () => {
    try { await wearIt(lastItem.skinId); toast(lastItem.name + 'を着ました'); $('ga-wear').hidden = true; } catch (e) { toast(e.message); }
  };

  // ---------- G13 きせかえ ----------
  let items = [], cat = 'fuku';
  // 大きいキャラは、動いているのが分かるくらいに少しだけ動かす（まばたき・呼吸のゆれ）。目はマウス・指の方を見る
  const av = { on: false, last: 0, t: 0, blinkT: 1.5, blink: 0, px: null, py: null, lx: 0, ly: 0, react: null, rt: 0 };
  // 着がえたときのひとことと動き（yay = 両手をあげて2回はねる、tilt = 首をかしげる）
  // 3つ目は表情（そのあいだだけ目と口をかえる）
  const REACT_ON = [['やったー！', 'yay', { eyeShape: 'smile', mouth: 'wide' }], ['にあうかな？', 'tilt', { mouth: 'tongue' }],
    ['どうかな？', 'tilt', { mouth: 'o' }], ['いいかんじ！', 'yay', { eyeShape: 'smile', mouth: 'grin' }]];
  const REACT_OFF = [['すっきり！', 'tilt', { eyeShape: 'smile', mouth: 'smile' }], ['もとにもどしたよ', 'tilt', { mouth: 'small' }]];
  let sayTimer = null;
  function react(on) {
    const list = on ? REACT_ON : REACT_OFF, [text, kind, face] = list[Math.floor(Math.random() * list.length)];
    av.react = kind; av.rt = 0; av.face = face; av.faceT = 1.8; // 表情は吹き出しが出ているあいだ
    const el = $('cl-say'); el.hidden = true; void el.offsetWidth; el.textContent = text; el.hidden = false;
    clearTimeout(sayTimer); sayTimer = setTimeout(() => (el.hidden = true), 1800);
  }
  function avFrame(ts) {
    const cv = $('cl-av');
    if (!av.on || $('scr-closet').hidden) { av.on = false; return; }
    const dt = Math.min(0.05, (ts - av.last) / 1000 || 0); av.last = ts;
    av.t += dt; av.blinkT -= dt;
    if (av.blinkT < 0) { av.blink = 0.14; av.blinkT = 2 + Math.random() * 2.5; }
    if (av.blink > 0) av.blink -= dt;
    const d = Math.min(2, window.devicePixelRatio || 1), w = parseFloat(cv.style.width), h = parseFloat(cv.style.height);
    if (cv.width !== Math.round(w * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
    const c = cv.getContext('2d');
    c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, w, h);
    const sc = (h - 8) / 92;
    // 目の向き: 顔（足もとから約60上）から見たマウス・指の位置。ゆっくり追いかける
    let tx = 0, ty = 0;
    if (av.px != null && !reduceMotion) {
      const rc = cv.getBoundingClientRect();
      const dx = av.px - (rc.left + w / 2), dy = av.py - (rc.top + h - 4 - 60 * sc);
      const k = Math.hypot(dx, dy) < 24 ? 0 : 1;
      tx = k * Math.max(-1, Math.min(1, dx / 160)); ty = k * Math.max(-1, Math.min(1, dy / 160));
    }
    av.lx += (tx - av.lx) * Math.min(1, dt * 10); av.ly += (ty - av.ly) * Math.min(1, dt * 10);
    const p = Chara.pose('stand', reduceMotion ? 0 : av.t * 0.6, { blink: av.blink > 0 });
    let hop = 0;
    if (av.react && !reduceMotion) {
      av.rt += dt;
      const r = av.rt, env = Math.max(0, 1 - r / 1.4);
      if (av.react === 'yay') {
        if (r < 0.8) hop = Math.abs(Math.sin(r * Math.PI * 2.5)) * 7;
        p.armR = -2.6 + Math.sin(r * 12) * 0.2 * env; p.armL = 2.6 - Math.sin(r * 12) * 0.2 * env; p.armRX = 0;
      } else {
        p.headRot = 0.22 * Math.sin(Math.min(1, r / 0.3) * Math.PI / 2) * (r < 1.1 ? 1 : env * 3);
        p.bodyRot = 0.05 * (r < 1.1 ? 1 : env * 3);
      }
      if (r > 1.4) av.react = null;
    } else if (av.react && reduceMotion) {
      av.rt += dt; if (av.rt > 1.4) av.react = null;
    }
    c.save(); c.translate(w / 2, h - 4 - hop * sc); c.scale(sc, sc);
    Chara.LOOK.x = av.lx; Chara.LOOK.y = av.ly;
    const base = me.avatar || Chara.DEFAULT;
    if (av.faceT > 0) av.faceT -= dt;
    Chara.drawChar(c, p, av.faceT > 0 && av.face ? Object.assign({}, base, av.face) : base);
    Chara.LOOK.x = 0; Chara.LOOK.y = 0;
    c.restore();
    requestAnimationFrame(avFrame);
  }
  function startAv() { if (!av.on) { av.on = true; av.last = performance.now(); requestAnimationFrame(avFrame); } }
  const follow = (e) => { av.px = e.clientX; av.py = e.clientY; };
  window.addEventListener('pointermove', follow, { passive: true });
  window.addEventListener('pointerdown', follow, { passive: true });
  async function openCloset() {
    show('closet');
    try { items = (await api('/closet')).items; } catch (e) { return toast(e.message); }
    renderCloset();
  }
  function renderCloset() {
    // アバターを大きく見せる（パソコンはさらに大きく）
    const pc = matchMedia('(min-width: 960px)').matches, avc = $('cl-av');
    avc.style.width = (pc ? 300 : 220) + 'px'; avc.style.height = (pc ? 360 : 264) + 'px';
    startAv();
    const own = items.filter((i) => i.owned).length;
    const wearing = items.filter((i) => i.equipped).map((i) => i.name);
    $('cl-count').textContent = `持っているきせかえ ${own} / ${items.length}` + (wearing.length ? ` ・ 着ているもの: ${wearing.join('、')}` : '');
    $('cl-tabs').querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.cat === cat)));
    const g = $('cl-grid'); g.textContent = '';
    items.filter((i) => i.cat === cat).forEach((it) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'cl-item';
      b.disabled = !it.owned; b.setAttribute('aria-pressed', String(it.equipped));
      b.setAttribute('aria-label', it.owned ? `${it.name}${it.equipped ? '（着ている。タップではずす）' : 'を着る'}` : 'まだ持っていないきせかえ');
      const cv = document.createElement('canvas'); cv.style.width = '64px'; cv.style.height = '76px'; cv.setAttribute('aria-hidden', 'true');
      const lb = document.createElement('span'); lb.className = 'nm'; lb.textContent = it.owned ? it.name : '？？？';
      const rr = document.createElement('span'); rr.className = 'rr'; rr.textContent = it.rarity + (it.limited ? ' ・ 勉強限定' : ''); rr.style.color = RAR_COLOR[it.rarity];
      b.append(cv, lb, rr); g.append(b);
      paint(cv, it.key, { locked: !it.owned, head: it.cat === 'komono' });
      b.onclick = async () => {
        try {
          const on = !it.equipped;
          const r = await api('/closet/equip', { skinId: it.skinId, on });
          items.forEach((x) => { if (x.cat === it.cat) x.equipped = false; });
          it.equipped = on;
          me.avatar = r.avatar; drawMeFace(); renderCloset(); react(on); // トーストのかわりに、キャラがひとこと言う
        } catch (e) { toast(e.message); }
      };
    });
  }
  $('to-closet').onclick = openCloset;
  $('cl-back').onclick = () => openLobby();
  $('cl-to-gacha').onclick = open;
  $('cl-tabs').querySelectorAll('button').forEach((b) => (b.onclick = () => { cat = b.dataset.cat; renderCloset(); }));

  return { open, openCloset, refresh };
})();
