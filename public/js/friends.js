// G10 友だち と、部屋にさそう・さそわれる（app.js の $, api, show, toast, esc, me, socket, openLobby, openRoom を使う）
const Friends = (function () {
  let lastQuery = '', data = null;

  // キャラの顔（丸）を描いた canvas
  function face(avatar) {
    const cv = document.createElement('canvas'), d = Math.min(2, window.devicePixelRatio || 1);
    cv.width = 44 * d; cv.height = 44 * d; cv.setAttribute('aria-hidden', 'true');
    if (!avatar) return cv;
    const c = cv.getContext('2d');
    c.setTransform(d, 0, 0, d, 0, 0);
    c.save(); c.beginPath(); c.arc(22, 22, 22, 0, 7); c.clip();
    c.translate(22, 66); c.scale(0.62, 0.62);
    Chara.drawChar(c, Chara.REST, avatar);
    c.restore();
    return cv;
  }
  function btn(label, cls, fn, disabled) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'fr-btn' + (cls ? ' ' + cls : ''); b.textContent = label;
    if (disabled) b.disabled = true; else b.onclick = fn;
    return b;
  }
  // 2回目のタップで実行するボタン（解除・取り消しなど）
  function sureBtn(label, sureLabel, fn) {
    const b = btn(label, 'sub', () => { if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = sureLabel; return; } fn(); });
    return b;
  }
  function row(p, metaHtml, buttons) {
    const r = document.createElement('div'); r.className = 'fr-row';
    const who = document.createElement('div'); who.className = 'who';
    const nm = document.createElement('div'); nm.className = 'nm'; nm.textContent = p.nickname;
    const mt = document.createElement('div'); mt.className = 'meta'; mt.innerHTML = metaHtml;
    who.append(nm, mt);
    const bs = document.createElement('div'); bs.className = 'btns'; bs.append(...buttons);
    r.append(face(p.avatar), who, bs);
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
      sureBtn('取り消す', '本当に取り消す？', () => act('/friends/remove', { userId: p.userId }, '申請を取り消しました')),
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
        btn('さそう', '', () => openInvite(p), !on),
        sureBtn('解除', '本当に解除？', () => act('/friends/remove', { userId: p.userId }, `${p.nickname}さんを友だちから外しました`)),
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

  // ---------- 記録の画面に、友だちの記録を出す ----------
  const WD = ['日', '月', '火', '水', '木', '金', '土'];
  const mins = (m) => (m >= 60 ? Math.floor(m / 60) + '時間' + (m % 60 ? (m % 60) + '分' : '') : m + '分');
  async function timeline() {
    const box = $('lg-friends'); box.textContent = '';
    let list;
    try { list = await api('/friends/timeline'); } catch (e) { return; }
    if (!list.length) { box.innerHTML = '<p class="small">まだありません。友だちが記録をタイムラインに出していると、ここに出ます</p>'; return; }
    list.forEach((s) => {
      const [, mo, da] = s.at.slice(0, 10).split('-').map(Number);
      const wd = WD[new Date(s.at.slice(0, 10) + 'T00:00:00Z').getUTCDay()];
      const r = document.createElement('div');
      const l = document.createElement('span'); l.textContent = `${s.nickname} ・ ${mo}月${da}日（${wd}）${s.at.slice(11)}` + (s.subject ? ` ・ ${s.subject}` : '');
      const b = document.createElement('b'); b.textContent = mins(s.minutes);
      r.append(l, b); box.append(r);
    });
  }
  $('to-log').addEventListener('click', timeline);

  $('to-friends').onclick = open;
  $('fr-back').onclick = () => openLobby();
  $('fr-search').onsubmit = (e) => { e.preventDefault(); lastQuery = $('fr-q').value; search(); };
  $('fr-copy').onclick = async () => {
    const t = $('fr-myid').textContent;
    try { await navigator.clipboard.writeText(t); toast('ユーザー名をコピーしました'); } catch { toast(t); }
  };

  return { open, refreshBadge, update, invited };
})();
