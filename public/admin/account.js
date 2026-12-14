// 自分のアカウント: パスワード・二段階認証
(() => {
  const { $, api, esc, toast } = A;
  if (new URLSearchParams(location.search).get('first')) $('ac-first').hidden = false;
  $('ac-pw').onsubmit = async (e) => {
    e.preventDefault();
    try { await api('/staff/password', { current: $('ac-cur').value, next: $('ac-new').value }); toast('パスワードを変えました');
      e.target.reset(); if (!$('ac-first').hidden) location.replace('/admin/'); } catch (x) { toast(x.message); }
  };
  async function show2fa() {
    let me;
    try { me = await api('/staff/me'); } catch { $('ac-2fa').hidden = true; return; } // 最初のパスワードを変えるまでは出さない
    const box = $('ac-2fa-body');
    if (me.twoFactor) {
      box.innerHTML = `<p>使っています。ログインのとき、パスワードのあとに認証アプリの6けたのコードを入れます。</p>
        <form id="tf-off" class="con-form"><label>外すときはパスワード <input type="password" id="tf-pw" required></label><button class="btn ghost-s" type="submit">二段階認証を外す</button></form>`;
      $('tf-off').onsubmit = async (e) => { e.preventDefault(); try { await api('/staff/2fa/disable', { password: $('tf-pw').value }); toast('外しました'); show2fa(); } catch (x) { toast(x.message); } };
      return;
    }
    box.innerHTML = `<p>パスワードが知られても入られないように、スマホの認証アプリ（Google Authenticator・Microsoft Authenticator など）の6けたのコードもいるようにします。</p>
      <button class="btn" id="tf-start" type="button">設定をはじめる</button><div id="tf-step" hidden></div>`;
    $('tf-start').onclick = async () => {
      const j = await api('/staff/2fa/start', {});
      $('tf-step').innerHTML = `<div class="con-qr"><img src="${j.qr}" alt="二段階認証のQRコード" width="180" height="180">
        <div><p>1. 認証アプリでこのQRコードを読みこみます。読めないときは、このキーを入れます:<br><code>${esc(j.secret.replace(/(.{4})/g, '$1 ').trim())}</code></p>
        <form id="tf-on" class="con-form"><label>2. アプリに出た6けた <input id="tf-code" inputmode="numeric" maxlength="6" required autocomplete="one-time-code"></label><button class="btn" type="submit">使いはじめる</button></form></div></div>`;
      $('tf-step').hidden = false; $('tf-start').hidden = true;
      $('tf-on').onsubmit = async (e) => { e.preventDefault(); try { await api('/staff/2fa/enable', { code: $('tf-code').value }); toast('二段階認証をつけました'); show2fa(); } catch (x) { toast(x.message); } };
    };
  }
  show2fa();
})();
