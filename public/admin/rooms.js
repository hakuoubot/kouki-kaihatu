// 部屋: 公式の部屋を作る・部屋を消す
(() => {
  const { $, api, esc, toast } = A;
  const TYPE = { official: '公式', area: '地域', anonymous: '全国', user: 'みんな' };
  const VIS = { public: 'だれでも', private: 'プライベート', hidden: 'かくし' };
  let filled = false;
  async function load() {
    const d = await api('/admin/rooms');
    if (!filled) {
      $('rm-cat').innerHTML = d.categories.map((c) => `<option>${esc(c)}</option>`).join('');
      $('rm-theme').innerHTML = d.themes.map((c) => `<option>${esc(c)}</option>`).join('');
      $('rm-floor').innerHTML = '<option value="">内装のまま</option>' + d.floors.map((c) => `<option>${esc(c)}</option>`).join('');
      filled = true;
    }
    $('rm-table').innerHTML = '<tr><th>部屋</th><th>種類</th><th>公開</th><th>作った人</th><th>いま</th><th></th></tr>' + d.rooms.map((r) =>
      `<tr><td><b>${esc(r.name)}</b>${r.code ? ` <span class="small">ID ${esc(r.code)}</span>` : ''}${r.description ? `<br><span class="small">${esc(r.description)}</span>` : ''}</td><td>${TYPE[r.type] || esc(r.type)}</td><td>${VIS[r.visibility] || ''}</td>
       <td>${r.owner ? esc(r.owner.nickname) + ' @' + esc(r.owner.username) : '運営'}</td><td>${r.here}人</td>
       <td>${['area', 'anonymous'].includes(r.type) ? '' : `<button class="btn ghost-s small-btn" data-del="${r.id}" data-name="${esc(r.name)}" type="button">消す</button>`}</td></tr>`).join('');
  }
  $('rm-new').onsubmit = async (e) => {
    e.preventDefault();
    try { await api('/admin/rooms', { name: $('rm-name').value, category: $('rm-cat').value, theme: $('rm-theme').value, floor: $('rm-floor').value, description: $('rm-desc').value });
      toast('公式の部屋を作りました'); e.target.reset(); load(); } catch (x) { toast(x.message); }
  };
  $('rm-table').onclick = async (e) => {
    const b = e.target.closest('[data-del]'); if (!b) return;
    const reason = prompt(`「${b.dataset.name}」を消します。理由（記録に残ります）`);
    if (reason === null) return;
    try { await api(`/admin/rooms/${b.dataset.del}/delete`, { reason }); toast('消しました'); load(); } catch (x) { toast(x.message); }
  };
  load().catch((x) => toast(x.message));
})();
