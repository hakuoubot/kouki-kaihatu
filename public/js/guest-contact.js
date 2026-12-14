// ログインできないときのお問い合わせ（ログイン画面から。app.js の $, api, show, toast, esc を使う）
// 返事はアプリでは読めないので、入れてもらったメールアドレスに送る（server/routes/contact.js の /contacts/guest）
(() => {
  const CATS = ['ログインできない', '新規登録できない', 'その他']; // サーバーの GUEST_CATEGORIES と同じ
  // 送る前に見てもらう「まずはこちら」
  const FAQ = {
    'ログインできない': [
      ['ログインIDかパスワードを忘れた', 'ログイン画面の「ログインID・パスワードを忘れたとき」に、登録したメールアドレスを入れると、ログインIDとパスワードを作りなおすリンクがとどきます。メールを登録していない人は、このまま運営に送ってください。'],
      ['「15分ほど待って」と出る', 'パスワードを5回まちがえると、15分はログインできません。15分たってから、もう一度ためしてください。'],
      ['IDもパスワードも合っているのに入れない', '大文字・小文字、全角・半角がちがっていないか確かめてください。それでも入れないときは、このまま運営に送ってください。'],
    ],
    '新規登録できない': [
      ['「合言葉がちがいます」と出る', '合言葉は、招待してくれた人（学校の先生など）に聞いてください。'],
      ['「もう使われています」と出る', 'そのログインIDかユーザー名は、ほかの人が使っています。べつのものにしてください。'],
      ['パスワードがだめと言われる', '8文字以上で、英字と数字の両方を入れてください。'],
    ],
    'その他': [],
  };
  let cat = null, sending = false;
  const no = (id) => '#' + String(id).padStart(5, '0');
  const device = () => {
    const ua = navigator.userAgent;
    return `画面 ${innerWidth}×${innerHeight}${window.matchMedia('(display-mode: standalone)').matches ? ' ・ホーム画面から' : ''} | ${ua}`.slice(0, 255);
  };

  function pick(c) {
    cat = c;
    document.querySelectorAll('#gc-cats button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.cat === c ? 'true' : 'false'));
    const qs = FAQ[c] || [];
    $('gc-faq-list').innerHTML = qs.map(([q, a]) => `<details class="ct-q"><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('');
    $('gc-faq').hidden = !qs.length;
    $('gc-write').hidden = qs.length > 0;
  }
  function open() {
    $('gc-cats').innerHTML = CATS.map((c) => `<button type="button" data-cat="${esc(c)}" aria-pressed="false">${esc(c)}</button>`).join('');
    cat = null;
    $('gc-faq').hidden = true; $('gc-write').hidden = true; $('gc-err').hidden = true;
    $('gc-form').hidden = false; $('gc-done').hidden = true;
    $('gc-body').value = ''; $('gc-n').textContent = '0';
    // ログイン画面で入れていたIDがあれば使う
    if (!$('gc-id').value && $('li-id').value) $('gc-id').value = $('li-id').value.trim();
    show('gcontact');
  }

  $('to-gcontact').onclick = (e) => { e.preventDefault(); open(); };
  $('gc-cats').addEventListener('click', (e) => { const b = e.target.closest('button[data-cat]'); if (b) pick(b.dataset.cat); });
  $('gc-go').onclick = () => { $('gc-faq').hidden = true; $('gc-write').hidden = false; $('gc-mail').focus(); };
  $('gc-body').addEventListener('input', () => ($('gc-n').textContent = $('gc-body').value.length));
  $('gc-form').onsubmit = async (e) => {
    e.preventDefault();
    if (sending) return;
    const err = (m) => { $('gc-err').textContent = m; $('gc-err').hidden = !m; };
    const email = $('gc-mail').value.trim(), body = $('gc-body').value.trim();
    if (!cat) return err('どんなことか、えらんでください');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return err('返事を送るメールアドレスを入れてください');
    if (body.length < 10) return err('内容は10文字以上で書いてください');
    err('');
    sending = true; $('gc-send').disabled = true;
    try {
      const r = await api('/contacts/guest', {
        category: cat, email, body, loginId: $('gc-id').value.trim(),
        device: $('gc-dev').checked ? device() : null, website: $('gc-website').value,
      });
      $('gc-done-no').textContent = no(r.id);
      $('gc-done-mail').textContent = email;
      $('gc-form').hidden = true; $('gc-done').hidden = false;
    } catch (er) { err(er.message); } finally { sending = false; $('gc-send').disabled = false; }
  };
})();
