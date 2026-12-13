// 管理画面の共通部分: ログインの確認・左のメニュー・ログアウト。
// 管理画面は StudyNest のアプリとは別（運営スタッフのアカウントで入る）。各ページの <head> で読みこむ
(() => {
  const MENU = [
    { href: '/admin/', label: 'ダッシュボード', perm: 'dashboard', icon: '▦' },
    { group: '見まもり' },
    { href: '/admin/reports.html', label: '通報', perm: 'moderation', icon: '⚑', badge: 'reports' },
    { href: '/admin/icons.html', label: '写真アイコン', perm: 'moderation', icon: '◉', badge: 'icons' },
    { href: '/admin/users.html', label: '利用者・利用停止', perm: 'moderation', icon: '☺' },
    { href: '/admin/rooms.html', label: '部屋', perm: 'rooms', icon: '▭' },
    { group: 'サポート' },
    { href: '/admin/contacts.html', label: 'お問い合わせ', perm: 'support', icon: '✉', badge: 'contacts' },
    { href: '/admin/purchases.html', label: 'ジェムの購入', perm: 'support', icon: '◆' },
    { group: '運営' },
    { href: '/admin/notices.html', label: 'お知らせ', perm: 'notices', icon: '✎' },
    { href: '/admin/stats.html', label: '市や町に返す集計', perm: 'stats', icon: '▤' },
    { href: '/admin/report.html', label: '市や町に渡すレポート（PDF）', perm: 'stats', icon: '⎙' },
    { group: '管理' },
    { href: '/admin/staff.html', label: 'スタッフ', perm: 'staff', icon: '★' },
    { href: '/admin/audit.html', label: '操作の記録', perm: 'audit', icon: '≡' },
  ];
  const here = location.pathname.replace(/index\.html$/, '');
  const toLogin = () => location.replace('/admin/login.html?next=' + encodeURIComponent(location.pathname + location.search));

  window.STAFF = fetch('/api/staff/me').then(async (r) => {
    if (r.status === 401) { toLogin(); return new Promise(() => {}); }
    const j = await r.json();
    if (r.status === 403 && j.mustChange && here !== '/admin/account.html') { location.replace('/admin/account.html?first=1'); return new Promise(() => {}); }
    return j;
  });
  // ほかの API で「時間がたった」などで 401 になったら、ログイン画面へ
  const f = window.fetch;
  window.fetch = async (...a) => {
    const r = await f(...a);
    if (r.status === 401 && String(a[0]).startsWith('/api/')) r.clone().json().then((j) => { if (j.login) toLogin(); }).catch(() => {});
    return r;
  };

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // 管理画面のページで使う道具
  window.A = {
    esc,
    $: (id) => document.getElementById(id),
    when: (s) => (s ? new Date(s).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo', year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''),
    toast(msg) {
      let t = document.getElementById('toast');
      if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; document.body.append(t); }
      t.textContent = msg; t.hidden = false; clearTimeout(this.tt); this.tt = setTimeout(() => (t.hidden = true), 2800);
    },
    async api(path, body) {
      const r = await fetch('/api' + path, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'エラーが起きました');
      return j;
    },
  };
  document.addEventListener('DOMContentLoaded', async () => {
    const main = document.querySelector('main');
    const wrap = document.createElement('div');
    wrap.className = 'con';
    wrap.innerHTML = `<aside class="con-side"><a class="con-logo" href="/admin/"><b>StudyNest</b><span>管理画面</span></a><nav class="con-nav"></nav>
      <div class="con-me"><a href="/admin/account.html" class="con-me-name"></a><button type="button" class="con-out">ログアウト</button></div></aside>
      <button type="button" class="con-burger" aria-label="メニュー">☰</button><div class="con-main"></div>`;
    main.parentNode.insertBefore(wrap, main);
    wrap.querySelector('.con-main').append(main);
    wrap.querySelector('.con-burger').onclick = () => wrap.classList.toggle('open');
    wrap.querySelector('.con-out').onclick = async () => { await f('/api/staff/logout', { method: 'POST' }); location.replace('/admin/login.html'); };
    const me = await window.STAFF;
    if (!me) return;
    wrap.querySelector('.con-me-name').innerHTML = `${esc(me.name)}<small>${esc(me.roleName)}${me.twoFactor ? '' : ' ・ 二段階認証なし'}</small>`;
    const items = []; let grp = null; // 見られる項目がないグループの見出しは出さない
    for (const m of MENU) {
      if (m.group) { grp = m; continue; }
      if (!me.can.includes(m.perm)) continue;
      if (grp) { items.push(grp); grp = null; }
      items.push(m);
    }
    wrap.querySelector('.con-nav').innerHTML = items.map((m) => m.group ? `<p class="con-grp">${m.group}</p>`
      : `<a href="${m.href}" class="${here === m.href ? 'on' : ''}"><i>${m.icon}</i>${m.label}${m.badge ? `<span class="con-badge" data-b="${m.badge}" hidden></span>` : ''}</a>`).join('');
    document.title = document.title.replace(/StudyNest 管理$/, 'StudyNest 管理画面');
    // 「まだ」の数（通報・写真・お問い合わせ）
    if (me.can.includes('dashboard')) {
      const d = await f('/api/admin/dashboard').then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (d) wrap.querySelectorAll('.con-badge').forEach((b) => { const n = d.todo[b.dataset.b]; if (n) { b.textContent = n; b.hidden = false; } });
    }
  });
})();
