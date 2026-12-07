// みんなでパズル（app.js の $, api, show, toast, esc, me, openLobby を使う。絵は puzzle-pics.js）
// ピースをえらんで1問正解すると、そのピースが開く。友だちと協力して、またはひとりで、1枚の絵を完成させる
const Puzzle = (function () {
  const COLORS = ['#00A86B', '#FF6B35', '#3B82F6', '#A855F7', '#E5484D', '#D4A017'];
  const SIZE_INFO = { 16: ['さくっと', 'ひとりで約15分'], 100: ['じっくり', '数日かけて'], 300: ['大作', '1〜2週間'], 1000: ['超大作', '長期戦'] };
  let list = null, cur = null, zoom = 100, q = null, qTimer = null, reloadT = null;
  const view = () => $('pz-view');
  const reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- 一覧 ----------
  async function open() {
    show('puzzle'); cur = null; $('pz-back').hidden = false;
    view().innerHTML = '<p class="small">読みこみ中…</p>';
    try { list = await api('/puzzles'); } catch (e) { return toast(e.message); }
    setBadge(list.invites.length);
    const prog = (p) => `<span class="pz-bar"><i style="width:${(p.opened / p.pieceCount) * 100}%"></i></span>`;
    const left = (p) => { if (!p.deadlineAt || p.status !== 'playing') return ''; const h = Math.max(0, Math.round((new Date(p.deadlineAt) - Date.now()) / 3600000));
      return `<span class="pz-tag warn">のこり${h >= 24 ? Math.floor(h / 24) + '日' : h + '時間'}</span>`; };
    const card = (p, extra) => `<div class="pz-item">
      <div class="pz-mys" aria-hidden="true">${p.pictureKey ? pic(p.pictureKey) : '?'}</div>
      <div class="pz-body">
        <div>${p.solo ? '<span class="pz-tag sub">ひとりで</span>' : `<span class="pz-tag">友だち${p.members}人</span>`}<span class="pz-tag sub">${p.pieceCount}ピース</span>${left(p)}</div>
        <b>${p.pictureName ? '「' + esc(p.pictureName) + '」' : 'なんの絵かは、完成までひみつ'}</b>
        <span class="small">お題：${esc(p.topic)}${p.solo ? '' : `（${p.mine ? 'あなた' : esc(p.owner) + 'さん'}が決めました）`}</span>
        ${extra || ''}
      </div></div>`;
    view().innerHTML = `
      <h1 class="pz-h1">みんなでパズル</h1>
      <p class="small">ピースをえらんで1問正解すると、そのピースが開きます。友だちと協力して、またはひとりで、1枚の絵を完成させよう。</p>
      ${list.invites.length ? `<h2>さそわれています</h2>${list.invites.map((p) => card(p, `<span class="small">${esc(p.owner)}さんから</span>
        <div class="act-row"><button class="btn ghost-s" type="button" data-dec="${p.puzzleId}">ことわる</button><button class="btn" type="button" data-join="${p.puzzleId}">参加する</button></div>`)).join('')}` : ''}
      <h2>とちゅうのパズル</h2>
      ${list.playing.length ? list.playing.map((p) => `<button type="button" class="pz-open" data-open="${p.puzzleId}">${card(p, `${prog(p)}<span class="small">${p.opened} / ${p.pieceCount} ピース・あなたは${p.myOpened}こ</span>`)}</button>`).join('')
        : '<p class="small">まだありません。下からはじめよう。</p>'}
      <h2>新しくはじめる</h2>
      <div class="pz-new">
        <button type="button" class="btn sub" id="pz-solo">ひとりでパズル</button>
        <button type="button" class="btn" id="pz-friends">友だちとパズル</button>
      </div>
      <p class="small">絵はランダムで、完成するまで何の絵かはひみつです。完成すると、参加した全員にチケットが1枚もらえます。</p>
      ${list.finished.length ? `<h2>完成・終わったパズル</h2>${list.finished.map((p) => `<button type="button" class="pz-open" data-open="${p.puzzleId}">${card(p,
        `<span class="small">${p.status === 'done' ? '完成！' : `期限ぎれ（${p.opened} / ${p.pieceCount}）`}</span>`)}</button>`).join('')}` : ''}`;
    view().querySelectorAll('[data-open]').forEach((b) => (b.onclick = () => board(Number(b.dataset.open))));
    view().querySelectorAll('[data-join]').forEach((b) => (b.onclick = async () => {
      try { await api(`/puzzles/${b.dataset.join}/join`, {}); board(Number(b.dataset.join)); } catch (e) { toast(e.message); } }));
    view().querySelectorAll('[data-dec]').forEach((b) => (b.onclick = async () => {
      try { await api(`/puzzles/${b.dataset.dec}/decline`, {}); toast('ことわりました'); open(); } catch (e) { toast(e.message); } }));
    $('pz-solo').onclick = () => setup(true);
    $('pz-friends').onclick = () => setup(false);
  }

  // ---------- はじめる（お題・ピース数・さそう友だち） ----------
  function setup(solo) {
    $('pz-back').hidden = true; cur = null;
    view().innerHTML = `
      <h1 class="pz-h1">${solo ? 'ひとりでパズル' : '友だちとパズル'}</h1>
      <section class="card">
        <label class="pz-l" for="pz-topic">お題を1つ入れてね</label>
        <input id="pz-topic" maxlength="20" autocomplete="off" placeholder="例：英単語、日本史（鎌倉時代）">
        <div class="pz-chips">${list.sampleTopics.map((t) => `<button type="button" class="chip" data-t="${esc(t)}">${esc(t)}</button>`).join('')}</div>
        <p class="small">${list.aiReady ? 'お題から、AIがピースの数だけ問題をつくります。' : 'いまはAIにつながっていないので、サンプルの問題（英単語・日本史・化学・数学・古文単語）が出ます。'}</p>
      </section>
      <section class="card">
        <span class="pz-l">ピースの数（＝問題の数）</span>
        <div class="pz-sizes" id="pz-sizes">${list.sizes.map((n) => `<button type="button" data-n="${n}" aria-pressed="${n === 16}">
          <b>${n}ピース</b><small>${SIZE_INFO[n][0]}<br>${solo ? SIZE_INFO[n][1] : n === 16 ? '期限3日' : '期限なし'}</small></button>`).join('')}</div>
        <p class="small">大きいパズルは何日かに分けて、少しずつ進められます。</p>
      </section>
      ${solo ? '' : `<section class="card"><span class="pz-l">さそう友だち（${list.maxMembers - 1}人まで）</span>
        ${list.friends.length ? `<div class="pz-friends">${list.friends.map((f) => `<label><input type="checkbox" value="${f.userId}"> ${esc(f.nickname)}</label>`).join('')}</div>`
          : '<p class="small">まだ友だちがいません。「友だち」から申請してね。</p>'}</section>`}
      <button type="button" class="btn" id="pz-go">${solo ? 'このお題ではじめる' : 'このお題でさそう'}</button>
      <button type="button" class="btn ghost-s pz-cancel" id="pz-cancel">やめる</button>`;
    let size = 16;
    view().querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => ($('pz-topic').value = b.dataset.t)));
    view().querySelectorAll('#pz-sizes [data-n]').forEach((b) => (b.onclick = () => {
      size = Number(b.dataset.n); view().querySelectorAll('#pz-sizes [data-n]').forEach((x) => x.setAttribute('aria-pressed', x === b)); }));
    $('pz-cancel').onclick = open;
    $('pz-go').onclick = async () => {
      const topic = $('pz-topic').value.trim();
      if (!topic) return toast('お題を入れてね');
      const friendIds = [...view().querySelectorAll('.pz-friends input:checked')].map((x) => Number(x.value));
      if (!solo && friendIds.length > list.maxMembers - 1) return toast(`さそえるのは${list.maxMembers - 1}人までです`);
      view().innerHTML = `<section class="card pz-making"><h2>${list.aiReady ? 'AIが問題をつくっています' : '問題をよういしています'}</h2>
        <span class="pz-tag">お題</span><b>${esc(topic)}</b><div class="pz-dots"><i></i><i></i><i></i></div>
        <p class="small">${list.aiReady ? '少し時間がかかります（30秒くらい）' : ''}</p></section>`;
      try {
        const r = await api('/puzzles', { topic, size, solo, friendIds });
        if (!solo) toast('友だちにさそいを送りました');
        board(r.puzzleId);
      } catch (e) { toast(e.message); setup(solo); $('pz-topic').value = topic; }
    };
  }

  // ---------- ボード ----------
  async function board(id) {
    show('puzzle'); $('pz-back').hidden = true;
    try { cur = await api(`/puzzles/${id}`); } catch (e) { toast(e.message); return open(); }
    zoom = 100;
    render();
  }
  async function reload() {
    if (!cur || $('scr-puzzle').hidden) return;
    try { cur = await api(`/puzzles/${cur.puzzleId}`); } catch (e) { return; }
    if (cur.status === 'done' && !$('pz-done')) return render();
    if (!$('pz-bd') || !$('pz-mem')) return; // 一覧やさそいの画面のとき
    paintBoard(); paintMembers();
  }
  const colorOf = (uid) => { const i = cur.members.findIndex((m) => m.userId === uid); return COLORS[(i < 0 ? 0 : i) % COLORS.length]; };
  const nameOf = (uid) => (cur.members.find((m) => m.userId === uid) || {}).nickname || '';
  function render() {
    const p = cur, big = p.cols > 8;
    if (p.status === 'done') return renderDone();
    if (p.myStatus === 'invited') {
      view().innerHTML = `<section class="card"><h2>${esc(nameOf(p.ownerId))}さんからのさそい</h2><p>お題：${esc(p.topic)}・${p.pieceCount}ピース</p>
        <div class="act-row"><button class="btn ghost-s" type="button" id="pz-dec">ことわる</button><button class="btn" type="button" id="pz-join">参加する</button></div></section>`;
      $('pz-join').onclick = async () => { try { await api(`/puzzles/${p.puzzleId}/join`, {}); board(p.puzzleId); } catch (e) { toast(e.message); } };
      $('pz-dec').onclick = async () => { try { await api(`/puzzles/${p.puzzleId}/decline`, {}); open(); } catch (e) { toast(e.message); } };
      return;
    }
    view().innerHTML = `
      <button type="button" class="backbtn" id="pz-tolist">‹ パズル一覧</button>
      <section class="card pz-headc">
        <p class="small"><span class="pz-tag">お題</span><b class="pz-topic">${esc(p.topic)}</b>${p.solo ? '' : `（${p.ownerId === me.userId ? 'あなた' : esc(nameOf(p.ownerId)) + 'さん'}が決めました）`}</p>
        ${p.status === 'expired' ? '<p class="pz-warn">期限がすぎました。ここまで開いたところで終わりです。</p>' : ''}
        ${p.sample ? '<p class="small">※ サンプルの問題が出ます（AIにつながっていないため）。</p>' : ''}
        <div class="pz-mem" id="pz-mem"></div>
        <div class="pz-prog"><span class="pz-bar multi" id="pz-pb"></span><b id="pz-pn"></b></div>
      </section>
      <section class="card pz-boardc">
        <div class="pz-zwrap" id="pz-zw"><svg class="pz-board" id="pz-bd" viewBox="0 0 320 320" role="img" aria-label="パズル（なんの絵かは完成までひみつ）"></svg></div>
        ${big ? `<div class="act-row"><button type="button" class="btn ghost-s" id="pz-zoom">拡大する</button><button type="button" class="btn" id="pz-auto">おまかせで1ピース</button></div>` : ''}
        <p class="small pz-hint">${p.status !== 'playing' ? '' : big ? '拡大してタップするか、「おまかせで1ピース」で開いていないピースをえらびます' : 'まだ開いていないピースをタップ'}</p>
      </section>
      ${!p.solo && p.ownerId !== me.userId && p.status === 'playing' ? '<button type="button" class="btn ghost-s pz-cancel" id="pz-leave">このパズルの参加をやめる</button>' : ''}`;
    $('pz-tolist').onclick = open;
    if (big) {
      $('pz-zoom').onclick = () => { zoom = zoom > 100 ? 100 : (p.cols > 20 ? 400 : 200); $('pz-bd').style.width = zoom + '%'; $('pz-zoom').textContent = zoom > 100 ? '全体を見る' : '拡大する'; };
      $('pz-auto').onclick = () => {
        const busy = new Set([...cur.opened.map((o) => o[0]), ...cur.locks.map((l) => l.pieceNo), ...cur.cools.map((c) => c.pieceNo)]);
        const free = []; for (let i = 0; i < cur.pieceCount; i++) if (!busy.has(i)) free.push(i);
        if (!free.length) return toast('いま選べるピースがありません');
        start(free[Math.floor(Math.random() * free.length)]);
      };
    }
    if ($('pz-leave')) $('pz-leave').onclick = async (e) => {
      const b = e.currentTarget;
      if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = '本当にやめる？（開けたピースはのこります）'; return; }
      try { await api(`/puzzles/${p.puzzleId}/leave`, {}); toast('参加をやめました'); open(); } catch (er) { toast(er.message); }
    };
    paintBoard(); paintMembers();
  }
  function paintMembers() {
    const p = cur, joined = p.members.filter((m) => m.status === 'joined');
    const lockers = new Set(p.locks.map((l) => l.userId));
    $('pz-mem').innerHTML = p.members.map((m) => `<span class="pz-m${m.status === 'invited' ? ' inv' : ''}"><i style="background:${colorOf(m.userId)}"></i>
      ${m.userId === me.userId ? 'あなた' : esc(m.nickname)}<b>${m.status === 'invited' ? 'さそい中' : m.opened + 'こ'}</b>${lockers.has(m.userId) && m.userId !== me.userId ? '<em>挑戦中</em>' : ''}</span>`).join('');
    $('pz-pb').innerHTML = joined.map((m) => `<i style="width:${(m.opened / p.pieceCount) * 100}%;background:${colorOf(m.userId)}"></i>`).join('');
    $('pz-pn').textContent = `${p.opened.length} / ${p.pieceCount}`;
  }
  function paintBoard() {
    const p = cur, w = 320 / p.cols, h = 320 / p.rows, m = Math.min(w, h), big = p.cols > 8;
    const opened = new Map(p.opened), locks = new Map(p.locks.map((l) => [l.pieceNo, l.userId])), cools = new Set(p.cools.map((c) => c.pieceNo));
    let s = `<g>${PuzzlePics.PIC[p.pictureKey] || ''}</g>`;
    for (let i = 0; i < p.pieceCount; i++) {
      const x = (i % p.cols) * w, y = Math.floor(i / p.cols) * h;
      if (opened.has(i)) { if (!big) s += `<circle cx="${x + w - m / 8}" cy="${y + m / 8}" r="${m / 16}" fill="${colorOf(opened.get(i))}" stroke="#fff" stroke-width="2"/>`; continue; }
      const lk = locks.get(i), cd = cools.has(i), playing = p.status === 'playing';
      const fill = lk ? (big ? colorOf(lk) : '#FFF1E8') : cd ? '#ECECEC' : '#E3F4EC';
      const cls = `pz-cv${playing ? '' : ' off'}${lk || cd ? ' busy' : ''}`;
      if (big) { s += `<rect class="${cls}" data-i="${i}" x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="#fff" stroke-width=".5"/>`; continue; }
      s += `<g class="${cls}" data-i="${i}" ${playing ? 'role="button" tabindex="0"' : ''} aria-label="ピース${i + 1}${lk ? '（' + esc(nameOf(lk)) + 'さんが挑戦中）' : ''}">
        <rect x="${x + 1.5}" y="${y + 1.5}" width="${w - 3}" height="${h - 3}" rx="${m / 8}" fill="${fill}" stroke="${lk ? colorOf(lk) : '#fff'}" stroke-width="${lk ? 3 : 2}"/>
        <text x="${x + w / 2}" y="${y + h / 2 + (lk ? -4 : m / 11)}" text-anchor="middle" font-size="${lk ? Math.min(13, m / 5) : Math.min(26, m / 3.4)}" font-weight="700" fill="${lk ? '#B4561F' : cd ? '#999' : '#00A86B'}">${lk ? esc(lk === me.userId ? 'あなた' : nameOf(lk)) : cd ? '⏳' : '?'}</text>
        ${lk ? `<text x="${x + w / 2}" y="${y + h / 2 + Math.min(14, m / 5)}" text-anchor="middle" font-size="${Math.min(11, m / 5.5)}" font-weight="700" fill="#B4561F">挑戦中…</text>` : ''}</g>`;
    }
    if (!big) for (let k = 1; k < p.cols; k++) s += `<line x1="${k * w}" y1="0" x2="${k * w}" y2="320" stroke="#fff" stroke-opacity=".35"/><line x1="0" y1="${k * h}" x2="320" y2="${k * h}" stroke="#fff" stroke-opacity=".35"/>`;
    const bd = $('pz-bd'); bd.innerHTML = s; bd.style.width = zoom + '%';
    if (p.status !== 'playing') return;
    bd.querySelectorAll('.pz-cv').forEach((g) => {
      const go = () => start(Number(g.dataset.i));
      g.onclick = go; g.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } };
    });
  }

  // ---------- 問題 ----------
  async function start(no) {
    if (q) return;
    let d;
    try { d = await api(`/puzzles/${cur.puzzleId}/start`, { pieceNo: no }); } catch (e) { toast(e.message); return reload(); }
    q = { ...d, done: false, picks: [] };
    $('pz-qno').textContent = `ピース${no + 1}`;
    $('pz-qtopic').textContent = d.topic;
    $('pz-qt').textContent = d.question;
    $('pz-qs').textContent = d.kind === 'panel' ? '1文字ずつえらんでね' : ''; $('pz-qs').className = 'pz-status';
    $('pz-q').hidden = false;
    const tb = $('pz-tb'); tb.style.transition = 'none'; tb.style.width = '100%';
    requestAnimationFrame(() => requestAnimationFrame(() => { tb.style.transition = `width ${d.limitSec}s linear`; tb.style.width = '0%'; }));
    clearTimeout(qTimer); qTimer = setTimeout(() => answer(null, true), d.limitSec * 1000);
    if (d.kind === 'choice') {
      $('pz-qa').innerHTML = `<div class="pz-choices">${d.choices.map((c, i) => `<button type="button" data-c="${i}">${esc(c)}</button>`).join('')}</div>`;
      $('pz-qa').querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => { b.classList.add('picked'); answer(d.choices[Number(b.dataset.c)]); }));
    } else drawPanels();
    $('pz-qx').onclick = () => close();
  }
  function drawPanels() {
    const pos = q.picks.length, n = q.panels.length;
    $('pz-qa').innerHTML = `<div class="pz-slots">${q.panels.map((_, k) => `<span class="${k < pos ? 'f' : k === pos ? 'cur' : ''}">${k < pos ? esc(q.picks[k]) : ''}</span>`).join('')}</div>
      ${pos < n ? `<div class="pz-panels">${q.panels[pos].map((c) => `<button type="button" data-p="${esc(c)}">${esc(c)}</button>`).join('')}</div>
      ${pos ? '<button type="button" class="btn ghost-s pz-undo" id="pz-undo">1文字もどす</button>' : ''}` : ''}`;
    $('pz-qa').querySelectorAll('[data-p]').forEach((b) => (b.onclick = () => {
      q.picks.push(b.dataset.p);
      if (q.picks.length === n) { drawPanels(); answer(q.picks.join('')); } else drawPanels();
    }));
    if ($('pz-undo')) $('pz-undo').onclick = () => { q.picks.pop(); drawPanels(); };
  }
  async function answer(given, timeout) {
    if (!q || q.done) return;
    q.done = true; clearTimeout(qTimer);
    const tb = $('pz-tb'); tb.style.width = getComputedStyle(tb).width; tb.style.transition = 'none';
    $('pz-qa').querySelectorAll('button').forEach((b) => (b.disabled = true));
    let r;
    try { r = await api(`/puzzles/${cur.puzzleId}/answer`, { pieceNo: q.pieceNo, questionId: q.questionId, answer: given ?? '', timeout: !!timeout }); }
    catch (e) { toast(e.message); return close(true); }
    if (q.kind === 'choice') $('pz-qa').querySelectorAll('[data-c]').forEach((b) => {
      const t = q.choices[Number(b.dataset.c)];
      if (t === r.answer) b.classList.add('ok'); else if (b.classList.contains('picked')) b.classList.add('ng');
    });
    $('pz-qs').className = 'pz-status ' + (r.ok ? 'ok' : 'ng');
    $('pz-qs').textContent = r.ok ? (r.opened ? '正解！ ピースが開いた！' : '正解！ ' + (r.note || '')) : timeout ? '時間切れ…' : 'ざんねん！';
    $('pz-qa').insertAdjacentHTML('beforeend', `<div class="pz-explain"><b>答え：${esc(r.answer)}</b>${r.explanation ? '<br>' + esc(r.explanation) : ''}</div>
      ${r.ok ? '' : '<p class="small">このピースは30秒だけ、あなたはえらべません。ほかのピースをどうぞ。</p>'}
      <button type="button" class="btn" id="pz-next">${r.done ? '完成した絵を見る！' : r.ok ? 'パズルにもどる' : 'ほかのピースをえらぶ'}</button>`);
    $('pz-next').onclick = () => close(true);
    $('pz-qx').onclick = () => close(true);
  }
  async function close(answered) {
    clearTimeout(qTimer);
    $('pz-q').hidden = true;
    const d = q; q = null;
    if (d && !answered && !d.done) { try { await api(`/puzzles/${cur.puzzleId}/cancel`, { pieceNo: d.pieceNo }); } catch (e) { /* 期限切れなど */ } }
    reload();
  }

  // ---------- 完成 ----------
  function renderDone() {
    const p = cur, joined = p.members.filter((m) => m.status === 'joined'), mx = Math.max(1, ...joined.map((m) => m.opened));
    view().innerHTML = `
      <button type="button" class="backbtn" id="pz-tolist">‹ パズル一覧</button>
      <section class="card pz-done" id="pz-done">
        <div class="pz-big">完成！</div>
        <p>「${esc(p.pictureName)}」でした！</p>
        <div class="pz-full">${pic(p.pictureKey)}</div>
        <p class="small">お題：${esc(p.topic)}・${p.pieceCount}ピース${p.solo ? '・ひとりで' : `・${joined.length}人で`}</p>
      </section>
      ${p.solo ? '' : `<section class="card"><h2>みんなが開けたピース</h2><div class="pz-cont">${joined.map((m) => `<div><span>${m.userId === me.userId ? 'あなた' : esc(m.nickname)}</span>
        <span class="b" style="width:${(m.opened / mx) * 100}%;background:${colorOf(m.userId)}"></span><em>${m.opened}こ</em></div>`).join('')}</div>
        <p class="small">たくさん開けた人だけが得をするのではなく、完成したら全員に同じごほうびが出ます。</p></section>`}
      <section class="card"><div class="pz-reward"><i>+1</i>チケット（参加した全員）</div></section>
      <button type="button" class="btn" id="pz-again">パズル一覧へ</button>`;
    $('pz-tolist').onclick = open; $('pz-again').onclick = open;
    if (!reduceMotion) confetti();
  }
  function confetti() {
    const c = document.createElement('div'); c.className = 'pz-confetti';
    c.innerHTML = Array.from({ length: 50 }, (_, k) => `<i style="left:${Math.random() * 100}%;background:${COLORS[k % COLORS.length]};animation-delay:${Math.random() * 1.2}s"></i>`).join('');
    document.body.append(c); setTimeout(() => c.remove(), 4000);
  }
  const pic = (k) => `<svg viewBox="0 0 320 320" aria-hidden="true">${PuzzlePics.PIC[k] || ''}</svg>`;

  // ---------- 知らせ（socket） ----------
  function update(u) {
    if (!cur || u.puzzleId !== cur.puzzleId || $('scr-puzzle').hidden) { if (u.done) refreshBadge(); return; }
    if (u.openedBy && u.openedBy !== me.nickname) toast(u.done ? `${u.openedBy}さんがさいごのピースを開けた！ 完成！` : `${u.openedBy}さんがピース${u.pieceNo + 1}を開けた！`);
    clearTimeout(reloadT); reloadT = setTimeout(reload, 250);
  }
  function invited(v) {
    toast(`${v.from}さんから、パズル（お題：${v.topic}・${v.pieceCount}ピース）のさそいが届きました。自習室のメニューから見られます`);
    refreshBadge();
    if (!$('scr-puzzle').hidden && !cur) open();
  }
  function setBadge(n) { const b = $('pz-badge'); b.hidden = !n; b.textContent = n; }
  async function refreshBadge() { try { const l = await api('/puzzles'); setBadge(l.invites.length); } catch (e) { /* ログイン前など */ } }

  // 自習室のメニューからだけ開く。もどるときは自習室へ
  $('to-puzzle').onclick = () => { $('room-menu').hidden = true; open(); };
  $('pz-back').onclick = () => { cur = null; backToRoom(); };
  return { open, update, invited, refreshBadge };
})();
window.Puzzle = Puzzle;
