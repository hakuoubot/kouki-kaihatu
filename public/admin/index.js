// ダッシュボード: いまの様子と「やること」
(async () => {
  const { $, api, esc } = A;
  const me = await window.STAFF;
  const d = await api('/admin/dashboard');
  const todo = [
    ['moderation', '/admin/reports.html', 'まだの通報', d.todo.reports],
    ['moderation', '/admin/reports.html', '確認待ちの写真アイコン', d.todo.icons],
    ['support', '/admin/contacts.html', '返事がおわっていないお問い合わせ', d.todo.contacts],
    ['moderation', '/admin/users.html?suspended=1', '利用を止めている人', d.todo.suspended],
  ].filter((t) => me.can.includes(t[0]));
  const tile = (l, v, n = '') => `<div class="tile"><div class="lbl">${l}</div><div class="val">${v}</div>${n ? `<div class="note">${n}</div>` : ''}</div>`;
  $('dash').innerHTML =
    (d.noTwoFactor ? '<p class="con-warn">二段階認証をまだ使っていません。<a href="/admin/account.html">自分のアカウント</a>から設定してください。</p>' : '') +
    `<div class="tiles">${tile('いま部屋にいる人', d.now.here + '<small>人</small>', `勉強中 ${d.now.seated}人`)}
      ${tile('今日勉強した人', d.today.studied + '<small>人</small>', `合計 ${Math.round(d.today.minutes / 60 * 10) / 10}時間`)}
      ${tile('今日の新規登録', d.today.signups + '<small>人</small>')}${tile('登録している人', d.users + '<small>人</small>')}</div>` +
    (todo.length ? `<section class="adm-card"><h2>やること</h2><ul class="con-todo">${todo.map((t) =>
      `<li><a href="${t[1]}"><span>${esc(t[2])}</span><b class="${t[3] ? 'hot' : ''}">${t[3]}</b></a></li>`).join('')}</ul></section>` : '');
})();
