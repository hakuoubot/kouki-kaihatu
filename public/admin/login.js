// 管理画面のログイン（と、最初のオーナーを作る）
(() => {
  const $ = (id) => document.getElementById(id);
  const next = () => { const n = new URLSearchParams(location.search).get('next') || '/admin/'; return n.startsWith('/admin/') ? n : '/admin/'; };
  const post = async (path, body) => {
    const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'エラーが起きました');
    return j;
  };
  const err = (id, m) => { $(id).textContent = m; $(id).hidden = !m; };

  $('lg').onsubmit = async (e) => {
    e.preventDefault(); err('lg-err', '');
    try {
      const j = await post('/api/staff/login', { loginId: $('lg-id').value, password: $('lg-pw').value, code: $('lg-code').value || undefined });
      if (j.need2fa) { $('lg-code-row').hidden = false; $('lg-code').focus(); return; }
      location.replace(next());
    } catch (x) { err('lg-err', x.message); }
  };
  $('su').onsubmit = async (e) => {
    e.preventDefault(); err('su-err', '');
    try {
      await post('/api/staff/setup', { appLoginId: $('su-app-id').value, appPassword: $('su-app-pw').value, setupCode: $('su-code').value || undefined,
        loginId: $('su-id').value, name: $('su-name').value, password: $('su-pw').value });
      location.replace('/admin/account.html');
    } catch (x) { err('su-err', x.message); }
  };
  fetch('/api/staff/setup').then((r) => r.json()).then((s) => {
    if (!s.needed) return;
    $('lg').hidden = true; $('su').hidden = false; $('su-code-row').hidden = !s.codeEnabled;
  }).catch(() => {});
})();
