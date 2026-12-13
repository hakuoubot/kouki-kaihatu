// クイズ対戦（app.js の $, show, toast, esc, me, socket, actTarget, backToRoom を使う。進行は server/quiz.js が決める）
// 自習室のメニュー →「CPU」か「この部屋の人」→ お題 → 申し込み（相手が承認）→ 問題づくり → カットイン → 早おし → 結果
const Quiz = (function () {
  const v = () => $('qz-view');
  const reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const SUG = ['英単語', '日本史', '化学', '数学', '古文単語'];
  const REASONS = ['答えがまちがっている', '正解が2つ以上ある', '問題文がへん・わかりにくい', 'お題と関係ない', 'いやな内容がふくまれている'];
  const CPU_AV = () => Object.assign({}, Chara.PRESETS[1], { hair: '#9AA3AD', eye: '#3B6FD8' });
  let sock = null, view = 'none', opp = null, topicText = '', inv = null, recv = null, recvT = null;
  let M = null; // 試合中の状態
  let timers = [];
  const later = (f, ms) => timers.push(setTimeout(f, ms));
  const clearAll = () => { timers.forEach(clearTimeout); timers = []; if (M) { clearInterval(M.typeT); clearInterval(M.barT); } };

  // ---------- 効果音（Web Audio でその場で鳴らす。音のファイルは使わない） ----------
  const SFX = (() => {
    let ac = null, on = true;
    try { on = localStorage.getItem('qz-sound') !== 'off'; } catch (e) { /* 使えないときは ON */ }
    const ctx = () => {
      if (!ac) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return null; ac = new A(); }
      if (ac.state === 'suspended') ac.resume();
      return ac;
    };
    document.addEventListener('pointerdown', () => { if (on && !$('scr-quiz').hidden) ctx(); }, { capture: true });
    function tone(f, t0, dur, type, vol, f2) {
      const c = ctx(); if (!c || !on) return;
      const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + t0;
      o.type = type || 'square'; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.12, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur + 0.02);
    }
    const N = (n) => 440 * Math.pow(2, (n - 69) / 12);
    return {
      get on() { return on; },
      toggle() { on = !on; try { localStorage.setItem('qz-sound', on ? 'on' : 'off'); } catch (e) { /* なし */ } if (on) ctx(); return on; },
      intro() { [[72, 0], [76, 0.12], [79, 0.24], [84, 0.36]].forEach(([n, t]) => tone(N(n), t, 0.14, 'square', 0.09)); [72, 76, 79, 84].forEach((n) => tone(N(n), 0.55, 0.9, 'triangle', 0.07)); tone(N(48), 0.55, 0.9, 'square', 0.05); },
      whoosh() {
        const c = ctx(); if (!c || !on) return;
        const n = c.sampleRate * 0.35, buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
        for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
        const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime;
        src.buffer = buf; f.type = 'bandpass'; f.Q.value = 1.2; f.frequency.setValueAtTime(500, t); f.frequency.exponentialRampToValueAtTime(3500, t + 0.3);
        g.gain.value = 0.35; src.connect(f).connect(g).connect(c.destination); src.start(t);
      },
      tick() { tone(N(81), 0, 0.12, 'square', 0.08); },
      go() { tone(N(88), 0, 0.45, 'square', 0.09); tone(N(76), 0, 0.45, 'triangle', 0.07); },
      q() { tone(N(83), 0, 0.1, 'triangle', 0.14); tone(N(95), 0, 0.1, 'sine', 0.04); tone(N(88), 0.09, 0.55, 'triangle', 0.16); tone(N(100), 0.09, 0.4, 'sine', 0.05); }, // テレン↑
      buzz() { tone(N(84), 0, 0.08, 'square', 0.1); tone(N(91), 0.07, 0.14, 'square', 0.1); },
      key() { tone(N(79), 0, 0.05, 'triangle', 0.06); },
      ok() { tone(N(88), 0, 0.35, 'sine', 0.18); tone(N(84), 0.28, 0.6, 'sine', 0.18); }, // ピンポーン
      ng() { tone(130, 0, 0.28, 'sawtooth', 0.09); tone(130, 0.32, 0.45, 'sawtooth', 0.09); }, // ブブー
      win() { [[72, 0], [72, 0.12], [72, 0.24], [79, 0.36], [76, 0.6], [84, 0.84]].forEach(([n, t], i) => tone(N(n), t, i === 5 ? 0.8 : 0.18, 'square', 0.08)); tone(N(60), 0.84, 0.8, 'triangle', 0.08); },
      lose() { [[67, 0], [66, 0.25], [65, 0.5], [64, 0.75]].forEach(([n, t], i) => tone(N(n), t, i === 3 ? 0.7 : 0.22, 'triangle', 0.1)); },
    };
  })();
  const sndLbl = () => { $('qz-snd').textContent = '音：' + (SFX.on ? 'ON' : 'OFF'); $('qz-snd').setAttribute('aria-pressed', String(SFX.on)); };

  // ---------- 画面の部品 ----------
  // アバターを canvas に描く（本体の chara.js）。data-av に入れた番号の人
  let avs = [];
  const avIdx = (a) => { avs.push(a); return avs.length - 1; };
  function drawAv(cv, a) {
    // 丸いアイコン（キャラの顔・なし・写真。public/js/icon.js）。大きい絵は全身
    if (window.Icon) return Icon.draw(cv, a || Chara.DEFAULT, cv.width / 2, { full: cv.width >= 144 });
    const c = cv.getContext('2d'), w = cv.width; c.clearRect(0, 0, w, w);
    c.save(); c.translate(w / 2, w * 1.18); const s = w / 72; c.scale(s, s);
    Chara.drawChar(c, Chara.REST, a || Chara.DEFAULT); c.restore();
  }
  const av = (p) => (p.cpu ? CPU_AV() : p.avatar);
  const render = (h) => {
    v().innerHTML = h;
    v().querySelectorAll('canvas[data-av]').forEach((cv) => drawAv(cv, avs[Number(cv.dataset.av)]));
    avs = [];
    $('qz-back').style.visibility = ['make', 'intro', 'q'].includes(view) ? 'hidden' : 'visible'; // 試合中は自習室にもどれない
  };
  const cv = (p, size) => `<canvas width="${size}" height="${size}" data-av="${avIdx(av(p))}" aria-hidden="true"></canvas>`;
  const meInfo = () => ({ userId: me.userId, nickname: me.nickname, avatar: me.avatar, cpu: false });
  const vs = (a, b) => `<div class="qz-vs"><div class="p">${cv(a, 144)}あなた</div><span class="vs">VS</span><div class="p">${cv(b, 144)}${esc(b.nickname)}</div></div>`;

  function open() { $('room-menu').hidden = true; show('quiz'); sndLbl(); }

  // ---------- 相手をえらぶ ----------
  function pick() {
    clearAll(); view = 'pick'; open();
    render('<h1 class="pz-h1">クイズ対戦</h1><p class="small">読みこみ中…</p>');
    sock.emit('quiz_people', (r) => {
      if (view !== 'pick') return;
      if (r.error) { toast(r.error); return backToRoom(); }
      const cpu = { userId: 0, nickname: 'CPU', cpu: true };
      render(`<h1 class="pz-h1">クイズ対戦</h1>
        <p class="small">お題を1つきめて早おし。正解で10点、先に50点とったほうが勝ち。勉強中の席はそのままです。</p>
        <section class="card"><span class="pz-l">CPUと練習</span>
          <button type="button" class="qz-who cpu" data-p="cpu">${cv(cpu, 96)}<span class="nm"><b>CPUと対戦</b><small>すぐに始められます（チケットはもらえません）</small></span><span class="go">えらぶ</span></button></section>
        <section class="card"><span class="pz-l">この部屋の人に申し込む（席が近い順）</span>
          ${r.anonymous ? '<p class="small">全国の部屋では、名前を出さないので人には申し込めません。CPUと対戦できます。</p>'
            : r.people.length ? r.people.map((p, k) => `<button type="button" class="qz-who" data-k="${k}" ${p.busy ? 'disabled' : ''}>${cv(p, 96)}<span class="nm"><b>${esc(p.nickname)}${p.friend ? '<span class="fr">友だち</span>' : ''}</b><small>${esc(p.status)}</small></span><span class="go">${p.busy ? 'クイズ中' : '申し込む'}</span></button>`).join('')
              : '<p class="small">いまこの部屋にはほかの人がいません。CPUと練習しよう。</p>'}
        </section>`);
      v().querySelector('[data-p=cpu]').onclick = () => topic(cpu);
      v().querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => topic(r.people[Number(b.dataset.k)])));
    });
  }

  // ---------- お題（2人で1つ。申し込む人がきめる） ----------
  function topic(o) {
    clearAll(); view = 'topic'; opp = o; open();
    render(`<h1 class="pz-h1">${o.cpu ? 'CPUとクイズ' : esc(o.nickname) + 'さんとクイズ'}</h1>
      <section class="card">${vs(meInfo(), o)}</section>
      <section class="card"><label class="pz-l" for="qz-in">お題を1つ入れてね（2人で同じお題）</label>
        <input id="qz-in" maxlength="20" placeholder="例：英単語、日本史（鎌倉時代）" value="${esc(topicText)}" autocomplete="off">
        <p class="qz-err" id="qz-er" hidden></p>
        <div class="pz-chips">${SUG.map((s) => `<button type="button" class="chip" data-s="${esc(s)}">${esc(s)}</button>`).join('')}</div>
        <p class="small">お題から、AIが問題をつくります。${o.cpu ? '' : '相手は承認する前にお題を見られます。'}</p></section>
      <button type="button" class="btn qz-wide" id="qz-go">${o.cpu ? 'このお題ではじめる' : 'このお題で申し込む'}</button>
      <button type="button" class="btn ghost-s pz-cancel" id="qz-cancel">やめる</button>`);
    const err = (t) => { $('qz-er').textContent = t || ''; $('qz-er').hidden = !t; $('qz-in').classList.toggle('bad', !!t); };
    v().querySelectorAll('[data-s]').forEach((b) => (b.onclick = () => { $('qz-in').value = b.dataset.s; err(''); }));
    $('qz-in').oninput = () => err('');
    $('qz-cancel').onclick = pick;
    $('qz-go').onclick = () => {
      const t = $('qz-in').value.trim();
      if (!t) return err('お題を入れてね');
      topicText = t; $('qz-go').disabled = true;
      const done = (r) => { if (view !== 'topic') return; $('qz-go').disabled = false; if (r.error) err(r.error); else if (!o.cpu) request(r); };
      if (o.cpu) sock.emit('quiz_cpu', { topic: t }, done);
      else sock.emit('quiz_invite', { to: o.userId, topic: t }, done);
    };
  }

  // ---------- 申し込んで返事を待つ ----------
  function request(r) {
    clearAll(); view = 'req'; inv = { id: r.inviteId };
    render(`<section class="card pz-making">${vs(meInfo(), opp)}
      <h2>${esc(opp.nickname)}さんに申し込みました</h2><div class="qz-topicbox"><small>お題</small><b>${esc(r.topic)}</b></div>
      <p class="sub" id="qz-rs">返事を待っています…（30秒で自動で取り消し）</p><div class="pz-dots"><i></i><i></i><i></i></div>
      <button type="button" class="btn ghost-s qz-wide" id="qz-cx">取り消す</button></section>`);
    $('qz-cx').onclick = () => { sock.emit('quiz_cancel', { inviteId: inv.id }); inv = null; toast('申し込みを取り消しました'); pick(); };
  }
  function inviteEnd(e) {
    if (recv && recv.inviteId === e.inviteId) { closeRecv(); if (e.reason === 'timeout' || e.reason === 'canceled') toast('申し込みが取り消されました'); return; }
    if (!inv || inv.id !== e.inviteId || view !== 'req') return;
    inv = null;
    if (e.reason === 'accepted') return;
    const msg = { declined: 'いまは無理みたい', timeout: '返事がなかったので、取り消しました', busy: 'あいてはいまほかの対戦中です', canceled: '申し込みが取り消されました' }[e.reason] || '申し込みが取り消されました';
    const el = $('qz-rs'); if (el) { el.textContent = msg; el.className = 'sub qz-ng'; }
    const d = v().querySelector('.pz-dots'); if (d) d.remove();
    const b = $('qz-cx'); if (b) { b.textContent = 'ほかの人をえらぶ'; b.onclick = pick; }
  }

  // ---------- 申し込みが届いた ----------
  function invited(e) {
    if (M || view === 'make') return; // 試合中は出さない（サーバーでも止めている）
    recv = e;
    drawAv($('qz-rv-av'), e.from.avatar);
    $('qz-rv-t').innerHTML = `${esc(e.from.nickname)}さんから<br>クイズ対戦の申し込み`;
    $('qz-rv-topic').textContent = e.topic;
    const until = Date.now() + e.ms;
    const left = () => { $('qz-rv-left').textContent = `ことわっても、相手には「いまは無理みたい」とだけ出ます（あと${Math.max(0, Math.ceil((until - Date.now()) / 1000))}秒）`; };
    left(); clearInterval(recvT); recvT = setInterval(left, 1000);
    $('qz-rv-ok').disabled = false;
    $('qz-recv').hidden = false;
    SFX.buzz();
  }
  function closeRecv() { recv = null; clearInterval(recvT); $('qz-recv').hidden = true; }
  $('qz-rv-no').onclick = () => { if (recv) sock.emit('quiz_reply', { inviteId: recv.inviteId, ok: false }, () => {}); closeRecv(); toast('ことわりました'); };
  $('qz-rv-ok').onclick = () => {
    if (!recv) return;
    const e = recv; $('qz-rv-ok').disabled = true;
    sock.emit('quiz_reply', { inviteId: e.inviteId, ok: true }, (r) => { closeRecv(); if (r.error) toast(r.error); });
  };

  // ---------- 問題づくり（サーバーで AI がつくる） ----------
  function making(e) {
    clearAll(); view = 'make'; open();
    $('qz-recv').hidden = true; inv = null;
    const meP = e.players.find((p) => p.userId === me.userId) || meInfo();
    const op = e.players.find((p) => p !== meP);
    opp = op;
    render(`<section class="card pz-making"><h2>AIが問題をつくっています</h2>
      ${vs(meP, op)}
      <div class="qz-topicbox"><small>お題（${e.topicBy === me.userId ? 'あなたがきめました' : esc(op.nickname) + 'さんがきめました'}）</small><b>${esc(e.topic)}</b></div>
      <div class="pz-dots"><i></i><i></i><i></i></div><p class="sub" id="qz-ls">お題をチェック中…</p></section>`);
    [['AIが問題をつくっています…', 900], ['答えが1つだけか確認中…', 2600]].forEach(([t, ms]) => later(() => { const el = $('qz-ls'); if (el) el.textContent = t; }, ms));
  }
  function abort(e) {
    clearAll(); M = null; view = 'abort'; open();
    render(`<section class="card pz-making"><h2>対戦をはじめられませんでした</h2><p class="sub">${esc(e.message)}</p>
      <button type="button" class="btn qz-wide" id="qz-again">お題をきめなおす</button>
      <button type="button" class="btn ghost-s pz-cancel" id="qz-home">自習室にもどる</button></section>`);
    $('qz-again').onclick = () => (opp && !opp.cpu ? pick() : topic(opp || { userId: 0, nickname: 'CPU', cpu: true }));
    $('qz-home').onclick = backToRoom;
  }

  // ---------- カットイン → 3・2・1・スタート ----------
  function start(e) {
    const meP = e.players.find((p) => p.userId === me.userId) || meInfo();
    const op = e.players.find((p) => p !== meP);
    clearAll(); opp = op;
    M = { id: e.matchId, topic: e.topic, me: meP, op, win: e.win, sample: e.sample, scores: {}, qi: -1, st: null, rep: new Set() };
    M.scores[meP.userId] = 0; M.scores[op.userId] = 0;
    view = 'make';
    const ls = $('qz-ls'); if (ls) ls.textContent = 'まもなく開始…';
    later(intro, 600);
  }
  function intro() {
    view = 'intro';
    render(`<section class="qz-stage" aria-label="対戦の前">
      <div class="ci ci-l"><div class="ci-in">${cv(M.me, 240)}<div class="ci-tx"><small>${esc(M.me.nickname)}</small><b>あなた</b></div></div></div>
      <div class="ci ci-r"><div class="ci-in"><div class="ci-tx"><small>${M.op.cpu ? '練習' : '同じ部屋'}</small><b>${esc(M.op.nickname)}</b></div>${cv(M.op, 240)}</div></div>
      <div class="ci-vs">VS</div>
    </section>
    <section class="card qz-intro"><p class="qz-il">${esc(M.topic)}で勝負！</p><p class="small">先に${M.win}点とったほうが勝ち${M.sample ? '（いまはAIにつながっていないので、サンプルの問題です）' : ''}</p>
      <div class="qz-cd" id="qz-cd" aria-live="assertive"></div></section>`);
    const st = v().querySelector('.qz-stage');
    const cd = (t, cls) => { const el = $('qz-cd'); if (!el) return; el.textContent = t; el.className = 'qz-cd'; void el.offsetWidth; if (cls) el.classList.add(...cls); };
    SFX.whoosh(); later(() => st.classList.add('l'), 0);
    later(() => { st.classList.add('r'); SFX.whoosh(); }, 450);
    later(() => { st.classList.add('vs'); SFX.intro(); }, 950);
    later(() => cd('じゅんびはいい？'), 1900);
    [['3', 2700], ['2', 3500], ['1', 4300]].forEach(([t, ms]) => later(() => { cd(t, ['pop']); SFX.tick(); }, ms));
    later(() => { cd('スタート！', ['pop', 'go']); SFX.go(); }, 5100);
  }

  // ---------- 早おし ----------
  const nm = (uid) => (uid === M.me.userId ? 'あなた' : M.op.nickname);
  function head() {
    const s1 = M.scores[M.me.userId], s2 = M.scores[M.op.userId], pct = (s) => Math.min(100, (s / M.win) * 100);
    return `<div class="qz-score"><div class="qz-sc me">${cv(M.me, 88)}<div><small>あなた</small><b>${s1}</b><span class="qz-pb"><i style="width:${pct(s1)}%"></i></span></div></div>
      <div class="qz-no">第${M.qi + 1}問<br>${M.win}点で勝ち</div>
      <div class="qz-sc r">${cv(M.op, 88)}<div><small>${esc(M.op.nickname)}</small><b>${s2}</b><span class="qz-pb"><i style="width:${pct(s2)}%"></i></span></div></div></div>`;
  }
  function status(t, c) { const e = $('qz-ss'); if (e) { e.textContent = t; e.className = 'pz-status ' + (c || ''); } }
  function text() {
    const e = $('qz-qt'); if (!e || !M.st) return;
    const t = M.st.text;
    e.innerHTML = esc(t.slice(0, M.st.shown)) + (M.st.shown < t.length ? '<span class="qz-cur"></span>' : '');
  }
  // 時間のバー：いまから ms で 0 になる
  function bar(ms) {
    clearInterval(M.barT);
    const end = Date.now() + ms, el = () => $('qz-tb');
    const draw = () => { const e = el(); if (!e) return clearInterval(M.barT); e.style.width = Math.max(0, (end - Date.now()) / ms) * 100 + '%'; };
    draw(); M.barT = setInterval(draw, 100);
  }
  const stopBar = () => clearInterval(M.barT);
  function buzzBtn(on, label) {
    $('qz-area').innerHTML = `<button type="button" class="qz-buzz" id="qz-bz" ${on ? '' : 'disabled'}>${label || 'おす！'}</button>`;
    $('qz-bz').onclick = () => { if (!M.st || M.st.sent) return; M.st.sent = true; $('qz-bz').disabled = true; sock.emit('quiz_buzz', { matchId: M.id, qi: M.qi }); };
  }
  function question(e) {
    if (!M || e.matchId !== M.id) return;
    clearAll(); view = 'q'; M.qi = e.qi;
    M.st = { text: e.text, shown: 0, typing: false, sent: false };
    render(`${head()}<div class="qz-q"><div><span class="pz-tag">お題</span><span class="pz-tag sub">${esc(M.topic)}</span></div>
      <p class="pz-qtext" id="qz-qt"><span class="qz-qn pop">第${e.qi + 1}問</span></p><div class="pz-tbar"><div id="qz-tb"></div></div></div>
      <p class="pz-status" id="qz-ss" aria-live="polite"></p><div id="qz-area"></div>`);
    buzzBtn(false); SFX.q();
    later(() => {
      if (!M || M.qi !== e.qi) return;
      M.st.typing = true; $('qz-bz') && ($('qz-bz').disabled = false); text(); bar(e.ms);
      M.typeT = setInterval(() => { if (M.st.typing && M.st.shown < M.st.text.length) { M.st.shown++; text(); } }, reduceMotion ? 40 : 110);
    }, e.openIn);
  }
  function buzzed(e) {
    if (!M || e.matchId !== M.id || e.qi !== M.qi) return;
    M.st.typing = false; stopBar(); SFX.buzz();
    if (e.by === M.me.userId) { status('あなたがおした！ 1文字ずつえらんでね'); return; } // 文字パネルは quiz_panel で届く
    status(`${M.op.nickname}がおした！`);
    $('qz-area').innerHTML = `<div class="qz-slots qz-op" id="qz-ops">${Array.from({ length: e.len }, () => '<span></span>').join('')}</div><button type="button" class="qz-buzz" disabled>あいてが答えています</button>`;
  }
  function progress(e) {
    if (!M || e.matchId !== M.id || e.qi !== M.qi) return;
    const box = $('qz-ops'); if (!box) return;
    box.querySelectorAll('span').forEach((s, k) => { s.className = k < e.pos ? 'f' : k === e.pos ? 'cur' : ''; s.textContent = k < e.pos ? '●' : ''; });
  }
  function panel(e) {
    if (!M || e.matchId !== M.id || e.qi !== M.qi) return;
    const filled = [...e.filled];
    $('qz-area').innerHTML = `<div class="qz-slots">${Array.from({ length: e.len }, (_, k) => `<span class="${k < e.pos ? 'f' : k === e.pos ? 'cur' : ''}">${k < e.pos ? esc(filled[k]) : ''}</span>`).join('')}</div>
      <div class="qz-panels">${e.choices.map((c) => `<button type="button" data-c="${esc(c)}">${esc(c)}</button>`).join('')}</div>
      <div class="pz-tbar"><div class="qz-lim" style="animation-duration:${e.ms}ms"></div></div>`;
    $('qz-area').querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => {
      $('qz-area').querySelectorAll('[data-c]').forEach((x) => (x.disabled = true));
      b.classList.add('on'); SFX.key();
      M.st.last = b;
      sock.emit('quiz_char', { matchId: M.id, qi: M.qi, pos: e.pos, ch: b.dataset.c });
    }));
  }
  function missed(e) {
    if (!M || e.matchId !== M.id || e.qi !== M.qi) return;
    SFX.ng();
    if (e.by === M.me.userId) {
      if (M.st.last) { M.st.last.classList.remove('on'); M.st.last.classList.add('ng'); }
      $('qz-area').querySelectorAll('[data-c]').forEach((x) => (x.disabled = true));
      status(e.reason === 'time' ? '時間切れ…' : `ざんねん！「${e.ch}」じゃない`, 'ng');
    } else status(`${M.op.nickname}はまちがえた！`, 'ok');
  }
  function chance(e) {
    if (!M || e.matchId !== M.id || e.qi !== M.qi) return;
    M.st.shown = M.st.text.length; M.st.typing = false; text(); bar(e.ms); // バーは満タンから
    if (e.to === M.me.userId) { M.st.sent = false; status('あいてはまちがえた！ あなたのチャンス', 'ok'); buzzBtn(true); }
    else { status('あいてに答えるチャンス'); buzzBtn(false, 'あいての番'); }
  }
  function celebrate(who) {
    const card = v().querySelector('.qz-q'); if (!card) return;
    const mine = who === M.me.userId;
    const ov = document.createElement('div'); ov.className = 'qz-ok ' + (mine ? 'me' : 'op');
    ov.innerHTML = `<span class="ring"></span><b>${mine ? '正解！' : esc(M.op.nickname) + 'が正解'}</b>`; card.appendChild(ov);
    setTimeout(() => ov.classList.add('out'), 1500); setTimeout(() => ov.remove(), 1900);
    // +10 が点数へ飛んでいく
    const sc = v().querySelectorAll('.qz-sc b')[mine ? 0 : 1];
    if (sc && !reduceMotion) {
      const r1 = card.getBoundingClientRect(), r2 = sc.getBoundingClientRect();
      const f = document.createElement('div'); f.className = 'qz-fly' + (mine ? ' me' : ''); f.textContent = '+10';
      f.style.left = r1.left + r1.width / 2 + 'px'; f.style.top = r1.top + r1.height / 2 + 'px';
      f.style.setProperty('--dx', r2.left + r2.width / 2 - r1.left - r1.width / 2 + 'px'); f.style.setProperty('--dy', r2.top + r2.height / 2 - r1.top - r1.height / 2 + 'px');
      document.body.appendChild(f);
      setTimeout(() => { f.remove(); sc.classList.remove('bump'); void sc.offsetWidth; sc.classList.add('bump'); }, 700);
    }
    if (!mine || reduceMotion) return;
    const cf = document.createElement('div'); cf.className = 'pz-confetti'; // 紙ふぶき（パズル完成と同じ部品）
    const C = ['#FF6B35', '#00A86B', '#FFC94D', '#5B8DEF', '#FF7FA8'];
    cf.innerHTML = Array.from({ length: 36 }, (_, i) => `<i style="left:${Math.random() * 100}%;background:${C[i % 5]};animation-delay:${Math.random() * 0.4}s;animation-duration:${1.6 + Math.random()}s"></i>`).join('');
    document.body.appendChild(cf); setTimeout(() => cf.remove(), 3000);
  }
  function reveal(e) {
    if (!M || e.matchId !== M.id || e.qi !== M.qi) return;
    clearInterval(M.typeT); stopBar();
    M.st.shown = M.st.text.length; M.st.typing = false; text();
    M.scores = e.scores; M.lastQ = { id: e.questionId, text: M.st.text };
    const s1 = M.scores[M.me.userId], s2 = M.scores[M.op.userId];
    const bs = v().querySelectorAll('.qz-sc b'), pb = v().querySelectorAll('.qz-pb i');
    bs[0].textContent = s1; bs[1].textContent = s2;
    pb[0].style.width = Math.min(100, (s1 / M.win) * 100) + '%'; pb[1].style.width = Math.min(100, (s2 / M.win) * 100) + '%';
    if (e.who != null) { SFX.ok(); celebrate(e.who); }
    status(e.who === M.me.userId ? '正解！ +10' : e.who != null ? `${M.op.nickname}が正解 +10` : 'だれも正解できなかった', e.who === M.me.userId ? 'ok' : '');
    if (s1 >= M.win) status(`${M.win}点！ あなたの勝ち`, 'ok'); else if (s2 >= M.win) status(`${M.win}点！ ${M.op.nickname}の勝ち`);
    const until = Date.now() + e.nextMs;
    $('qz-area').innerHTML = `<div class="qz-ans"><b>答え：${esc(e.answer)}</b>${e.explanation ? '<br>' + esc(e.explanation) : ''}</div>
      <div class="qz-row"><button type="button" class="qz-rep" id="qz-rp" aria-pressed="false">この問題おかしい</button><button type="button" class="btn" id="qz-nx"></button></div>
      <p class="small qz-c" id="qz-wait"></p>`;
    const label = () => { const b = $('qz-nx'); if (!b || b.disabled) return; b.textContent = `${e.over ? '結果を見る' : '次の問題'}（${Math.max(0, Math.ceil((until - Date.now()) / 1000))}）`; };
    label(); const lt = setInterval(() => (!$('qz-nx') ? clearInterval(lt) : label()), 500); timers.push(lt);
    $('qz-rp').onclick = () => report(e.questionId, M.st.text, $('qz-rp'));
    $('qz-nx').onclick = () => {
      $('qz-nx').disabled = true; $('qz-nx').textContent = 'あいてを待っています…';
      sock.emit('quiz_ready', { matchId: M.id, qi: M.qi });
    };
  }
  function oppReady(e) {
    if (!M || e.matchId !== M.id || e.qi !== M.qi) return;
    const w = $('qz-wait'); if (w) w.textContent = `${M.op.nickname}は「次へ」をおしました`;
  }

  // ---------- この問題おかしい ----------
  let repFor = null;
  function report(questionId, qtext, btn) {
    if (btn.getAttribute('aria-pressed') === 'true') return toast('この問題はもう報告しました');
    repFor = { questionId, btn };
    $('qz-rep-q').textContent = 'Q. ' + qtext;
    $('qz-rep-opts').innerHTML = REASONS.map((r, k) => `<label><input type="radio" name="qz-rr" value="${k + 1}"> ${esc(r)}</label>`).join('');
    $('qz-rep-send').disabled = true; $('qz-rep').hidden = false;
  }
  $('qz-rep-opts').onchange = () => ($('qz-rep-send').disabled = false);
  $('qz-rep-no').onclick = () => ($('qz-rep').hidden = true);
  $('qz-rep-send').onclick = () => {
    const r = document.querySelector('#qz-rep-opts input:checked'); if (!r || !repFor) return;
    const f = repFor; $('qz-rep').hidden = true;
    sock.emit('quiz_report', { questionId: f.questionId, reason: Number(r.value) }, (res) => {
      if (res.error) return toast(res.error);
      f.btn.textContent = '報告ずみ'; f.btn.setAttribute('aria-pressed', 'true');
      toast(res.stop ? '報告ありがとう。おかしい問題が多いので、この問題のあとで試合を終わります' : '報告ありがとう。運営が確認して直します');
    });
  };

  // ---------- 結果 ----------
  function ended(e) {
    if (!M || e.matchId !== M.id) return;
    clearAll(); view = 'res';
    const m = M; M = null;
    setTimeout(() => (e.result === 'win' ? SFX.win() : e.result === 'lose' ? SFX.lose() : SFX.go()), 200);
    const s1 = e.scores[m.me.userId], s2 = e.scores[m.op.userId];
    const note = { win: `${m.win}点先取`, out: '問題がなくなったので、点数で決着', leave: e.result === 'win' ? 'あいてが対戦をぬけました' : 'とちゅうで対戦をぬけました', report: 'おかしい問題が多かったので、ここで終わり' }[e.reason];
    const big = { win: 'かち！', lose: 'まけ…', draw: 'ひきわけ', stopped: 'おしまい' }[e.result];
    render(`<section class="card qz-res"><p class="sub qz-c">${esc(note)}</p><div class="big ${e.result === 'win' ? 'win' : ''}">${big}</div>
      <div class="qz-vs"><div class="p">${cv(m.me, 144)}あなた<b class="qz-fin">${s1}</b></div><span class="vs">-</span><div class="p">${cv(m.op, 144)}${esc(m.op.nickname)}<b class="qz-fin">${s2}</b></div></div>
      ${e.ticket ? `<div class="qz-reward"><i>+1</i><span>${e.result === 'win' ? 'しょうりボーナス' : '参加ボーナス'}：きせかえチケット（1日1枚まで）</span></div>` : e.ticketNote ? `<p class="small">${esc(e.ticketNote)}</p>` : ''}</section>
    ${e.log.length ? `<section class="card"><span class="pz-l">ふりかえり</span>
      <ul class="qz-rv">${e.log.map((l, k) => `<li><span class="mk ${l.who === m.me.userId ? 'o' : 'x'}">${l.who === m.me.userId ? '○' : '×'}</span><div><div class="q">${esc(l.question)}</div><div class="a">答え：${esc(l.answer)}${l.who != null && l.who !== m.me.userId ? `（${esc(m.op.nickname)}が正解）` : ''}</div></div><button type="button" class="qz-rep sm" data-i="${k}" aria-pressed="${l.reported}">${l.reported ? '報告ずみ' : 'おかしい'}</button></li>`).join('')}</ul></section>` : ''}
    <button type="button" class="btn qz-wide" id="qz-again">${m.op.cpu ? 'もう1回' : 'もう1回さそう'}</button>
    <button type="button" class="btn ghost-s pz-cancel" id="qz-home">自習室にもどる</button>`);
    v().querySelectorAll('.qz-rv [data-i]').forEach((b) => (b.onclick = () => { const l = e.log[Number(b.dataset.i)]; report(l.questionId, l.question, b); }));
    $('qz-again').onclick = () => topic(m.op);
    $('qz-home').onclick = backToRoom;
  }

  // ---------- つなぐ ----------
  function bind(s) {
    sock = s;
    s.on('connect', () => s.emit('quiz_sync', { matchId: M ? M.id : null })); // ページを開きなおしたら、前の試合は終わりにする
    if (s.connected) s.emit('quiz_sync', { matchId: null });
    s.on('quiz_invite', invited);
    s.on('quiz_invite_end', inviteEnd);
    s.on('quiz_making', making);
    s.on('quiz_abort', abort);
    s.on('quiz_start', start);
    s.on('quiz_q', question);
    s.on('quiz_buzzed', buzzed);
    s.on('quiz_panel', panel);
    s.on('quiz_progress', progress);
    s.on('quiz_miss', missed);
    s.on('quiz_chance', chance);
    s.on('quiz_reveal', reveal);
    s.on('quiz_ready', oppReady);
    s.on('quiz_end', ended);
  }
  $('to-quiz').onclick = () => { if (!sock || currentRoom == null) return toast('部屋に入ってから遊べます'); pick(); };
  $('act-quiz').onclick = () => { const t = actTarget; $('act').hidden = true; topic({ userId: t.userId, nickname: t.name, avatar: (roomMembers.find((m) => m.userId === t.userId) || {}).avatar || null, cpu: false }); };
  $('qz-back').onclick = () => {
    if (view === 'req' && inv) { sock.emit('quiz_cancel', { inviteId: inv.id }); inv = null; }
    clearAll(); view = 'none'; backToRoom();
  };
  $('qz-snd').onclick = () => { SFX.toggle(); sndLbl(); };
  sndLbl();
  return { bind, open: pick };
})();
window.Quiz = Quiz;
