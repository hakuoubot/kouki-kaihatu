// 利用者をさがして、利用を止める・もどす
(() => {
  const { $, api, esc, when, toast } = A;
  let last = '';
  async function load(q, suspended) {
    last = suspended ? '?filter=suspended' : '?q=' + encodeURIComponent(q);
    const { users } = await api('/admin/users' + last);
    $('us-list').innerHTML = users.length ? users.map((u) => `<li class="ca-item" data-id="${u.userId}">
      <div class="ca-top"><b>${esc(u.nickname)}</b><span class="small">@${esc(u.username)} ・ ${esc(u.area || '')} ${esc(u.grade || '')}</span>
        ${u.deleted ? '<span class="con-tag">退会</span>' : ''}${u.suspendedUntil ? `<span class="con-tag red">${new Date(u.suspendedUntil).getFullYear() >= 9999 ? '無期限で停止' : when(u.suspendedUntil) + 'まで停止'}</span>` : ''}</div>
      <p class="small">登録 ${when(u.createdAt)} ・ 最後に勉強 ${when(u.lastStudy) || 'なし'} ・ 通報した人 ${u.reporters}人</p>
      ${u.suspendedUntil ? `<p class="small">本人に見せている理由: ${esc(u.suspendReason || '')}</p><div class="ca-actions"><button class="btn ghost-s" data-a="un" type="button">停止をやめる</button></div>`
        : u.deleted ? '' : `<form class="con-form us-susp">
          <label>期間 <select name="days"><option value="1">1日</option><option value="3">3日</option><option value="7" selected>7日</option><option value="30">30日</option><option value="0">無期限</option></select></label>
          <label class="wide">本人に見せる理由 <input name="reason" maxlength="100" value="通報が続いたため" required></label>
          <label class="wide">運営メモ（本人には見えない・記録に残る） <input name="note" maxlength="200"></label>
          <button class="btn danger" type="submit">利用を止める</button></form>`}
    </li>`).join('') : '<li class="ca-empty">見つかりません</li>';
  }
  $('us-find').onsubmit = (e) => { e.preventDefault(); const q = $('us-q').value.trim(); if (q) load(q).catch((x) => toast(x.message)); };
  $('us-susp').onclick = () => load('', true).catch((x) => toast(x.message));
  $('us-list').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target, id = f.closest('li').dataset.id;
    if (!confirm('この人の利用を止めます。部屋からも出されます。よいですか？')) return;
    try { await api(`/admin/users/${id}/suspend`, { days: Number(f.days.value), reason: f.reason.value, note: f.note.value }); toast('止めました'); reload(); } catch (x) { toast(x.message); }
  });
  $('us-list').onclick = async (e) => {
    const b = e.target.closest('button[data-a="un"]'); if (!b) return;
    try { await api(`/admin/users/${b.closest('li').dataset.id}/unsuspend`, {}); toast('停止をやめました'); reload(); } catch (x) { toast(x.message); }
  };
  const reload = () => { const p = new URLSearchParams(last.slice(1)); return p.get('filter') ? load('', true) : load(p.get('q')); };
  const p = new URLSearchParams(location.search);
  if (p.get('suspended')) load('', true); else if (p.get('q')) { $('us-q').value = p.get('q'); load(p.get('q')); }
})();
