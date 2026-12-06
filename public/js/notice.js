// お知らせ: ロビー右上のボタンと赤い数字、一覧・くわしく、重要なお知らせのポップアップ
// （app.js の $, api, show, toast, esc, openLobby を使う）
const Notice = (() => {
  const COLORS = { green: ['#00A86B', '#4DD0A1'], orange: ['#FF6B35', '#FFB74D'], red: ['#E53935', '#FF8A65'],
    blue: ['#1E88E5', '#64B5F6'], purple: ['#7E57C2', '#B39DDB'], pink: ['#EC407A', '#F48FB1'] };
  const CAT_COLOR = { 'お知らせ': '#5C6BC0', 'イベント': '#FF6B35', 'メンテナンス': '#E53935', 'アップデート': '#00A86B' };
  // くわしい画面のボタンで開く画面（ロビーのボタンを押したのと同じ）
  const LINKS = { gacha: ['to-gacha', 'ガチャを見る'], closet: ['to-closet', 'きせかえを見る'], friends: ['to-friends', '友だちを見る'],
    profile: ['to-profile', 'プロフィールを見る'], log: ['to-log', '記録を見る'], settings: ['to-settings', '設定を見る'] };
  let list = [], tab = 'すべて', popupDone = false, queue = [], qi = 0;

  const grad = (c) => { const [a, b] = COLORS[c] || COLORS.green; return `linear-gradient(135deg, ${a}, ${b})`; };
  const md = (s) => { const [, m, d] = s.slice(0, 10).split('-'); return `${Number(m)}/${Number(d)}`; };

  function badge(n) { $('nt-badge').hidden = !n; $('nt-badge').textContent = n > 9 ? '9+' : String(n); }
  async function markRead(ids) {
    ids = ids.filter((id) => { const n = list.find((x) => x.id === id); return n && !n.isRead; });
    if (!ids.length) return;
    list.forEach((n) => { if (ids.includes(n.id)) n.isRead = true; });
    badge(list.filter((n) => !n.isRead).length);
    await api('/notices/read', { ids }).catch(() => {});
  }

  // ロビーを開くたびに呼ぶ。ログインしてはじめての1回だけ、重要で未読のものをポップアップ
  async function refresh() {
    try {
      const j = await api('/notices');
      list = j.notices; badge(j.unread);
      if (!popupDone) {
        popupDone = true;
        queue = list.filter((n) => n.important && !n.isRead);
        if (queue.length) { qi = 0; showPop(); }
      }
    } catch { /* お知らせが読めなくてもロビーは使える */ }
  }

  // ---------- ポップアップ ----------
  function showPop() {
    const n = queue[qi];
    $('nt-p-banner').style.background = grad(n.color);
    $('nt-p-title').textContent = n.title;
    $('nt-p-body').textContent = n.body;
    $('nt-p-page').textContent = queue.length > 1 ? `${qi + 1} / ${queue.length}` : '';
    $('nt-p-next').textContent = qi + 1 < queue.length ? 'つぎへ' : 'とじる';
    const l = LINKS[n.linkTo];
    $('nt-p-go').hidden = !l; if (l) $('nt-p-go').textContent = l[1];
    $('nt-pop').hidden = false;
  }
  $('nt-p-next').onclick = () => {
    markRead([queue[qi].id]);
    if (++qi < queue.length) return showPop();
    $('nt-pop').hidden = true;
  };
  $('nt-p-go').onclick = () => {
    const n = queue[qi];
    markRead(queue.slice(qi).map((x) => x.id)); // 画面を移るので、残りも読んだことにする
    $('nt-pop').hidden = true;
    $(LINKS[n.linkTo][0]).click();
  };

  // ---------- 一覧・くわしく ----------
  async function openList() {
    show('notice');
    await refresh();
    renderList();
  }
  function renderList() {
    $('nt-detail').hidden = true; $('nt-tabs').hidden = false; $('nt-list').hidden = false;
    $('nt-back').textContent = '‹ 部屋一覧'; $('nt-all').hidden = !list.some((n) => !n.isRead);
    const cats = ['すべて', ...Object.keys(CAT_COLOR).filter((c) => list.some((n) => n.category === c))];
    if (!cats.includes(tab)) tab = 'すべて';
    $('nt-tabs').innerHTML = cats.map((c) => `<button type="button" role="tab" aria-selected="${c === tab}" class="${c === tab ? 'on' : ''}" data-tab="${esc(c)}">${esc(c)}</button>`).join('');
    const shown = list.filter((n) => tab === 'すべて' || n.category === tab);
    $('nt-empty').hidden = shown.length > 0;
    $('nt-list').innerHTML = shown.map((n) => `<li><button type="button" class="nt-item" data-id="${n.id}">
      <span class="nt-banner" style="background:${grad(n.color)}">${esc(n.title)}</span>
      <span class="nt-row"><span class="nt-cat" style="background:${CAT_COLOR[n.category] || '#666'}">${esc(n.category)}</span>${n.pinned ? '<span class="nt-pin">固定</span>' : ''}<span class="nt-sp"></span>${n.isRead ? '' : '<span class="nt-new">NEW</span>'}<time>${md(n.startAt)}</time></span>
    </button></li>`).join('');
  }
  function openDetail(id) {
    const n = list.find((x) => x.id === id); if (!n) return;
    $('nt-tabs').hidden = true; $('nt-list').hidden = true; $('nt-empty').hidden = true; $('nt-all').hidden = true;
    $('nt-detail').hidden = false; $('nt-back').textContent = '‹ 一覧';
    $('nt-d-banner').style.background = grad(n.color); $('nt-d-banner').textContent = n.title;
    $('nt-d-cat').textContent = n.category; $('nt-d-cat').style.background = CAT_COLOR[n.category] || '#666';
    $('nt-d-date').textContent = `${md(n.startAt)} ${n.startAt.slice(11)} 配信` + (n.endAt ? ` ・ ${md(n.endAt)} ${n.endAt.slice(11)} まで` : '');
    $('nt-d-body').textContent = n.body;
    const l = LINKS[n.linkTo];
    $('nt-d-go').hidden = !l; if (l) { $('nt-d-go').textContent = l[1]; $('nt-d-go').onclick = () => $(l[0]).click(); }
    window.scrollTo(0, 0);
    markRead([n.id]);
  }
  $('nt-tabs').onclick = (e) => { const b = e.target.closest('[data-tab]'); if (b) { tab = b.dataset.tab; renderList(); } };
  $('nt-list').onclick = (e) => { const b = e.target.closest('[data-id]'); if (b) openDetail(Number(b.dataset.id)); };
  $('nt-back').onclick = () => ($('nt-detail').hidden ? openLobby() : renderList());
  $('nt-all').onclick = async () => { await markRead(list.map((n) => n.id)); renderList(); toast('すべて既読にしました'); };
  $('to-notice').onclick = openList;

  return { refresh };
})();
