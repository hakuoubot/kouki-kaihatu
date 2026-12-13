// G10 友だち と、部屋にさそう・さそわれる（app.js の $, api, show, toast, esc, me, socket, openLobby, openRoom を使う）
const Friends = (function () {
  let lastQuery = '', data = null;

  // 丸アイコン（キャラの顔・なし・写真）。ほかの人の写真はタップで大きく見て通報できる（public/js/icon.js）
  function face(avatar, name) { return Icon.el(avatar, { report: true, name }); }
  function btn(label, cls, fn, disabled) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'fr-btn' + (cls ? ' ' + cls : ''); b.textContent = label;
    if (disabled) b.disabled = true; else b.onclick = fn;
    return b;
  }
  // 2回目のタップで実行するボタン（解除・取り消しなど）
  // 押すと画面の真ん中に確認を出す（public/js/sure.js）
  function sureBtn(label, q, fn) {
    return btn(label, 'sub', async () => { if (await Sure.ask(q)) fn(); });
  }
  function row(p, metaHtml, buttons) {
    const r = document.createElement('div'); r.className = 'fr-row';
    const who = document.createElement('div'); who.className = 'who';
    const nm = document.createElement('div'); nm.className = 'nm'; nm.textContent = p.nickname;
    const mt = document.createElement('div'); mt.className = 'meta'; mt.innerHTML = metaHtml;
    who.append(nm, mt);
    const bs = document.createElement('div'); bs.className = 'btns'; bs.append(...buttons);
    r.append(face(p.avatar, p.nickname), who, bs);
    return r;
  }
  const idTown = (p) => '@' + esc(p.username) + (p.town ? ' ・ ' + esc(p.town) : '');
  const empty = (box, text) => { box.innerHTML = `<p class="fr-empty">${esc(text)}</p>`; };

  async function act(path, body, msg) {
    try { const r = await api(path, body); if (msg) toast(typeof msg === 'function' ? msg(r) : msg); } catch (e) { toast(e.message); }
    await load();
  }
  const request = (p) => act('/friends/request', { username: p.username },
    (r) => (r.status === 'friend' ? `${p.nickname}さんと友だちになりました` : `${p.nickname}さんに友だち申請を送りました`));
  const accept = (p) => act('/friends/accept', { userId: p.userId }, `${p.nickname}さんと友だちになりました`);

  function actionFor(p, status) {
    if (status === 'friend') return btn('友だち', 'sub', null, true);
    if (status === 'sent') return btn('申請中', 'sub', null, true);
    if (status === 'incoming') return btn('承認する', '', () => accept(p));
    return btn('申請する', '', () => request(p));
  }

  async function search() {
    const box = $('fr-result'); box.textContent = '';
    const q = lastQuery.replace(/^[@＠]/, '').trim();
    if (!q) return;
    try {
      const r = await api('/friends/search?u=' + encodeURIComponent(q));
      if (r.self) return empty(box, 'これはあなたのユーザー名です');
      if (!r.found) return empty(box, `「@${q}」は見つかりませんでした`);
      box.append(row(r.user, idTown(r.user), [actionFor(r.user, r.status)]));
    } catch (e) { empty(box, e.message); }
  }

  function render() {
    const d = data;
    $('fr-myid').textContent = '@' + d.username;
    $('fr-count').textContent = d.count;
    badge(d.incoming.length);

    const inc = $('fr-incoming'); inc.textContent = '';
    if (!d.incoming.length) empty(inc, '届いている申請はありません');
    d.incoming.forEach((p) => inc.append(row(p, idTown(p), [
      btn('承認', '', () => accept(p)),
      btn('削除', 'sub', () => act('/friends/decline', { userId: p.userId }, '申請を削除しました（相手には知らされません）')),
    ])));

    $('fr-sent-wrap').hidden = !d.sent.length;
    const sent = $('fr-sent'); sent.textContent = '';
    d.sent.forEach((p) => sent.append(row(p, idTown(p), [
      sureBtn('取り消す', { title: '友だち申請を取り消しますか？', ok: '取り消す' }, () => act('/friends/remove', { userId: p.userId }, '申請を取り消しました')),
    ])));

    const sug = $('fr-suggest'); sug.textContent = '';
    if (!d.suggest.length) empty(sug, 'いまはいません');
    d.suggest.forEach((p) => sug.append(row(p, (p.town ? esc(p.town) + ' ・ ' : '') + '地域の部屋', [actionFor(p, 'none')])));

    const list = $('fr-list'); list.textContent = '';
    if (!d.friends.length) empty(list, 'まだ友だちがいません。上から探してみよう');
    d.friends.forEach((p) => {
      const on = p.presence !== 'offline';
      const meta = `<span class="fr-on${on ? '' : ' off'}"></span>${esc(p.presenceText)}` + (p.town ? ' ・ ' + esc(p.town) : '');
      list.append(row(p, meta, [
        p.presence === 'away' ? btn('もどってきて', '', () => PushNotify.send(p.userId, p.nickname)) : btn('さそう', '', () => openInvite(p), !on),
        sureBtn('解除', { title: `${p.nickname}さんを友だちから削除しますか？`, text: '削除したことは相手に通知されません。', ok: '削除' }, () => act('/friends/remove', { userId: p.userId }, `${p.nickname}さんを友だちから外しました`)),
      ]));
    });
  }

  async function load() {
    try { data = await api('/friends'); } catch (e) { return toast(e.message); }
    if (!$('scr-friends').hidden) { render(); search(); }
  }
  async function open() { show('friends'); await load(); }

  // 部屋一覧のボタンに、届いた申請の数を出す
  function badge(n) { $('fr-badge').hidden = !n; $('fr-badge').textContent = n > 9 ? '9+' : String(n); }
  async function refreshBadge() { try { const d = await api('/friends'); data = d; badge(d.incoming.length); } catch { /* ログイン前など */ } }

  // ---------- さそう ----------
  let invTarget = null;
  async function openInvite(p) {
    invTarget = p;
    $('inv-name').textContent = p.nickname + 'さん';
    const box = $('inv-rooms'); box.textContent = '';
    let rooms;
    try { rooms = await api('/rooms'); } catch (e) { return toast(e.message); }
    rooms.forEach((r) => {
      const b = document.createElement('button'); b.type = 'button';
      b.textContent = (r.official ? '【公式】' : '') + r.room_name + (r.visibility === 'friends' ? '（友だちだけ）' : r.visibility === 'code' ? '（コード）' : '');
      b.onclick = async () => {
        try { await api('/friends/invite', { userId: invTarget.userId, roomId: r.room_id }); $('inv-pick').hidden = true; toast(`${invTarget.nickname}さんを「${r.room_name}」にさそいました`); } catch (e) { toast(e.message); }
      };
      box.append(b);
    });
    $('inv-pick').hidden = false;
  }
  $('inv-cancel').onclick = () => ($('inv-pick').hidden = true);

  let invGot = null;
  function invited(v) {
    invGot = v;
    $('inv-text').textContent = `${v.fromName}さんが「${v.roomName}」にさそっています`;
    $('inv-go').textContent = currentRoom != null ? 'いまの部屋を出て入る' : 'その部屋に入る';
    $('inv-got').hidden = false;
  }
  $('inv-later').onclick = () => ($('inv-got').hidden = true);
  $('inv-go').onclick = async () => {
    $('inv-got').hidden = true;
    try {
      const r = await api('/friends/invite/accept', { roomId: invGot.roomId });
      if (currentRoom != null) { Room.stop(); socket.emit('leave'); currentRoom = null; }
      openRoom(r.room_id, r.room_name, r.theme, r.floor_style);
    } catch (e) { toast(e.message); }
  };

  // サーバーからの知らせ
  function update(u) {
    if (u.toast && u.type === 'request') toast(`${u.name}さんから友だち申請が届きました`);
    if (u.toast && u.type === 'accepted') toast(`${u.name}さんが友だち申請を承認しました`);
    if (!$('scr-friends').hidden) load(); else refreshBadge();
  }

  $('to-friends').onclick = open;
  $('fr-back').onclick = () => openLobby();
  $('fr-search').onsubmit = (e) => { e.preventDefault(); lastQuery = $('fr-q').value; search(); };
  $('fr-copy').onclick = async () => {
    const t = $('fr-myid').textContent;
    try { await navigator.clipboard.writeText(t); toast('ユーザー名をコピーしました'); } catch { toast(t); }
  };

  return { open, refreshBadge, update, invited, face };
})();
