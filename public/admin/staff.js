// スタッフ（オーナーだけ）: 足す・役割を変える・止める・パスワードや二段階認証を作りなおす
(() => {
  const { $, api, esc, when, toast } = A;
  const CAN = { dashboard: 'ダッシュボード', stats: '集計', notices: 'お知らせ', moderation: '通報・写真・利用停止', rooms: '部屋', support: 'お問い合わせ', staff: 'スタッフ', audit: '操作の記録' };
  let roles = [], meId = 0;
  const temp = (who, pw) => { $('sf-temp').innerHTML = `<b>${esc(who)}</b> の仮パスワード: <code>${esc(pw)}</code><br><span class="small">この画面に1回だけ出ます。本人に直接わたしてください。最初のログインで本人が変えます。</span>`; $('sf-temp').hidden = false; };
  async function load() {
    const d = await api('/admin/staff');
    roles = d.roles;
    $('sf-role').innerHTML = roles.map((r) => `<option value="${r.key}" ${r.key === 'support' ? 'selected' : ''}>${esc(r.name)}</option>`).join('');
    $('sf-roles').innerHTML = '<p class="small"><b>役割ごとにできること</b></p><ul>' + roles.map((r) => `<li><b>${esc(r.name)}</b>: ${r.can.filter((c) => c !== 'dashboard').map((c) => CAN[c]).join('・')}</li>`).join('') + '</ul>';
    $('sf-table').innerHTML = '<tr><th>名前</th><th>ログインID</th><th>役割</th><th>二段階認証</th><th>最後のログイン</th><th></th></tr>' + d.staff.map((s) =>
      `<tr class="${s.active ? '' : 'off'}" data-id="${s.staffId}" data-name="${esc(s.name)}"><td><b>${esc(s.name)}</b>${s.active ? '' : ' <span class="con-tag">止めている</span>'}${s.mustChange ? ' <span class="con-tag">仮パスワード</span>' : ''}</td><td>${esc(s.loginId)}</td>
       <td><select data-a="role" ${s.staffId === meId ? 'disabled' : ''}>${roles.map((r) => `<option value="${r.key}" ${r.key === s.role ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select></td>
       <td>${s.twoFactor ? 'あり' : '<span class="con-hot">なし</span>'}</td><td>${when(s.lastLoginAt) || '—'}</td>
       <td class="con-btns">${s.staffId === meId ? '' : `<button class="btn ghost-s small-btn" data-a="pw" type="button">仮パスワード</button>${s.twoFactor ? '<button class="btn ghost-s small-btn" data-a="2fa" type="button">二段階認証を外す</button>' : ''}
         <button class="btn ghost-s small-btn" data-a="${s.active ? 'off' : 'on'}" type="button">${s.active ? '止める' : 'もどす'}</button>`}</td></tr>`).join('');
  }
  $('sf-new').onsubmit = async (e) => {
    e.preventDefault();
    try { const j = await api('/admin/staff', { loginId: $('sf-id').value, name: $('sf-name').value, role: $('sf-role').value }); temp($('sf-name').value, j.tempPassword); e.target.reset(); load(); } catch (x) { toast(x.message); }
  };
  $('sf-table').onchange = async (e) => {
    if (e.target.dataset.a !== 'role') return;
    try { await api(`/admin/staff/${e.target.closest('tr').dataset.id}`, { role: e.target.value }); toast('役割を変えました'); } catch (x) { toast(x.message); }
    load();
  };
  $('sf-table').onclick = async (e) => {
    const b = e.target.closest('button[data-a]'); if (!b) return;
    const tr = b.closest('tr'), id = tr.dataset.id, a = b.dataset.a;
    const body = a === 'pw' ? { resetPassword: true } : a === '2fa' ? { reset2fa: true } : { active: a === 'on' };
    if (a !== 'on' && !confirm(`${tr.dataset.name} さん: 「${b.textContent}」をします。よいですか？`)) return;
    try { const j = await api(`/admin/staff/${id}`, body); if (j.tempPassword) temp(tr.dataset.name, j.tempPassword); else toast('変えました'); load(); } catch (x) { toast(x.message); }
  };
  window.STAFF.then((me) => { meId = me.staffId; load().catch((x) => toast(x.message)); });
})();
