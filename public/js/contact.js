// お問い合わせ（設定 → お問い合わせ）: 運営に送る・送ったものと返事を見る（app.js の $, api, show, toast, esc を使う）
window.Contact = (() => {
  // 種類と、えらんだときに出すヒント（サーバーの CATEGORIES と同じ順）
  const HINTS = {
    '使い方': 'わからない画面や操作を書いてください。',
    '不具合': 'いつ・どの画面で・何をしたら・どうなったかを書いてください。',
    'アカウント': 'パスワードを忘れた、ユーザー名を変えたい など。パスワードそのものは書かないでください。',
    '安全': 'こわいこと・いやなことをされたときは、まず相手をブロックしてください。だれに・いつ・どの部屋で を書いてください。',
    'ガチャ・きせかえ': 'チケットやジェムの数がおかしい、きせかえが出ない など。',
    '要望': '「こんな機能がほしい」「ここを変えてほしい」を書いてください。',
    'その他': '',
  };
  const STATUS = { new: 'まだ見ていません', doing: '確認中', done: '対応しました' };
  let cat = null, sending = false;

  const setDot = (n) => {
    document.querySelectorAll('[data-ct-dot]').forEach((d) => (d.hidden = !n));
    document.querySelectorAll('[data-ct-new]').forEach((d) => (d.hidden = !n));
  };
  const when = (s) => new Date(s).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  const device = () => {
    const ua = navigator.userAgent;
    const os = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /CrOS/.test(ua) ? 'Chromebook' : 'その他';
    const br = /Edg\//.test(ua) ? 'Edge' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /FxiOS|Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'その他';
    const pwa = window.matchMedia('(display-mode: standalone)').matches ? ' ・ホーム画面から' : '';
    return `${os} ${br} ・画面 ${innerWidth}×${innerHeight}${pwa} | ${ua}`.slice(0, 255);
  };

  function pick(c) {
    cat = c;
    document.querySelectorAll('#ct-cats button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.cat === c ? 'true' : 'false'));
    $('ct-hint').textContent = HINTS[c] || '';
    $('ct-err').hidden = true;
  }

  function drawList(list) {
    const box = $('ct-list');
    if (!list.length) { box.innerHTML = '<p class="small">まだ送っていません</p>'; return; }
    box.innerHTML = list.map((c) => `
      <article class="ct-item${c.unread ? ' new' : ''}">
        <div class="ct-meta"><span class="ct-cat">${esc(c.category)}</span><span>${esc(when(c.createdAt))}</span>
          <span class="ct-st ${esc(c.status)}">${esc(STATUS[c.status] || '')}</span></div>
        <p class="ct-body">${esc(c.body)}</p>
        ${c.reply ? `<div class="ct-reply"><b>運営からの返事${c.unread ? '<span class="ct-newtag">NEW</span>' : ''}</b><span class="small">${esc(when(c.repliedAt))}</span>
          <p>${esc(c.reply)}</p></div>` : ''}
      </article>`).join('');
  }

  async function open() {
    let j;
    try { j = await api('/contacts'); } catch (e) { return toast(e.message); }
    show('contact');
    if (!$('ct-cats').children.length) {
      $('ct-cats').innerHTML = j.categories.map((c) => `<button type="button" data-cat="${esc(c)}" aria-pressed="false">${esc(c)}</button>`).join('');
    }
    drawList(j.contacts);
    if (j.unread) { await api('/contacts/read', {}).catch(() => {}); setDot(0); }
  }

  $('st-contact').onclick = open;
  $('ct-back').onclick = () => $('to-settings').onclick();
  $('ct-cats').addEventListener('click', (e) => { const b = e.target.closest('button[data-cat]'); if (b) pick(b.dataset.cat); });
  $('ct-body').addEventListener('input', () => { $('ct-n').textContent = $('ct-body').value.trim().length; });
  $('ct-form').onsubmit = async (e) => {
    e.preventDefault();
    if (sending) return;
    const fail = (m) => { $('ct-err').textContent = m; $('ct-err').hidden = false; };
    const body = $('ct-body').value.trim();
    if (!cat) return fail('どんなことか、えらんでください');
    if (body.length < 10) return fail('内容は10文字以上で書いてください');
    sending = true; $('ct-send').disabled = true;
    try {
      await api('/contacts', { category: cat, body, device: $('ct-dev').checked ? device() : null });
      $('ct-body').value = ''; $('ct-n').textContent = '0'; pick(null); $('ct-hint').textContent = '';
      toast('送りました。返事はこの画面にとどきます');
      const j = await api('/contacts'); drawList(j.contacts);
    } catch (er) { fail(er.message); }
    finally { sending = false; $('ct-send').disabled = false; }
  };

  return {
    // アプリを開いたとき: 読んでいない返事があれば赤い点とお知らせ
    async check() {
      try { const j = await api('/contacts'); setDot(j.unread); if (j.unread) toast('お問い合わせに運営から返事がとどいています（設定 → お問い合わせ）'); } catch (e) { /* 何もしない */ }
    },
    // アプリを開いているあいだに返事がとどいたとき
    replied() {
      if (document.body.dataset.scr === 'contact') return open();
      setDot(1); toast('お問い合わせに運営から返事がとどきました（設定 → お問い合わせ）');
    },
  };
})();
