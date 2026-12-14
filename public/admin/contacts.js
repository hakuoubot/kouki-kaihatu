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
          ${c.guest
            ? `<b class="ca-guest">ログイン前</b> <span class="small">✉ ${esc(c.guestEmail)}${c.guestLoginId ? ' ・ ログインID「' + esc(c.guestLoginId) + '」' + (c.guestMatch ? '（このIDの人はいます）' : '（このIDの人はいません）') : ''}</span>`
            : `<b>${esc(c.nickname)}</b> <span class="small">@${esc(c.username)}${c.areaName ? ' ・' + esc(c.areaName) : ''}${c.deleted ? ' ・退会した人' : ''}</span>`}
          <span class="small ca-when">${esc(when(c.createdAt))}</span>
        </div>
        <p class="ca-body">${esc(c.body)}</p>
        ${c.device ? `<details class="ca-dev"><summary>端末の情報</summary><code>${esc(c.device)}</code></details>` : '<p class="small">端末の情報: 送られていません</p>'}
        <label class="ca-lbl">返事（送った人に見えます・1000文字まで）
          <textarea rows="4" maxlength="1000" data-f="reply">${esc(c.reply || '')}</textarea></label>
        ${c.guest
          ? `<p class="small">✉ 返事は上のメールにだけ届きます。<b>本人かどうかは分かりません</b>。仮パスワードは本人確認のあとで、メールには書かない${c.guestLoginId && c.guestMatch ? ` <button type="button" class="btn ghost-s" data-act="find" data-q="${esc(c.guestLoginId)}">このログインIDをさがす</button>` : ''}</p>`
          : c.mailReply ? '<p class="small">✉ 返事をメールでも送る（保護者のアドレスのこともあるので、返事の文だけが送られます）</p>' : ''}
        ${c.reply ? `<p class="small">返事 ${esc(when(c.repliedAt))}${c.guest ? ' ・ メールで送りました' : ' ・ ' + (c.seen ? '読まれました' : 'まだ読まれていません')}</p>` : ''}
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
    const fb = e.target.closest('button[data-act=find]');
    if (fb) { $('pw-q').value = fb.dataset.q; $('pw-find').requestSubmit(); $('pw-find').scrollIntoView({ behavior: 'smooth' }); return; }
    const b = e.target.closest('button[data-act=save]'); if (!b) return;
    const li = b.closest('li[data-id]'), f = (k) => li.querySelector(`[data-f=${k}]`).value;
    b.disabled = true;
    try {
      const r = await fetch(`/api/admin/contacts/${li.dataset.id}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reply: f('reply'), note: f('note'), status: f('status') }),
      });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || '保存できませんでした');
      const j = await r.json().catch(() => ({}));
      const guest = list.find((x) => String(x.id) === li.dataset.id)?.guest;
      toast(j.mailFailed ? '保存しましたが、メールを送れませんでした（メールの設定を確かめてください）'
        : j.mailed ? (guest ? '保存しました。返事はメールでとどきます' : '保存しました。返事はアプリとメールにとどきます')
        : f('reply').trim() ? '保存しました。返事は送った人にとどきます' : '保存しました');
      load();
    } catch (er) { toast(er.message); b.disabled = false; }
  });
  // ---------- パスワードを作りなおす ----------
  const GRADE = (g) => (g && window.Grades ? Grades.NAME[g] || "" : "");
  $('pw-find').onsubmit = async (e) => {
    e.preventDefault();
    const box = $('pw-found');
    const r = await fetch('/api/admin/users/find?q=' + encodeURIComponent($('pw-q').value));
    const j = await r.json();
    if (!r.ok) { box.innerHTML = `<p class="small">${esc(j.error)}</p>`; return; }
    if (!j.users.length) { box.innerHTML = '<p class="small">見つかりません（ログインIDかユーザー名を、そのまま入れてください）</p>'; return; }
    box.innerHTML = j.users.map((u) => `
      <div class="ca-user" data-id="${u.userId}">
        <div><b>${esc(u.nickname)}</b> <span class="small">@${esc(u.username)} ・ ログインID ${esc(u.loginId)}</span></div>
        <div class="small">${esc([u.areaName, GRADE(u.grade), '登録 ' + when(u.createdAt), u.lastStudy ? 'さいごの勉強 ' + when(u.lastStudy) : 'まだ勉強の記録なし'].filter(Boolean).join(' ・ '))}</div>
        <div class="small">${u.hasEmail ? 'メールを登録しています（本人がログイン画面の「忘れたとき」からも作りなおせます）' : 'メールは登録していません'}${u.mustChange ? ' ・ 仮パスワードを出したあと、まだ変えていません' : ''}</div>
        <button type="button" class="btn" data-act="temp">仮パスワードを出す</button>
        <div class="ca-temp" hidden></div>
      </div>`).join('');
  };
  $('pw-found').addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-act=temp]'); if (!b) return;
    const box = b.closest('.ca-user');
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = '本当に出す（いまのパスワードは使えなくなります）'; return; }
    b.disabled = true;
    const r = await fetch(`/api/admin/users/${box.dataset.id}/temp-password`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast(j.error || 'できませんでした'); b.disabled = false; return; }
    b.hidden = true;
    const t = box.querySelector('.ca-temp'); t.hidden = false;
    t.innerHTML = `ログインID <b>${esc(j.loginId)}</b> ・ 仮パスワード <b class="ca-tpw">${esc(j.tempPassword)}</b><div class="small">この画面をとじると、もう見られません。本人に伝えてください。</div>`;
  });
  load();
})();
