// 管理者: 通報された写真アイコンを見て、消す / 問題なし にする
(() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 2500); }
  async function post(path) {
    const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'できませんでした');
  }
  async function load() {
    const r = await fetch('/api/admin/icons');
    if (r.status === 403 || r.status === 401) { $('adm-deny').hidden = false; return; }
    const list = await r.json();
    $('adm-body').hidden = false;
    const ul = $('ia-list');
    if (!list.length) { ul.innerHTML = '<li class="small">まだ対応していない通報はありません</li>'; return; }
    ul.innerHTML = list.map((p) => `
      <li data-id="${p.userId}">
        ${p.photo ? `<img src="/api/admin/icons/${p.userId}/photo?v=${p.photo}" alt="${esc(p.nickname)}さんの写真">` : '<span class="ia-gone">写真は もうはずれています</span>'}
        <div class="ia-who"><b>${esc(p.nickname)}</b> <span class="small">@${esc(p.username)}</span>
          <div class="small">通報 ${p.reporters}人 ・ さいご ${esc(new Date(p.lastAt).toLocaleString('ja-JP'))}</div>
          ${p.details.length ? `<ul class="ia-det">${p.details.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>` : ''}</div>
        <div class="ia-btns"><button type="button" class="btn" data-act="remove">写真を消す</button>
          <button type="button" class="btn ghost-s" data-act="ok">問題なし</button></div>
      </li>`).join('');
  }
  $('ia-list').addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-act]'); if (!b) return;
    const id = b.closest('li[data-id]').dataset.id;
    try {
      await post(`/api/admin/icons/${id}/${b.dataset.act}`);
      toast(b.dataset.act === 'remove' ? '写真を消して、キャラの顔にもどしました' : '問題なしにしました');
      load();
    } catch (er) { toast(er.message); }
  });
  load();
})();
