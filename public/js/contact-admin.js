// 管理者: お問い合わせを見て、返事を書く・状態を変える
(() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 2500); }
  const when = (s) => (s ? new Date(s).toLocaleString('ja-JP') : '');
  const ST = { new: 'まだ', doing: '確認中', done: 'おわり' };
  let filter = 'new', list = [];

  async function load() {
    const r = await fetch('/api/admin/contacts' + (filter === 'all' ? '' : '?status=' + filter));
    if (r.status === 403 || r.status === 401) { $('adm-deny').hidden = false; return; }
    const j = await r.json();
    $('adm-body').hidden = false;
    document.querySelectorAll('#ca-tabs button').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.st === filter ? 'true' : 'false');
      const n = b.querySelector('span'); if (n) n.textContent = j.counts[b.dataset.st] || 0;
    });
    list = j.contacts;
    const ul = $('ca-list');
    if (!list.length) { ul.innerHTML = '<li class="small ca-empty">ありません</li>'; return; }
    ul.innerHTML = list.map((c) => `
      <li class="adm-card" data-id="${c.id}">
        <div class="ca-head">
          <span class="small">#${String(c.id).padStart(5, "0")}</span><span class="ca-st ${c.status}">${ST[c.status]}</span><span class="ca-cat">${esc(c.category)}</span>
          <b>${esc(c.nickname)}</b> <span class="small">@${esc(c.username)}${c.areaName ? ' ・' + esc(c.areaName) : ''}${c.deleted ? ' ・退会した人' : ''}</span>
          <span class="small ca-when">${esc(when(c.createdAt))}</span>
        </div>
        <p class="ca-body">${esc(c.body)}</p>
        ${c.device ? `<details class="ca-dev"><summary>端末の情報</summary><code>${esc(c.device)}</code></details>` : '<p class="small">端末の情報: 送られていません</p>'}
        <label class="ca-lbl">返事（送った人に見えます・1000文字まで）
          <textarea rows="4" maxlength="1000" data-f="reply">${esc(c.reply || '')}</textarea></label>
        ${c.reply ? `<p class="small">返事 ${esc(when(c.repliedAt))} ・ ${c.seen ? '読まれました' : 'まだ読まれていません'}</p>` : ''}
        <label class="ca-lbl">運営メモ（送った人には見えません）
          <input maxlength="500" data-f="note" value="${esc(c.note || '')}"></label>
        <div class="ca-ops">
          <label>状態 <select data-f="status">${Object.entries(ST).map(([k, v]) => `<option value="${k}"${k === c.status ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
          <button type="button" class="btn" data-act="save">保存</button>
        </div>
      </li>`).join('');
  }

  $('ca-tabs').addEventListener('click', (e) => { const b = e.target.closest('button[data-st]'); if (b) { filter = b.dataset.st; load(); } });
  // 返事を書きはじめたら、状態を自動で「おわり」にしておく（変えてもよい）
  $('ca-list').addEventListener('input', (e) => {
    if (e.target.dataset.f !== 'reply') return;
    const li = e.target.closest('li'), sel = li.querySelector('[data-f=status]');
    if (e.target.value.trim() && !li.dataset.touched) sel.value = 'done';
  });
  $('ca-list').addEventListener('change', (e) => { if (e.target.dataset.f === 'status') e.target.closest('li').dataset.touched = '1'; });
  $('ca-list').addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-act=save]'); if (!b) return;
    const li = b.closest('li[data-id]'), f = (k) => li.querySelector(`[data-f=${k}]`).value;
    b.disabled = true;
    try {
      const r = await fetch(`/api/admin/contacts/${li.dataset.id}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reply: f('reply'), note: f('note'), status: f('status') }),
      });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || '保存できませんでした');
      toast(f('reply').trim() ? '保存しました。返事は送った人にとどきます' : '保存しました');
      load();
    } catch (er) { toast(er.message); b.disabled = false; }
  });
  load();
})();
