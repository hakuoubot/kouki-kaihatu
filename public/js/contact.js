// お問い合わせ（設定 → お問い合わせ）: 運営に送る・送ったものと返事を見る（app.js の $, api, show, toast, esc を使う）
window.Contact = (() => {
  // 種類と、えらんだときに出すヒント（サーバーの CATEGORIES と同じ順）
  const HINTS = {
    '使い方': 'わからない画面や操作を書いてください。',
    '不具合': 'いつ・どの画面で・何をしたら・どうなったかを書いてください。',
    'アカウント': 'ユーザー名を変えたい、メールアドレスのこと など。パスワードそのものは書かないでください。',
    '安全': 'こわいこと・いやなことをされたときは、まず相手をブロックしてください。だれに・いつ・どの部屋で を書いてください。',
    'ガチャ・きせかえ': 'チケットやジェムの数がおかしい、きせかえが出ない など。',
    '要望': '「こんな機能がほしい」「ここを変えてほしい」を書いてください。',
    'その他': '',
  };
  // 種類ごとの「よくある質問」（LINE・ポケモンGOのように、送る前に答えを見られるようにする）
  const FAQ = {
    '使い方': [
      ['勉強時間はいつ数えられますか？', '自習室で席にすわっているあいだだけ数えます。アプリを閉じたり、ほかのアプリを開いたりしているあいだは止まります。1日に数えるのは12時間までです。'],
      ['チケットはどうやってもらえますか？', '自習室で30分勉強するごとに1枚もらえます。席にすわったときに出る1問の質問に答えても1枚もらえます。'],
      ['友だちはどうやってふやしますか？', '「友だち」で相手の @ユーザー名 を入れてさがすか、同じ部屋にいる人をタップして「友だち申請する」をおします。'],
    ],
    '不具合': [
      ['画面がおかしい・動かない', 'まずアプリ（ブラウザ）を一度とじて、開きなおしてください。ホーム画面に追加している人は、一度とじてから開くと新しい版になります。'],
      ['時間が記録されていない', '席にすわる前の時間や、アプリを閉じていた時間は数えません。「記録」で自分の記録を確かめてください。'],
    ],
    'アカウント': [
      ['パスワードやログインIDを忘れたら？', 'ログイン画面の「ログインID・パスワードを忘れたとき」から、登録したメールにログインIDとパスワードを作りなおすリンクを送れます。いまのうちに 設定 →「メールアドレス」を登録しておくと安心です。'],
      ['ユーザー名やなまえを変えたい', 'プロフィールの画面で変えられます。ユーザー名はほかの人と同じものは使えません。'],
      ['パスワードを変えたい', '設定 →「パスワードを変える」で変えられます。'],
    ],
    '安全': [
      ['いやなことを言われた・連絡先を聞かれた', 'その人をタップして「ブロック」してください。おたがいに見えなくなり、ブロックしたことは相手に知らされません。そのあと「通報」で理由をえらぶと運営に伝わります。'],
      ['こわい・すぐに助けがほしい', 'アプリの運営では、すぐに対応できないことがあります。家の人や学校の先生に相談してください。命にかかわるときは 110番・119番 へ。'],
    ],
    'ガチャ・きせかえ': [
      ['何が出るか、出る割合は？', 'ガチャの画面の「提供割合」ボタンで、レア度ごとの割合と、出るきせかえの一覧が見られます。'],
      ['同じきせかえが出た', '持っているきせかえがもう一度出たときは、かわりにジェムがもらえます。'],
    ],
    '要望': [],
    'その他': [],
  };
  const STATUS = { new: 'まだ見ていません', doing: '確認中', done: '対応しました' };
  let cat = null, sending = false;

  const setDot = (n) => {
    document.querySelectorAll('[data-ct-dot]').forEach((d) => (d.hidden = !n));
    document.querySelectorAll('[data-ct-new]').forEach((d) => (d.hidden = !n));
  };
  const no = (id) => '#' + String(id).padStart(5, '0'); // 受付番号
  const when = (s) => new Date(s).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  const device = () => {
    const ua = navigator.userAgent;
    const os = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /CrOS/.test(ua) ? 'Chromebook' : 'その他';
    const br = /Edg\//.test(ua) ? 'Edge' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /FxiOS|Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'その他';
    const pwa = window.matchMedia('(display-mode: standalone)').matches ? ' ・ホーム画面から' : '';
    return `${os} ${br} ・画面 ${innerWidth}×${innerHeight}${pwa} ・v${$('st-ver').textContent} | ${ua}`.slice(0, 255);
  };

  function pick(c) {
    cat = c;
    document.querySelectorAll('#ct-cats button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.cat === c ? 'true' : 'false'));
    $('ct-hint').textContent = HINTS[c] || '';
    $('ct-err').hidden = true;
    const qs = (c && FAQ[c]) || [];
    $('ct-faq-list').innerHTML = qs.map(([q, a]) => `<details class="ct-q"><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('');
    $('ct-faq').hidden = !qs.length;
    $('ct-write').hidden = !c || qs.length > 0; // よくある質問があるときは、先にそちらを見てもらう
  }

  function drawList(list) {
    const box = $('ct-list');
    if (!list.length) { box.innerHTML = '<p class="small">まだ送っていません</p>'; return; }
    box.innerHTML = list.map((c) => `
      <article class="ct-item${c.unread ? ' new' : ''}">
        <div class="ct-meta"><span class="ct-no">${no(c.id)}</span><span class="ct-cat">${esc(c.category)}</span><span>${esc(when(c.createdAt))}</span>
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
    $('ct-done').hidden = true; $('ct-form').hidden = false;
    if (!$('ct-cats').children.length) {
      $('ct-cats').innerHTML = j.categories.map((c) => `<button type="button" data-cat="${esc(c)}" aria-pressed="false">${esc(c)}</button>`).join('');
    }
    drawList(j.contacts);
    $('ct-mail-l').hidden = !j.email; $('ct-mail-v').textContent = j.email; $('ct-mail-tip').hidden = !!j.email;
    if (j.unread) { await api('/contacts/read', {}).catch(() => {}); setDot(0); }
  }

  $('st-contact').onclick = open;
  $('ct-go').onclick = () => { $('ct-faq').hidden = true; $('ct-write').hidden = false; $('ct-body').focus(); };
  $('ct-again').onclick = () => { $('ct-done').hidden = true; $('ct-form').hidden = false; };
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
      const r = await api('/contacts', { category: cat, body, device: $('ct-dev').checked ? device() : null, mailReply: !$('ct-mail-l').hidden && $('ct-mail').checked });
      $('ct-body').value = ''; $('ct-n').textContent = '0'; pick(null);
      $('ct-done-no').textContent = no(r.id); $('ct-form').hidden = true; $('ct-done').hidden = false;
      window.scrollTo(0, 0);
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
