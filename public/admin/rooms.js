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
  // お試し用のボット（会津の部屋に今だけ出す）
  const hm = (iso) => { const d = new Date(iso); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
  function showBots(st) {
    if (!$('bot-count').options.length) $('bot-count').innerHTML = Array.from({ length: st.max }, (_, i) => `<option value="${i + 1}">${i + 1}人</option>`).join('');
    $('bot-stop').hidden = !st.on;
    $('bot-status').textContent = st.on
      ? `いま「${st.roomName}」に ${st.bots.length}人（${st.bots.map((b) => b.nickname).join('、')}）。${hm(st.until)} まで`
      : 'いまは出ていません';
  }
  $('bot-form').onsubmit = async (e) => {
    e.preventDefault();
    try { showBots(await api('/admin/bots', { count: Number($('bot-count').value), minutes: Number($('bot-min').value) })); toast('ボットを出しました'); load(); } catch (x) { toast(x.message); }
  };
  $('bot-stop').onclick = async () => {
    try { showBots(await api('/admin/bots', { on: false })); toast('ボットをしまいました'); load(); } catch (x) { toast(x.message); }
  };
  api('/admin/bots').then(showBots).catch(() => {});
  load().catch((x) => toast(x.message));
})();
