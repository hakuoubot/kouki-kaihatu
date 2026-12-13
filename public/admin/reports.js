// 通報: 内容と前後のチャットを見て、対応する（利用停止は「利用者」で）
(() => {
  const { $, api, esc, when, toast } = A;
  const ST = { 1: 'まだ', 2: '対応中', 3: 'おわり' };
  let filter = 'open';
  async function load() {
    document.querySelectorAll('#rp-tabs button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.st === filter));
    const { reports } = await api('/admin/reports?status=' + filter);
    $('rp-list').innerHTML = reports.length ? reports.map((r) => `<li class="ca-item" data-id="${r.id}">
      <div class="ca-top"><b>${esc(r.reason)}</b><span class="ca-st s${r.status}">${ST[r.status]}</span><span class="small">${when(r.at)}${r.room ? ' ・ ' + esc(r.room.name) : ''}</span></div>
      <p>通報された人: <b>${esc(r.target.nickname)}</b> @${esc(r.target.username)}
        ${r.target.reporters30d > 1 ? `<span class="con-hot">30日で${r.target.reporters30d}人から通報</span>` : ''}${r.target.suspendedUntil ? '<span class="con-tag">利用停止中</span>' : ''}</p>
      ${r.detail ? `<p class="ca-body">${esc(r.detail)}</p>` : ''}
      <p class="small">通報した人: ${esc(r.reporter.nickname || '')} @${esc(r.reporter.username || '')}${r.alsoBlocked ? ' ・ ブロックもした' : ''}</p>
      <div class="rp-chat" hidden></div>
      <div class="ca-actions">
        ${r.room ? '<button type="button" class="btn ghost-s" data-a="chat">前後のチャットを見る</button>' : ''}
        <a class="btn ghost-s" href="/admin/users.html?q=${encodeURIComponent(r.target.username)}">この人を見る・止める</a>
        ${r.status !== 2 ? '<button type="button" class="btn ghost-s" data-a="2">対応中にする</button>' : ''}
        ${r.status !== 3 ? '<button type="button" class="btn" data-a="3">おわりにする</button>' : '<button type="button" class="btn ghost-s" data-a="1">まだにもどす</button>'}
      </div></li>`).join('') : '<li class="ca-empty">ありません</li>';
  }
  $('rp-tabs').onclick = (e) => { const b = e.target.closest('button'); if (b) { filter = b.dataset.st; load(); } };
  $('rp-list').onclick = async (e) => {
    const b = e.target.closest('button[data-a]'); if (!b) return;
    const li = b.closest('li'), id = li.dataset.id;
    try {
      if (b.dataset.a === 'chat') {
        const { messages } = await api(`/admin/reports/${id}/chat`);
        const box = li.querySelector('.rp-chat');
        box.innerHTML = messages.length ? messages.map((m) => `<p class="${m.target ? 'tg' : ''}"><span>${when(m.at).slice(-5)}</span><b>${esc(m.nickname)}</b>${esc(m.body)}</p>`).join('')
          : '<p class="small">この時間のチャットはありません</p>';
        box.hidden = false; return;
      }
      await api(`/admin/reports/${id}`, { status: Number(b.dataset.a) });
      toast('変えました'); load();
    } catch (x) { toast(x.message); }
  };
  load().catch((x) => toast(x.message));
})();
