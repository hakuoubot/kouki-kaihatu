// G18 設定 / G19 パスワード変更 / G20 退会 / G21 ブロック一覧（app.js の $, api, show, toast, esc を使う）
(function () {
  // 利用規約・プライバシーポリシー：本文は public/legal/*.html（ブラウザで単独でも開ける）。ここでは <main> の中だけをダイアログに入れる
  const DOCS = { terms: '利用規約', privacy: 'プライバシーポリシー' };
  async function openDoc(key) {
    if (!DOCS[key]) return;
    $('doc-title').textContent = DOCS[key];
    $('doc-body').innerHTML = '<p>読みこみ中…</p>';
    $('doc').hidden = false;
    try {
      const r = await fetch(`/legal/${key}.html`);
      if (!r.ok) throw new Error();
      const html = new DOMParser().parseFromString(await r.text(), 'text/html');
      const main = html.querySelector('main');
      main.querySelector('h1')?.remove(); // タイトルはダイアログの見出しに出している
      $('doc-body').innerHTML = main.innerHTML;
      $('doc-body').scrollTop = 0; $('doc-body').closest('.dialog-card').scrollTop = 0;
    } catch (e) {
      $('doc-body').innerHTML = `<p>読みこめませんでした。<a href="/legal/${key}.html" target="_blank" rel="noopener">別のページで開く</a></p>`;
    }
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-doc]');
    if (!b) return;
    e.preventDefault(); openDoc(b.dataset.doc);
  });
  $('doc-close').onclick = () => ($('doc').hidden = true);

  // ---------- G18 設定 ----------
  let st = null;
  async function openSettings() {
    try { st = await api('/settings'); } catch (e) { return toast(e.message); }
    show('settings');
    $('st-login').textContent = st.loginId;
    $('st-user').textContent = '@' + st.username;
    $('st-mail-v').textContent = st.email || 'まだ登録していません';
    $('st-block-n').textContent = st.blockCount + '人';
    $('st-share').checked = st.shareTimeline;
    document.querySelectorAll('[data-notify]').forEach((c) => (c.checked = !!st.notify[c.dataset.notify]));
  }
  $('to-settings').onclick = openSettings;
  $('st-back').onclick = () => $('to-profile').onclick();
  $('st-share').onchange = async (e) => {
    const on = e.target.checked;
    try { await api('/records/share', { share: on }); toast(on ? '「タイムラインに出す」をはじめからチェックします' : '「タイムラインに出す」をはじめはチェックしません'); }
    catch (er) { e.target.checked = !on; toast(er.message); }
  };
  document.querySelectorAll('[data-notify]').forEach((c) => (c.onchange = async () => {
    try { await api('/settings/notify', { key: c.dataset.notify, on: c.checked }); toast(c.checked ? 'お知らせをオンにしました' : 'お知らせをオフにしました');
      if (c.dataset.notify === 'event' && window.EventTime) EventTime.setNotify(c.checked); }
    catch (er) { c.checked = !c.checked; toast(er.message); }
  }));
  $('st-logout').onclick = async () => { await api('/logout', {}).catch(() => {}); location.reload(); };

  // ---------- G19 パスワードを変える ----------
  const fail = (id, m) => { $(id).textContent = m; $(id).hidden = false; };
  $('st-pw').onclick = () => {
    $('pw-form').reset(); $('pw-err').hidden = true; $('pw-user').value = st?.loginId || '';
    $('pw').hidden = false; $('pw-old').focus();
  };
  $('pw-cancel').onclick = () => ($('pw').hidden = true);
  $('pw-form').onsubmit = async (e) => {
    e.preventDefault();
    const o = $('pw-old').value, n = $('pw-new').value;
    if (!o) return fail('pw-err', 'いまのパスワードを入れてください');
    if (n.length < 8 || !/[A-Za-z]/.test(n) || !/\d/.test(n)) return fail('pw-err', '新しいパスワードは8文字以上で、英字と数字をまぜてください');
    if (n !== $('pw-new2').value) return fail('pw-err', '新しいパスワードが一致しません');
    try { await api('/settings/password', { oldPassword: o, newPassword: n }); $('pw').hidden = true; toast('パスワードを変えました'); }
    catch (er) { fail('pw-err', er.message); }
  };

  // ---------- メールアドレス ----------
  $('st-mail').onclick = () => {
    $('ml-form').reset(); $('ml-err').hidden = true; $('ml-mail').value = st?.email || ''; $('ml-user').value = st?.loginId || '';
    $('ml').hidden = false; $('ml-mail').focus();
  };
  $('ml-cancel').onclick = () => ($('ml').hidden = true);
  $('ml-form').onsubmit = async (e) => {
    e.preventDefault();
    const email = $('ml-mail').value.trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail('ml-err', 'メールアドレスの形がちがいます');
    if (!$('ml-pw').value) return fail('ml-err', 'いまのパスワードを入れてください');
    try {
      const r = await api('/settings/email', { email, password: $('ml-pw').value });
      st.email = r.email; $('st-mail-v').textContent = r.email || 'まだ登録していません';
      $('ml').hidden = true; toast(r.email ? 'メールアドレスを保存しました' : 'メールアドレスを消しました');
    } catch (er) { fail('ml-err', er.message); }
  };

  // ---------- G20 退会する ----------
  $('st-delete').onclick = () => { $('del-form').reset(); $('del-err').hidden = true; $('del').hidden = false; };
  $('del-cancel').onclick = () => ($('del').hidden = true);
  $('del-form').onsubmit = async (e) => {
    e.preventDefault();
    if (!$('del-pw').value) return fail('del-err', 'パスワードを入れてください');
    if (!$('del-ok').checked) return fail('del-err', '確認のチェックを入れてください');
    try {
      await api('/settings/delete', { password: $('del-pw').value, confirm: true });
      $('del').hidden = true; toast('退会しました。いままでありがとう');
      setTimeout(() => location.reload(), 1600);
    } catch (er) { fail('del-err', er.message); }
  };

  // ---------- G21 ブロックした人 ----------
  const face = (avatar) => Icon.el(avatar); // 丸アイコン（public/js/icon.js）
  async function openBlocks() {
    let list;
    try { list = await api('/blocks'); } catch (e) { return toast(e.message); }
    show('blocks');
    const box = $('bk-list'); box.textContent = '';
    if (!list.length) { box.innerHTML = '<p class="small">ブロックしている人はいません</p>'; return; }
    list.forEach((p) => {
      const row = document.createElement('div'); row.className = 'fr-row';
      const who = document.createElement('div'); who.className = 'who';
      who.innerHTML = `<div class="nm">${esc(p.nickname)}</div><div class="meta">${esc([p.areaName, p.since + 'にブロック'].filter(Boolean).join(' ・ '))}</div>`;
      const bs = document.createElement('div'); bs.className = 'btns';
      const un = document.createElement('button'); un.type = 'button'; un.className = 'fr-btn sub'; un.textContent = '解除';
      un.onclick = async () => {
        try { await api(`/blocks/${p.userId}/unblock`, {}); toast(`${p.nickname}さんのブロックを解除しました`); openBlocks(); }
        catch (e) { toast(e.message); }
      };
      bs.append(un); row.append(face(p.avatar), who, bs); box.append(row);
    });
  }
  $('st-blocks').onclick = openBlocks;
  $('bk-back').onclick = openSettings;
})();
