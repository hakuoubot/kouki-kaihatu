// ホームの自分のアバター（陣取りマップのかわりに置いている）
// その場で左右にゆれる・まばたき・ときどき表情が変わる（一定時間ごと）。タップすると手をふって笑う。
// 使い方: HomeAvatar.start()（部屋一覧を開いたとき）。画面を離れると自動で止まる
window.HomeAvatar = (function () {
  const $ = (id) => document.getElementById(id);
  const reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  // 表情のならび（秒数がたつと次へ。とも 12/13: 変化が速いので前の2倍に）。mouth / eyeShape は chara.js の名前
  const MOODS = [
    { sec: 12, say: '今日もいっしょにがんばろう！' },
    { sec: 7, mouth: 'wide', eyes: 'smile', hop: true, say: 'ふふっ、いい感じ！' },
    { sec: 10, say: 'どの部屋で勉強する？' },
    { sec: 6, mouth: 'o', say: 'あっ、もうすぐみんなで勉強タイムだよ！', ev: true },
    { sec: 10, mouth: 'smile', eyes: 'smile', say: 'のんびりいこう〜' },
    { sec: 7, mouth: 'wavy', sleepy: true, say: 'ふあ…ちょっとねむい…' },
    { sec: 6, mouth: 'grin', wave: true, say: 'よし、やるぞー！' },
  ];
  let cv, c, W = 0, H = 0, dpr = 1, running = false, last = 0;
  const st = { t: 0, blinkT: 2, blink: 0, mood: 0, moodT: MOODS[0].sec, tap: 0 };

  function fit() {
    dpr = Math.min(2, window.devicePixelRatio || 1); W = cv.clientWidth; H = cv.clientHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  }
  function setMood(i) {
    // 21時の勉強タイムのセリフは、近いとき（30分前〜開催中）だけ
    const ph = window.EventTime && EventTime.phase();
    if (MOODS[i].ev && !ph) i = (i + 1) % MOODS.length;
    st.mood = i; st.moodT = MOODS[i].sec;
    if (MOODS[i].ev && ph === 'live') { $('ha-say').textContent = 'いまみんなで勉強タイム中！ いっしょに行こう'; return; }
    $('ha-say').textContent = MOODS[i].say;
  }
  function draw(dt) {
    if (cv.clientWidth !== W || cv.clientHeight !== H) fit();
    st.t += dt; st.blinkT -= dt; st.moodT -= dt;
    if (st.tap > 0) st.tap -= dt;
    if (st.moodT <= 0) setMood((st.mood + 1) % MOODS.length);
    const m = st.tap > 0 ? { mouth: 'wide', eyes: 'smile', hop: true, wave: true } : MOODS[st.mood];
    if (st.blinkT < 0) { st.blink = 0.14; st.blinkT = 2 + Math.random() * 2.5; }
    if (st.blink > 0) st.blink -= dt;
    const t = reduceMotion ? 0 : st.t;
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    const sc = Math.min(3.4, (H - 24) / 96);
    const rock = Math.sin(t * 1.6) * 0.08; // その場で左右にゆれる（足もとを中心にかたむく。位置は動かさない）
    const hop = m.hop && !reduceMotion ? -Math.abs(Math.sin(t * 7)) * 6 * sc : 0;
    const x = W / 2, y = H - 12;
    c.fillStyle = 'rgba(60,35,15,.13)'; c.beginPath(); c.ellipse(x, y, 20 * sc * (1 + hop / (40 * sc)), 5 * sc, 0, 0, 7); c.fill();
    let ch = Object.assign({}, me.avatar || Chara.DEFAULT);
    if (m.mouth) ch.mouth = m.mouth;
    if (m.eyes) ch.eyeShape = m.eyes;
    const p = Chara.pose('stand', t, { blink: st.blink > 0 || (m.sleepy && Math.sin(t * 3) > -0.2), greet: !!m.wave && !reduceMotion });
    p.headRot += Math.sin(t * 1.6 - 0.5) * 0.05; // 頭は少しおくれてゆれる
    if (m.sleepy) p.headRot = 0.18 + Math.sin(t * 1.5) * 0.05;
    c.save(); c.translate(x, y + hop); c.rotate(rock); c.scale(sc, sc);
    Chara.drawChar(c, p, ch);
    c.restore();
  }
  function frame(ts) {
    if (!running) return;
    if ($('scr-lobby').hidden) { running = false; return; }
    const dt = Math.min(0.05, (ts - last) / 1000 || 0); last = ts;
    draw(dt); requestAnimationFrame(frame);
  }
  function start() {
    cv = cv || $('ha-canvas'); c = c || cv.getContext('2d');
    $('ha-name').textContent = me.nickname;
    if (!running) { running = true; last = performance.now(); fit(); setMood(st.mood); requestAnimationFrame(frame); }
  }
  function tap() { st.tap = 2.2; $('ha-say').textContent = 'わーい！ よろしくね！'; st.moodT = Math.max(st.moodT, 2.4); }
  $('ha-canvas').addEventListener('click', tap);
  $('ha-canvas').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tap(); } });
  return { start };
})();
