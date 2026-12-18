// みんなでパズル（app.js の $, api, show, toast, esc, me, openLobby を使う。絵は puzzle-pics.js）
// ピースをえらんで1問正解すると、そのピースがボードにはまる。友だちと協力して、またはひとりで、1枚の絵を完成させる
const Puzzle = (function () {
  const COLORS = ['#00A86B', '#FF6B35', '#3B82F6', '#A855F7', '#E5484D', '#D4A017'];
  const SIZE_INFO = { 16: ['さくっと', 'ひとりで約15分'], 100: ['じっくり', '数日かけて'], 300: ['大作', '1〜2週間'], 1000: ['超大作', '長期戦'] };
  let list = null, cur = null, zoom = 100, q = null, qTimer = null, reloadT = null, starting = false;
  const view = () => $('pz-view');
  // 完成したときのチケット：はめたピース per こごとに1枚（1こもはめていなければ0）。max はサンプルの問題のときだけ
  const ticketsFor = (n, r) => (n > 0 ? Math.min(Math.ceil(n / r.per), r.max || Infinity) : 0);
  const reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- 一覧 ----------
  async function open() {
    show('puzzle'); cur = null; $('pz-back').hidden = false;
    view().innerHTML = '<p class="small">読みこみ中…</p>';
    try { list = await api('/puzzles'); } catch (e) { return toast(e.message); }
    setBadge(list.invites.length);
    const myTk = (p) => ticketsFor(p.myOpened, { per: list.reward.per, max: p.sample ? list.reward.sampleMax : null }); // 完成したパズルで自分がもらった枚数
    const prog = (p) => `<span class="pz-bar"><i style="width:${(p.opened / p.pieceCount) * 100}%"></i></span>`;
    const left = (p) => { if (!p.deadlineAt || p.status !== 'playing') return ''; const h = Math.max(0, Math.round((new Date(p.deadlineAt) - Date.now()) / 3600000));
      return `<span class="pz-tag warn">のこり${h >= 24 ? Math.floor(h / 24) + '日' : h + '時間'}</span>`; };
    const card = (p, extra) => `<div class="pz-item">
      <div class="pz-mys" aria-hidden="true">${p.pictureKey ? pic(p.pictureKey) : thumbBack()}</div>
      <div class="pz-body">
        <div>${p.solo ? '<span class="pz-tag sub">ひとりで</span>' : `<span class="pz-tag">友だち${p.members}人</span>`}<span class="pz-tag sub">${p.pieceCount}ピース</span>${left(p)}</div>
        <b>${p.pictureName ? '「' + esc(p.pictureName) + '」' : 'なんの絵かは、完成までひみつ'}</b>
        <span class="small">お題：${esc(p.topic)}${p.solo ? '' : `（${p.mine ? 'あなた' : esc(p.owner) + 'さん'}が決めました）`}</span>
        ${extra || ''}
      </div></div>`;
    view().innerHTML = `
      <h1 class="pz-h1">みんなでパズル</h1>
      <p class="small">1問正解で1ピースはめられます。</p>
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
      <p class="small">絵はランダムで、完成するまで何の絵かはひみつです。完成すると、自分がはめたピースの数に合わせてチケットがもらえます（1〜${list.reward.per}こで1枚、${list.reward.per + 1}〜${list.reward.per * 2}こで2枚…）。</p>
      ${list.finished.length ? `<h2>完成・終わったパズル</h2>${list.finished.map((p) => `<button type="button" class="pz-open" data-open="${p.puzzleId}">${card(p,
        `<span class="small">${p.status === 'done' ? `完成！${myTk(p) ? ` チケット+${myTk(p)}枚` : ''}` : `期限ぎれ（${p.opened} / ${p.pieceCount}）`}</span>`)}</button>`).join('')}` : ''}`;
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
        <p class="small">${list.aiReady ? 'お題から、AIがピースの数だけ問題をつくります。' : `いまはAIにつながっていないので、サンプルの問題（英単語・日本史・化学・数学・古文単語）が出ます。同じ問題がくり返し出るので、チケットは${list.reward.sampleMax}枚までです。`}</p>
      </section>
      <section class="card">
        <span class="pz-l">ピースの数（＝問題の数）</span>
        <div class="pz-sizes" id="pz-sizes">${list.sizes.map((n) => `<button type="button" data-n="${n}" aria-pressed="${n === 16}">
          <b>${n}ピース</b><small>${SIZE_INFO[n][0]}<br>${solo ? SIZE_INFO[n][1] : n === 16 ? '期限3日' : '期限なし'}</small>
          <i class="pz-tk">最大${ticketsFor(n, { per: list.reward.per, max: list.aiReady ? null : list.reward.sampleMax })}枚</i></button>`).join('')}</div>
        <p class="small">完成したら、はめたピース${list.reward.per}こごとにチケット1枚。大きいパズルは何日かに分けて、少しずつ進められます。</p>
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
    if (!cur || $('scr-puzzle').hidden || q) return; // 問題のカードを出しているあいだは待つ（とじたときに読みなおし、はまるところを見せる）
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
        ${p.status === 'expired' ? '<p class="pz-warn">期限がすぎました。ここまではめたところで終わりです。</p>' : ''}
        ${p.sample ? '<p class="small">※ サンプルの問題が出ます（AIにつながっていないため）。</p>' : ''}
        <div class="pz-mem" id="pz-mem"></div>
        <div class="pz-prog"><span class="pz-bar multi" id="pz-pb"></span><b id="pz-pn"></b></div>
        <p class="small pz-rw" id="pz-rw"></p>
      </section>
      <section class="card pz-boardc">
        <div class="pz-zwrap" id="pz-zw"><svg class="pz-board" id="pz-bd" viewBox="0 0 320 320" role="img" aria-label="パズル（なんの絵かは完成までひみつ）"></svg></div>
        ${big ? `<div class="act-row"><button type="button" class="btn ghost-s" id="pz-zoom">拡大する</button><button type="button" class="btn" id="pz-auto">おまかせで1ピース</button></div>` : ''}
        <p class="small pz-hint">${p.status !== 'playing' ? '' : big ? '拡大してタップするか、「おまかせで1ピース」でえらびます' : 'ピースがはまっていないところをタップ'}</p>
      </section>
      ${!p.solo && p.ownerId !== me.userId && p.status === 'playing' ? '<button type="button" class="btn ghost-s pz-cancel" id="pz-leave">このパズルの参加をやめる</button>' : ''}`;
    $('pz-tolist').onclick = open;
    if (big) {
      $('pz-zoom').onclick = () => { zoom = zoom > 100 ? 100 : (p.cols > 20 ? 400 : 200); sizeBoard($('pz-bd')); $('pz-zoom').textContent = zoom > 100 ? '全体を見る' : '拡大する'; };
      $('pz-auto').onclick = () => {
        const busy = new Set([...cur.opened.map((o) => o[0]), ...cur.locks.map((l) => l.pieceNo), ...cur.cools.map((c) => c.pieceNo)]);
        const free = []; for (let i = 0; i < cur.pieceCount; i++) if (!busy.has(i)) free.push(i);
        if (!free.length) return toast('いま選べるピースがありません');
        start(free[Math.floor(Math.random() * free.length)]);
      };
    }
    if ($('pz-leave')) $('pz-leave').onclick = async (e) => {
      if (!(await Sure.ask({ title: 'パズルから退出しますか？', text: 'はめたピースはそのまま残ります。', ok: '退出' }))) return;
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
    // 完成したらもらえるチケット（自分）。つぎの1枚まであと何こかも出す（のこりのピースで届くときだけ）
    const mine = joined.find((m) => m.userId === me.userId), n = mine ? mine.opened : 0, t = ticketsFor(n, p.reward);
    const need = t * p.reward.per + 1 - n, left = p.pieceCount - p.opened.length;
    $('pz-rw').innerHTML = p.status !== 'playing' || !mine ? ''
      : !n ? '1ピースはめると、完成したときにチケットがもらえます'
      : `完成でチケット <b>+${t}枚</b>${!(p.reward.max && t >= p.reward.max) && need <= left ? `・あと${need}こはめると+${t + 1}枚` : ''}`;
  }
  // ---------- ジグソーの形 ----------
  // 内側の辺ごとに、でっぱりの向きと少しのゆがみを、パズルの番号から決める（だれが見ても同じ形・何度開いても同じ形）。
  // 辺の形は、よく使われるジグソーの線（3本のベジェ曲線で首とまるい頭）にした
  const jigCache = new Map();
  const f1 = (v) => { const n = Math.round(v * 10) / 10; return n === 0 ? '0' : String(n); };
  function jig(pid, cols, rows) {
    const key = `${pid}:${cols}:${rows}`;
    if (jigCache.has(key)) return jigCache.get(key);
    let sd = (Number(pid) * 2654435761) % 4294967296 || 7;
    const rnd = () => { sd = (sd * 1664525 + 1013904223) % 4294967296; return sd / 4294967296; };
    const W = 320 / cols, H = 320 / rows, u = Math.min(W, H), t = 0.1, jt = 0.035;
    const wob = () => (rnd() * 2 - 1) * jt;
    // 1本の辺の10点（はじめ・3つの曲線の制御点と終わり）。dir h=よこの辺（左→右） v=たての辺（上→下）
    const edge = (x0, y0, L, dir) => {
      const f = rnd() < 0.5 ? 1 : -1, a = wob(), b = wob(), c = wob(), d = wob(), e = wob(), m = L / 2;
      const al = [0, 0.2 * L, m + u * (b + d), m + u * (b - t), m + u * (b - 2 * t - d), m + u * (b + 2 * t - d), m + u * (b + t), m + u * (b + d), 0.8 * L, L];
      const pe = [0, a, c - t, c + t, c + 3 * t, c + 3 * t, c + t, c - t, e, 0];
      return al.map((A, k) => {
        const P = pe[k] * u * f;
        return dir === 'h' ? [Math.round((x0 + A) * 10) / 10, Math.round((y0 + P) * 10) / 10] : [Math.round((x0 + P) * 10) / 10, Math.round((y0 + A) * 10) / 10];
      });
    };
    // 辺を相対座標の曲線にする（rev=逆向き）。点は先に丸めてあるので、となりのピースと形がぴったり合う
    const rel = (P, rev) => {
      const R = rev ? P.slice().reverse() : P;
      let out = '', [cx, cy] = R[0];
      for (let k = 1; k < 10; k += 3) {
        out += 'c' + [R[k], R[k + 1], R[k + 2]].map(([x, y]) => `${f1(x - cx)} ${f1(y - cy)}`).join(' ');
        [cx, cy] = R[k + 2];
      }
      return out;
    };
    const hz = [], vt = []; // hz[r][c]: r行と r+1行のあいだ（c列）、vt[r][c]: c列と c+1列のあいだ（r行）
    for (let r = 0; r < rows - 1; r++) { hz.push([]); for (let c = 0; c < cols; c++) hz[r].push(edge(c * W, (r + 1) * H, W, 'h')); }
    for (let r = 0; r < rows; r++) { vt.push([]); for (let c = 0; c < cols - 1; c++) vt[r].push(edge((c + 1) * W, r * H, H, 'v')); }
    const pieces = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x0 = f1(c * W), y0 = f1(r * H), x1 = f1((c + 1) * W), y1 = f1((r + 1) * H);
      pieces.push(`M${x0} ${y0}` + (r ? rel(hz[r - 1][c]) : `L${x1} ${y0}`) + (c < cols - 1 ? rel(vt[r][c]) : `L${x1} ${y1}`)
        + (r < rows - 1 ? rel(hz[r][c], true) : `L${x0} ${y1}`) + (c ? rel(vt[r][c - 1], true) : '') + 'Z');
    }
    let cuts = '';
    for (const line of hz) cuts += `M${f1(line[0][0][0])} ${f1(line[0][0][1])}` + line.map((P) => rel(P)).join('');
    for (let c = 0; c < cols - 1; c++) cuts += `M${f1(vt[0][c][0][0])} 0` + vt.map((row) => rel(row[c])).join('');
    const out = { pieces, cuts, W, H };
    jigCache.set(key, out);
    return out;
  }
  // 台紙（ピースをはめる前の厚紙）の模様。ボードの svg に1つだけ入れる
  const CARD_DEFS = `<defs>
    <pattern id="pz-card" width="10" height="10" patternUnits="userSpaceOnUse"><rect width="10" height="10" fill="#E4DDCF"/>
      <circle cx="1.5" cy="2.5" r=".45" fill="#CFC5B1"/><circle cx="6.5" cy="1.2" r=".35" fill="#F2EEE6"/><circle cx="8.6" cy="6.2" r=".5" fill="#D5CCB9"/>
      <circle cx="3.8" cy="7.8" r=".4" fill="#F4F0E9"/><circle cx="7" cy="9.2" r=".3" fill="#CBC1AC"/><path d="M0 5.2l2.6-.3M5.2 3.6l3 .5" stroke="#D8CFBE" stroke-width=".25"/></pattern>
    <pattern id="pz-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0v5" stroke="#8C8270" stroke-opacity=".28" stroke-width="1.6"/></pattern>
    <filter id="pz-edge" x="-3%" y="-3%" width="106%" height="108%"><feDropShadow dx="0" dy=".9" stdDeviation=".8" flood-color="#3A2E1A" flood-opacity=".38"/></filter>
  </defs>`;
  // 切れ目の線。こい線と、少しずらした明るい線で、型で抜いたみぞに見せる
  const cutLines = (J, w, id) => `<g class="pz-cuts" aria-hidden="true"><g class="dk" stroke-width="${w}"><path id="${id}" d="${J.cuts}"/></g>
    <g class="lt" stroke-width="${f1(w * 0.8)}" transform="translate(${f1(w * 0.55)} ${f1(w * 0.7)})"><use href="#${id}"/></g></g>`;
  const SVGNS = 'http://www.w3.org/2000/svg';

  // ボード：台紙と形は1回だけ作り、そのあとは「はめたピース」と、挑戦中などの印だけを変える（1000ピースでも重くならないように）
  //  下から 台紙 → みぞ → はめたピース（絵を、はめたピースの形で切りぬく）→ タップする場所 → 印 → 飛んでくるピース
  let built = null;
  function buildBoard(bd, p) {
    const J = jig(p.puzzleId, p.cols, p.rows), big = p.cols > 8;
    const hits = big // 大きいボードは軽い四角でタップを受ける（形は台紙のみぞで見える）
      ? Array.from({ length: p.pieceCount }, (_, i) => `<rect class="pz-cv" data-i="${i}" x="${f1((i % p.cols) * J.W)}" y="${f1(Math.floor(i / p.cols) * J.H)}" width="${f1(J.W)}" height="${f1(J.H)}"/>`).join('')
      : J.pieces.map((d, i) => `<path class="pz-cv" data-i="${i}" d="${d}" role="button" tabindex="0" aria-label="ピース${i + 1}"/>`).join('');
    bd.innerHTML = `${CARD_DEFS}<defs><g id="pz-src">${PuzzlePics.PIC[p.pictureKey] || ''}</g><clipPath id="pz-open"></clipPath><g id="pz-fdefs"></g></defs>
      <rect class="pz-mat" width="320" height="320"/>${cutLines(J, big ? 0.45 : 0.9, 'pz-cut-b')}
      <g class="pz-placed"${big ? '' : ' filter="url(#pz-edge)"'}><g clip-path="url(#pz-open)"><use href="#pz-src"/><g class="pz-seams" stroke-width="${big ? 0.35 : 0.6}"><use href="#pz-cut-b"/></g></g></g>
      <g class="pz-hits">${hits}</g><g class="pz-marks" id="pz-marks"></g><g id="pz-flys"></g>`;
    built = { el: bd, pid: p.puzzleId, els: [...bd.querySelectorAll('.pz-cv')], open: new Set(), first: true, J, big };
    const pick = (e) => {
      const g = e.target.closest && e.target.closest('.pz-cv');
      if (!g || !cur || cur.status !== 'playing' || g.classList.contains('gone')) return null;
      return Number(g.dataset.i);
    };
    bd.onclick = (e) => { const i = pick(e); if (i != null) start(i); };
    bd.onkeydown = (e) => { if (e.key !== 'Enter' && e.key !== ' ') return; const i = pick(e); if (i != null) { e.preventDefault(); start(i); } };
  }
  // はめたピースを、絵の切りぬき（clipPath）に足す
  function place(i) {
    const el = document.createElementNS(SVGNS, 'path');
    el.setAttribute('d', built.J.pieces[i]);
    $('pz-open').append(el);
  }
  // 正解したピースが飛んできて、カチッとはまる（開けた人の色でふちどり）。自分のピースならスマホを少しふるわせる
  function flyIn(i, uid) {
    const { J, big } = built, d = J.pieces[i], cx = ((i % cur.cols) + 0.5) * J.W, cy = (Math.floor(i / cur.cols) + 0.5) * J.H;
    const cp = document.createElementNS(SVGNS, 'clipPath');
    cp.id = `pz-fc-${i}`; cp.innerHTML = `<path d="${d}"/>`;
    $('pz-fdefs').append(cp);
    const g = document.createElementNS(SVGNS, 'g');
    g.setAttribute('class', 'pz-fly');
    g.setAttribute('style', `transform-origin:${f1(cx)}px ${f1(cy)}px;--dy:${f1(Math.max(12, J.H * 0.7))}px`);
    g.innerHTML = `<g clip-path="url(#pz-fc-${i})"><use href="#pz-src"/></g><path d="${d}" fill="none" stroke="${colorOf(uid)}" stroke-width="${big ? 0.8 : 2.2}"/>`;
    $('pz-flys').append(g);
    let done = false;
    const fin = () => {
      if (done) return; done = true;
      if (!g.isConnected) return;
      place(i); g.remove(); cp.remove();
      const r = document.createElementNS(SVGNS, 'circle');
      r.setAttribute('class', 'pz-snap'); r.setAttribute('cx', f1(cx)); r.setAttribute('cy', f1(cy)); r.setAttribute('r', f1(Math.min(J.W, J.H) * 0.55));
      r.setAttribute('stroke-width', big ? '1' : '2.5');
      $('pz-flys').append(r); setTimeout(() => r.remove(), 600);
      if (uid === me.userId && navigator.vibrate) navigator.vibrate(25);
    };
    g.addEventListener('animationend', fin, { once: true });
    setTimeout(fin, 900); // 画面がうしろにあってアニメーションが止まっていても、はめておく
  }
  function paintBoard() {
    const p = cur, bd = $('pz-bd');
    if (!built || built.el !== bd || built.pid !== p.puzzleId) buildBoard(bd, p);
    sizeBoard(bd);
    const { els, J, big } = built, w = J.W, h = J.H, m = Math.min(w, h);
    const opened = new Map(p.opened), locks = new Map(p.locks.map((l) => [l.pieceNo, l.userId])), cools = new Set(p.cools.map((c) => c.pieceNo));
    const playing = p.status === 'playing';
    for (let i = 0; i < p.pieceCount; i++) {
      const el = els[i];
      if (opened.has(i)) {
        if (built.open.has(i)) continue;
        el.classList.add('gone'); el.removeAttribute('tabindex'); el.removeAttribute('role');
        if (built.first || reduceMotion) place(i); else flyIn(i, opened.get(i));
        continue;
      }
      const lk = locks.get(i);
      el.classList.toggle('lk', !!lk); el.classList.toggle('cd', cools.has(i)); el.classList.toggle('off', !playing);
      el.style.fill = lk ? colorOf(lk) : '';
      if (!big) el.setAttribute('aria-label', `ピース${i + 1}${lk ? `（${lk === me.userId ? 'あなた' : nameOf(lk) + 'さん'}が挑戦中）` : cools.has(i) ? '（少し待つとえらべます）' : ''}`);
    }
    built.open = new Set(opened.keys()); built.first = false;
    // 上にのせる印：だれがはめたか（友だちとの小さいボードだけ）、挑戦中の人の名前、まちがえて待っているピースの砂時計
    let s = '';
    if (!big && !p.solo) for (const [i, uid] of opened) {
      const x = (i % p.cols) * w, y = Math.floor(i / p.cols) * h;
      s += `<circle cx="${f1(x + w - m / 6)}" cy="${f1(y + m / 6)}" r="${f1(m / 24)}" fill="${colorOf(uid)}" stroke="#fff" stroke-width="1.2"/>`;
    }
    for (const [i, uid] of locks) {
      if (opened.has(i)) continue;
      const col = colorOf(uid);
      s += `<path class="pz-lko" d="${J.pieces[i]}" stroke="${col}" stroke-width="${big ? 0.8 : 2}"/>`;
      if (big) continue;
      const x = (i % p.cols) * w + w / 2, y = Math.floor(i / p.cols) * h + h / 2;
      const who = uid === me.userId ? 'あなた' : nameOf(uid), nm = [...who].length > 6 ? [...who].slice(0, 6).join('') + '…' : who;
      s += `<g class="pz-who" transform="translate(${f1(x)} ${f1(y)})"><rect x="-31" y="-15" width="62" height="30" rx="9" fill="#fff" stroke="${col}" stroke-width="1.5"/>
        <text y="-2" text-anchor="middle" font-size="10.5" font-weight="700" fill="${col}">${esc(nm)}</text><text y="10" text-anchor="middle" font-size="8.5" font-weight="700" fill="#7A6F5C">挑戦中…</text></g>`;
    }
    if (!big) for (const i of cools) {
      if (opened.has(i) || locks.has(i)) continue;
      const x = (i % p.cols) * w + w / 2, y = Math.floor(i / p.cols) * h + h / 2;
      s += `<path class="pz-hg" transform="translate(${f1(x)} ${f1(y)}) scale(${(m / 80).toFixed(2)})" d="M-7-10h14M-7 10h14M-5.5-10c0 5 5 6.5 5 10s-5 5-5 10M5.5-10c0 5-5 6.5-5 10s5 5 5 10M-2.5 7.5h5"/>`;
    }
    $('pz-marks').innerHTML = s;
  }

  // ---------- 問題 ----------
  async function start(no) {
    if (q || starting) return; // ダブルクリックで2回たのまない
    starting = true;
    let d;
    try { d = await api(`/puzzles/${cur.puzzleId}/start`, { pieceNo: no }); } catch (e) { toast(e.message); return reload(); } finally { starting = false; }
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
    $('pz-qs').textContent = r.ok ? (r.opened ? '正解！ ピースをゲット！' : '正解！ ' + (r.note || '')) : timeout ? '時間切れ…' : 'ざんねん！';
    $('pz-qa').insertAdjacentHTML('beforeend', `${r.opened ? gotPiece(q.pieceNo) : ''}<div class="pz-explain"><b>答え：${esc(r.answer)}</b>${r.explanation ? '<br>' + esc(r.explanation) : ''}</div>
      ${r.ok ? '' : '<p class="small">このピースは30秒だけ、あなたはえらべません。ほかのピースをどうぞ。</p>'}
      <button type="button" class="btn" id="pz-next">${r.done ? '完成した絵を見る！' : r.opened ? 'ボードにはめる' : r.ok ? 'パズルにもどる' : 'ほかのピースをえらぶ'}</button>`);
    $('pz-next').onclick = () => close(true);
    $('pz-qx').onclick = () => close(true);
  }
  // 正解して手に入れたピース（絵のかけら）を、問題のカードに見せる。もどるとボードに飛んでいってはまる
  function gotPiece(i) {
    const p = cur, J = jig(p.puzzleId, p.cols, p.rows), u = Math.min(J.W, J.H), pad = u * 0.38;
    const x = (i % p.cols) * J.W - pad, y = Math.floor(i / p.cols) * J.H - pad;
    return `<div class="pz-got"><svg viewBox="${f1(x)} ${f1(y)} ${f1(J.W + pad * 2)} ${f1(J.H + pad * 2)}" aria-hidden="true">
      <defs><clipPath id="pz-gc"><path d="${J.pieces[i]}"/></clipPath></defs><g clip-path="url(#pz-gc)">${PuzzlePics.PIC[p.pictureKey] || ''}</g>
      <path d="${J.pieces[i]}" fill="none" stroke="rgba(40,30,20,.35)" stroke-width="${f1(u / 50)}"/></svg></div>`;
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
    const mine = joined.find((m) => m.userId === me.userId) || { opened: 0, tickets: 0 };
    view().innerHTML = `
      <button type="button" class="backbtn" id="pz-tolist">‹ パズル一覧</button>
      <section class="card pz-done" id="pz-done">
        <div class="pz-big">完成！</div>
        <p>「${esc(p.pictureName)}」でした！</p>
        <div class="pz-full">${picDone(p)}</div>
        <p class="small">お題：${esc(p.topic)}・${p.pieceCount}ピース${p.solo ? '・ひとりで' : `・${joined.length}人で`}</p>
      </section>
      ${p.solo ? '' : `<section class="card"><h2>みんながはめたピース</h2><div class="pz-cont">${joined.map((m) => `<div><span>${m.userId === me.userId ? 'あなた' : esc(m.nickname)}</span>
        <span class="b" style="width:${(m.opened / mx) * 100}%;background:${colorOf(m.userId)}"></span><em>${m.opened}こ</em><i class="pz-tk${m.tickets ? '' : ' no'}">+${m.tickets}枚</i></div>`).join('')}</div>
        </section>`}
      <section class="card">${mine.tickets ? `<div class="pz-reward"><i>+${mine.tickets}</i>チケット</div>
        <p class="small">${p.solo ? '' : 'あなたが'}はめたピース ${mine.opened}こ（${p.reward.per}こごとに1枚${p.reward.max ? `・サンプルの問題は${p.reward.max}枚まで` : ''}）</p>`
        : '<p class="small">ピースを1こもはめていないので、今回はチケットはありません。</p>'}</section>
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
  // 完成した絵は、切れ目の入った「組みあがったジグソー」として見せる
  const picDone = (p) => {
    const J = jig(p.puzzleId, p.cols, p.rows), w = p.cols > 8 ? 0.4 : 0.8;
    return `<svg viewBox="0 0 320 320" role="img" aria-label="${esc(p.pictureName)}">${PuzzlePics.PIC[p.pictureKey] || ''}
      <path d="${J.cuts}" fill="none" stroke="rgba(40,30,20,.28)" stroke-width="${w}"/><path d="${J.cuts}" fill="none" stroke="rgba(255,255,255,.45)" stroke-width="${f1(w * 0.8)}" transform="translate(${f1(w * 0.5)} ${f1(w * 0.6)})"/></svg>`;
  };
  // 一覧の「まだ完成していない」パズルは、厚紙の裏のジグソー（絵はひみつ）
  let thumb = null;
  const thumbBack = () => thumb || (thumb = (() => {
    const J = jig(0, 3, 3);
    return `<svg viewBox="0 0 320 320"><rect width="320" height="320" fill="#E4DDCF"/><path d="${J.cuts}" fill="none" stroke="rgba(74,60,38,.42)" stroke-width="6"/>
      <path d="${J.cuts}" fill="none" stroke="rgba(255,255,255,.8)" stroke-width="5" transform="translate(3 4)"/></svg>`;
  })());
  // ボードの大きさ：拡大していないときは、画面の高さにおさまるように（PC で下が切れないように）
  function sizeBoard(bd) { bd.style.width = zoom > 100 ? zoom + '%' : 'min(100%, 66vh)'; }

  // ---------- 知らせ（socket） ----------
  function update(u) {
    if (!cur || u.puzzleId !== cur.puzzleId || $('scr-puzzle').hidden) { if (u.done) refreshBadge(); return; }
    if (u.openedBy && u.openedBy !== me.nickname) toast(u.done ? `${u.openedBy}さんがさいごのピースをはめた！ 完成！` : `${u.openedBy}さんがピースをはめた！`);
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
