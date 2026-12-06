// 管理者: お知らせを書く・直す・消す
(() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const COLORS = { green: ['#00A86B', '#4DD0A1'], orange: ['#FF6B35', '#FFB74D'], red: ['#E53935', '#FF8A65'],
    blue: ['#1E88E5', '#64B5F6'], purple: ['#7E57C2', '#B39DDB'], pink: ['#EC407A', '#F48FB1'] };
  const COLOR_NAMES = { green: '緑', orange: 'オレンジ', red: '赤', blue: '青', purple: 'むらさき', pink: 'ピンク' };
  // 種類をえらぶと、色を合わせる（あとから変えられる）
  const CAT_DEFAULT = { 'お知らせ': 'blue', 'イベント': 'orange', 'メンテナンス': 'red', 'アップデート': 'green' };
  const LINK_NAMES = { '': 'ボタンなし', gacha: 'ガチャ', closet: 'きせかえ', friends: '友だち', profile: 'プロフィール', log: '記録', settings: '設定' };
  const STATE = { now: '表示中', yoyaku: '予約', owari: '終了' };
  const grad = (c) => { const [a, b] = COLORS[c] || COLORS.green; return `linear-gradient(135deg, ${a}, ${b})`; };
  let notices = [], editing = 0, color = 'blue';

  function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 2500); }
  async function api(path, body) {
    const r = await fetch('/api' + path, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (r.status === 403 || r.status === 401) { $('adm-deny').hidden = false; $('adm-body').hidden = true; throw new Error(j.error || '管理者だけが使えます'); }
    if (!r.ok) throw new Error(j.error || 'エラーが起きました');
    return j;
  }
  // 日本時間の「いま」を datetime-local の形に
  const nowLocal = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16);
  const show = (s) => s ? `${Number(s.slice(5, 7))}/${Number(s.slice(8, 10))} ${s.slice(11)}` : '';

  function setColor(c) {
    color = COLORS[c] ? c : 'green';
    $('na-colors').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.c === color));
    preview();
  }
  function preview() { $('na-prev').style.background = grad(color); $('na-prev').textContent = $('na-title').value || 'タイトル'; }

  function reset() {
    editing = 0; $('na-form').reset();
    $('na-h').textContent = '新しいお知らせ'; $('na-save').textContent = '公開する'; $('na-cancel').hidden = true; $('na-reset-l').hidden = true;
    $('na-start').value = nowLocal();
    setColor(CAT_DEFAULT[$('na-cat').value]);
  }
  function edit(n) {
    editing = n.id;
    $('na-h').textContent = 'お知らせを直す'; $('na-save').textContent = '直して保存'; $('na-cancel').hidden = false;
    $('na-cat').value = n.category; $('na-title').value = n.title; $('na-body').value = n.body;
    $('na-link').value = n.linkTo || ''; $('na-start').value = n.startAt; $('na-end').value = n.endAt || '';
    $('na-pin').checked = n.pinned; $('na-imp').checked = n.important; $('na-reset').checked = false;
    $('na-reset-l').hidden = !n.important;
    setColor(n.color);
    window.scrollTo(0, 0); $('na-title').focus();
  }

  function render() {
    $('na-list').innerHTML = notices.length ? notices.map((n) => `<li>
      <span class="sw" style="background:${grad(n.color)}"></span>
      <div><b>${esc(n.title)}</b>
        <span class="meta"><span class="st ${n.state}">${STATE[n.state]}</span>${esc(n.category)}${n.pinned ? ' ・ 固定' : ''}${n.important ? ' ・ 重要' : ''}
        ・ ${show(n.startAt)}〜${n.endAt ? show(n.endAt) : ''} ・ 読んだ人 ${n.readCount}人</span></div>
      <span class="ops"><button type="button" data-edit="${n.id}">直す</button><button type="button" class="del" data-del="${n.id}">消す</button></span>
    </li>`).join('') : '<li class="meta">まだありません</li>';
  }
  async function load() {
    const j = await api('/admin/notices');
    notices = j.notices;
    if (!$('na-cat').options.length) {
      $('na-cat').innerHTML = j.categories.map((c) => `<option>${esc(c)}</option>`).join('');
      $('na-link').innerHTML = ['', ...j.links].map((l) => `<option value="${esc(l)}">${esc(LINK_NAMES[l] || l)}</option>`).join('');
      $('na-colors').innerHTML = j.colors.map((c) => `<button type="button" data-c="${c}" style="background:${grad(c)}" aria-label="${COLOR_NAMES[c] || c}"></button>`).join('');
      reset();
    }
    $('adm-body').hidden = false;
    render();
  }

  $('na-colors').onclick = (e) => { const b = e.target.closest('[data-c]'); if (b) setColor(b.dataset.c); };
  $('na-cat').onchange = () => { if (!editing) setColor(CAT_DEFAULT[$('na-cat').value]); };
  $('na-title').oninput = preview;
  $('na-imp').onchange = () => { $('na-reset-l').hidden = !(editing && $('na-imp').checked); };
  $('na-cancel').onclick = reset;
  $('na-form').onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api('/admin/notices', {
        id: editing || undefined, category: $('na-cat').value, title: $('na-title').value, body: $('na-body').value,
        color, linkTo: $('na-link').value, startAt: $('na-start').value, endAt: $('na-end').value,
        pinned: $('na-pin').checked, important: $('na-imp').checked, resetRead: $('na-reset').checked,
      });
      toast(editing ? '直しました' : '公開しました');
      reset(); await load();
    } catch (er) { toast(er.message); }
  };
  $('na-list').onclick = async (e) => {
    const ed = e.target.closest('[data-edit]'), del = e.target.closest('[data-del]');
    if (ed) return edit(notices.find((n) => n.id === Number(ed.dataset.edit)));
    if (!del) return;
    if (del.dataset.sure !== '1') { del.dataset.sure = '1'; del.textContent = '本当に消す？'; return; } // 2回目のタップで消す
    try { await api(`/admin/notices/${del.dataset.del}/delete`, {}); toast('消しました'); if (editing === Number(del.dataset.del)) reset(); await load(); } catch (er) { toast(er.message); }
  };
  load().catch((er) => toast(er.message));
})();
