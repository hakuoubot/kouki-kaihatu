// G15 キャラ作成（かみ・かお・ふく）。見た目と選択肢は chara.js。
// こものは最初は無し（ガチャで手に入れて、きせかえ画面で着る）。ここではガチャのふくを脱いだ制服の姿を見せる
// 使い方: CharaMaker.open({ initial, first, onSave(avatar), onCancel() })
window.CharaMaker = (function () {
  const $ = (id) => document.getElementById(id);
  let cur = null, tab = 0, o = {}, running = false, last = 0;
  const pv = { t: 0, blinkT: 1.5, blink: 0, greet: 0 };
  let cv, c, W = 0, H = 0, dpr = 1;
  const reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function fit() { dpr = Math.min(2, window.devicePixelRatio || 1); W = cv.clientWidth; H = cv.clientHeight; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  function draw(dt) {
    pv.t += dt; pv.blinkT -= dt;
    if (pv.blinkT < 0) { pv.blink = 0.14; pv.blinkT = 2 + Math.random() * 2.5; }
    if (pv.blink > 0) pv.blink -= dt;
    if (pv.greet > 0) pv.greet -= dt;
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    const sc = Math.min(2.2, (H - 24) / 92), x = W / 2, y = H - 14;
    c.fillStyle = 'rgba(60,35,15,.13)'; c.beginPath(); c.ellipse(x, y, 20 * sc, 5 * sc, 0, 0, 7); c.fill();
    const t = reduceMotion ? 0 : pv.t;
    c.save(); c.translate(x, y); c.scale(sc, sc);
    Chara.drawChar(c, Chara.pose('stand', t, { blink: pv.blink > 0, greet: pv.greet > 0 && !reduceMotion }), cur);
    c.restore();
  }
  function frame(ts) {
    if (!running) return;
    const dt = Math.min(0.05, (ts - last) / 1000 || 0); last = ts;
    draw(dt); requestAnimationFrame(frame);
  }

  function buildTabs() {
    const el = $('ch-tabs'); el.textContent = '';
    Chara.SCHEMA.forEach((t, i) => {
      const b = document.createElement('button'); b.type = 'button'; b.role = 'tab'; b.textContent = t.tab;
      b.setAttribute('aria-selected', String(i === tab));
      b.onclick = () => { tab = i; buildTabs(); buildOpts(); };
      el.append(b);
    });
  }
  function buildOpts() {
    const el = $('ch-opts'); el.textContent = '';
    Chara.SCHEMA[tab].groups.forEach((g) => {
      if (g.when && !g.when(cur)) return;
      const box = document.createElement('div'); box.className = 'ch-group';
      const h = document.createElement('b'); h.textContent = g.label; box.append(h);
      const row = document.createElement('div'); row.className = 'ch-row';
      if (g.opts) g.opts.forEach(([v, label]) => {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'ch-chip'; b.textContent = label;
        b.setAttribute('aria-pressed', String(cur[g.key] === v)); b.onclick = () => set(g.key, v); row.append(b);
      });
      else g.colors.forEach((col, i) => {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'ch-sw'; b.style.background = col;
        b.setAttribute('aria-label', `${g.label} ${i + 1}`); b.setAttribute('aria-pressed', String(cur[g.key] === col));
        b.onclick = () => set(g.key, col); row.append(b);
      });
      box.append(row); el.append(box);
    });
  }
  function set(k, v) { cur = Object.assign({}, cur, { [k]: v }); pv.greet = 0.9; buildOpts(); }
  function buildPresets() {
    const el = $('ch-presets'); el.textContent = '';
    Chara.PRESETS.forEach((p) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'ch-chip'; b.textContent = p.name;
      b.onclick = () => { cur = Object.assign(Chara.normalize(p), { acc: cur.acc }); pv.greet = 1.2; buildOpts(); }; el.append(b);
    });
    const r = document.createElement('button'); r.type = 'button'; r.className = 'ch-chip'; r.textContent = '🎲 おまかせ';
    r.onclick = () => { cur = Object.assign(Chara.random(), { acc: cur.acc }); pv.greet = 1.2; buildOpts(); }; el.append(r);
  }

  function init() {
    cv = $('ch-canvas'); c = cv.getContext('2d');
    cv.addEventListener('pointerdown', () => (pv.greet = 1.2));
    window.addEventListener('resize', () => running && fit());
    $('ch-save').onclick = async () => {
      $('ch-save').disabled = true;
      try { await o.onSave(cur); } finally { $('ch-save').disabled = false; }
    };
    $('ch-cancel').onclick = () => o.onCancel && o.onCancel();
    buildPresets();
  }
  let ready = false;
  return {
    open(opts) {
      if (!ready) { init(); ready = true; }
      o = opts || {};
      cur = Chara.normalize(o.initial || Chara.random());
      cur.outfit = 'none'; // 制服・私服の選択が見えるように、ガチャのふくはここでは着ない（保存しても、着ているきせかえはそのまま）
      tab = 0; pv.greet = 1.2;
      $('ch-title').textContent = o.first ? 'キャラをつくろう' : 'キャラをかえる';
      $('ch-cancel').hidden = !!o.first;
      buildTabs(); buildOpts();
      fit(); running = true; requestAnimationFrame(frame);
    },
    close() { running = false; },
  };
})();
