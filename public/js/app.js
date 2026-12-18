// 画面の切りかえと、サーバーとのやりとり
const $ = (id) => document.getElementById(id);
const SCREENS = ['login', 'signup', 'forgot', 'reset', 'gcontact', 'chara', 'lobby', 'room', 'profile', 'log', 'friends', 'gacha', 'closet', 'settings', 'blocks', 'contact', 'notice', 'puzzle', 'quiz'];
const show = (id) => { document.body.dataset.scr = id; if (window.PcNav) PcNav.mark(id); SCREENS.forEach((s) => ($('scr-' + s).hidden = s !== id)); if (id !== 'chara') CharaMaker.close(); window.scrollTo(0, 0); };
let toastTimer;
function toast(t) { const el = $('toast'); el.textContent = t; el.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => (el.hidden = true), 2400); }
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function api(path, body) {
  const res = await fetch('/api' + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'エラーが起きました');
  return data;
}

let me = null, socket = null, currentRoom = null, names = new Map(), actTarget = null, roomAnon = false, roomMembers = [];
let seatedAt = null, awayMs = 0, awaySince = null, timerId = null;

// ---------- ログイン・新規登録 ----------
$('to-signup').onclick = async (e) => {
  e.preventDefault(); show('signup'); suStep(1);
  $('su-code-f').hidden = !(await api('/signup-config')).codeRequired;
  const areas = await api('/areas');
  $('su-area').innerHTML = '<option value="">えらんでください</option>' +
    areas.map((a) => `<option value="${esc(a.area_code)}">${esc(a.area_name)}</option>`).join('');
};
$('to-login').onclick = (e) => { e.preventDefault(); show('login'); };
// ログインID・パスワードを忘れたとき → 登録したメールに送る
$('to-forgot').onclick = (e) => { e.preventDefault(); $('fg-ask').hidden = false; $('fg-sent').hidden = true; show('forgot'); $('fg-mail').focus(); };
document.querySelectorAll('.to-login2').forEach((a) => (a.onclick = (e) => { e.preventDefault(); show('login'); }));
$('fg-btn').onclick = async () => {
  const email = $('fg-mail').value.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return toast('メールアドレスを入れてください');
  $('fg-btn').disabled = true;
  try { await api('/forgot', { email }); $('fg-sent-to').textContent = email; $('fg-ask').hidden = true; $('fg-sent').hidden = false; }
  catch (e) { toast(e.message); } finally { $('fg-btn').disabled = false; }
};
// メールのリンク（/?reset=…）から開いたとき
async function openReset(token) {
  history.replaceState(null, '', '/'); // リンクの文字列をアドレス欄に残さない
  show('reset'); $('rs-form').hidden = true; $('rs-bad').hidden = true;
  try {
    const r = await api('/forgot/check?token=' + encodeURIComponent(token));
    $('rs-id').textContent = r.loginId; $('rs-user').value = r.loginId; $('rs-form').hidden = false; $('rs-pw').focus();
  } catch (e) { $('rs-bad-msg').textContent = e.message; $('rs-bad').hidden = false; }
  $('rs-form').onsubmit = async (ev) => {
    ev.preventDefault();
    const fail = (m) => { $('rs-err').textContent = m; $('rs-err').hidden = false; };
    const pw = $('rs-pw').value;
    if (pw.length < 8 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return fail('8文字以上で、英字と数字をまぜてください');
    if (pw !== $('rs-pw2').value) return fail('2つのパスワードが一致しません');
    try {
      const r = await api('/forgot/reset', { token, password: pw });
      $('li-id').value = r.loginId; $('li-pw').value = ''; show('login'); $('li-pw').focus();
      toast('パスワードを作りなおしました。新しいパスワードでログインしてください');
    } catch (e) { fail(e.message); }
  };
}
$('li-btn').onclick = async () => {
  try { await enter(await api('/login', { loginId: $('li-id').value, password: $('li-pw').value })); } catch (e) { toast(e.message); }
};
// 新規登録は2ステップ（1. アカウント → 2. プロフィール）。1の中身は「次へ」でサーバーに確かめてから進む
function suStep(n) {
  $('su-step1').hidden = n !== 1; $('su-step2').hidden = n !== 2;
  $('su-st1').classList.toggle('on', n === 1); $('su-st2').classList.toggle('on', n === 2);
  $('su-st1').classList.toggle('done', n === 2);
  window.scrollTo(0, 0);
  const first = n === 1 ? ($('su-code-f').hidden ? $('su-id') : $('su-code')) : $('su-user');
  if (document.body.dataset.scr === 'signup') first.focus();
}
const suStep1 = () => ({ loginId: $('su-id').value, password: $('su-pw').value, email: $('su-mail').value, code: $('su-code').value });
$('su-next').onclick = async () => {
  $('su-next').disabled = true;
  try { await api('/signup/check', suStep1()); suStep(2); } catch (e) { toast(e.message); } finally { $('su-next').disabled = false; }
};
$('su-back').onclick = () => suStep(1);
// 1の入力欄でEnterを押したら「次へ」
['su-code', 'su-id', 'su-pw', 'su-mail'].forEach((id) => $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) $('su-next').click(); }));
$('su-btn').onclick = async () => {
  try {
    await enter(await api('/signup', {
      ...suStep1(), username: $('su-user').value,
      nickname: $('su-nick').value, areaCode: $('su-area').value,
      parentConsent: $('su-parent').checked, termsAgreed: $('su-terms').checked,
    }));
  } catch (e) {
    // 1のほうの入力が原因なら（合言葉・ログインIDがあとから使われた など）、1にもどす
    if (/合言葉|ログインID|パスワード|メール/.test(e.message) && !/ユーザー名/.test(e.message)) suStep(1);
    toast(e.message);
  }
};

// 仮パスワードでログインしたら、先に新しいパスワードを決めてもらう（設定の「パスワードを変える」を使う）
function forceNewPassword() {
  return new Promise((done) => {
    const dlg = $('pw'), typed = $('li-pw').value;
    $('pw-form').reset(); $('pw-err').hidden = true;
    $('pw-title').textContent = '新しいパスワードを決めてください';
    $('pw-lead').hidden = false;
    $('pw-old').value = typed; $('pw-old-l').hidden = !!typed; $('pw-cancel').hidden = true;
    dlg.hidden = false; (typed ? $('pw-new') : $('pw-old')).focus();
    new MutationObserver((_, ob) => {
      if (!dlg.hidden) return;
      ob.disconnect(); $('pw-title').textContent = 'パスワードを変える'; $('pw-lead').hidden = true; $('pw-old-l').hidden = false; $('pw-cancel').hidden = false;
      done();
    }).observe(dlg, { attributes: true, attributeFilter: ['hidden'] });
  });
}

async function enter(user) {
  me = { userId: user.userId ?? user.user_id, nickname: user.nickname, avatar: null };
  $('me-name').textContent = me.nickname;
  if (user.mustChange) await forceNewPassword(); // 運営が出した仮パスワードでログインしたとき
  me.avatar = (await api('/avatar')).avatar;
  connect();
  if (window.Contact) Contact.check(); // 運営からの返事が届いていたら知らせる
  if (!me.avatar) return openChara(true); // はじめての人は、先にキャラを作る（G15）
  drawMeFace();
  await openLobby();
  if (window.Gems) Gems.returned(); // ジェムの支払い画面からもどってきたとき
}

// ---------- G15 キャラ作成 ----------
function openChara(first) {
  show('chara');
  CharaMaker.open({
    initial: me.avatar, first,
    async onSave(av) {
      try {
        me.avatar = (await api('/avatar', { avatar: av })).avatar;
        toast(first ? 'キャラができました！' : 'キャラを変えました');
        drawMeFace();
        await openLobby();
      } catch (e) { toast(e.message); }
    },
    onCancel: () => openLobby(),
  });
}
// 部屋一覧の左上に、自分のキャラの顔を出す
function drawMeFace() { Icon.draw($('me-face'), me.avatar, 44); } // 丸アイコン（キャラの顔・なし・写真）

// ---------- 部屋一覧 ----------
async function openLobby() {
  show('lobby');
  if (window.HomeAvatar && me && me.avatar) HomeAvatar.start();
  const [rooms, today, map] = await Promise.all([api('/rooms'), api('/me/today'), api('/map')]);
  JinMap.show(map);
  if (window.EventTime) EventTime.refresh(); // 21時のみんなで勉強タイムのカード
  Friends.refreshBadge();
  if (window.Puzzle) Puzzle.refreshBadge(); // さそわれたパズルの数
  $('today-min').textContent = today.minutes;
  $('today-tk').textContent = today.tickets;
  if (typeof Notice !== 'undefined') Notice.refresh(); // お知らせの赤い数字と、重要なお知らせのポップアップ
  if (!roomCats) roomCats = (await api('/rooms/options')).categories; // カテゴリの一覧（部屋を作る画面と同じ）
  lobbyRooms = rooms;
  renderRooms();
}
// 部屋一覧を書く。ホームには「公式の部屋」と「参加中の部屋」（自分・友だちの部屋、一回入った部屋）だけ出す。
// ほかの「みんな」の部屋は「部屋をさがす」からカテゴリでえらんで見つける
let lobbyRooms = [], roomCats = null, roomCat = 'すべて'; // roomCat = 部屋をさがすで最後にえらんだカテゴリ
const roomCard = (r, canDel = true) => `<li class="${r.official ? 'official' : 'user-made'} ${r.mine && canDel ? 'has-del' : ''}" style="--theme:${esc(Room.bg(r.theme || 'classic'))}">
      <button class="room" data-id="${r.room_id}" data-name="${esc(r.room_name)}" data-theme="${esc(r.theme || '')}" data-floor="${esc(r.floor_style || '')}">
      ${r.official ? '' : `<span class="num">${r.here}人</span>`}
      ${r.official ? '<span class="badge off">★ 公式</span>' : ''}${r.mine ? '<span class="badge mine">自分の部屋</span>' : ''}${r.visibility === 'private' ? '<span class="badge lock">プライベート</span>' : ''}${r.friend ? '<span class="badge fri">友だち</span>' : ''}<b>${esc(r.room_name)}</b>
      ${r.maker ? `<span class="maker">${esc(r.maker)}さんが作った部屋</span>` : ''}
      <span class="desc">${r.description && !r.official ? esc(r.description) + '（勉強中 ' + r.seated + '/' + r.capacity + '席）' : `勉強中 ${r.seated}/${r.capacity}席`}${r.room_code && !r.official ? ` ・ ID <span class="code">${esc(r.room_code)}</span>` : ''}</span>
    </button>${r.mine && canDel ? `<button class="del" type="button" data-del="${r.room_id}" aria-label="${esc(r.room_name)}を消す">消す</button>` : ''}</li>`;
const isMyRoom = (r) => !r.official && (r.mine || r.joined || r.friend || r.visibility !== 'public');
function bindRoomCards(ul, after) {
  ul.querySelectorAll('button.room').forEach((b) => (b.onclick = () => { if (after) after(); openRoom(Number(b.dataset.id), b.dataset.name, b.dataset.theme, b.dataset.floor); }));
}
function renderRooms() {
  const rooms = lobbyRooms;
  const official = rooms.filter((r) => r.official), mine = rooms.filter(isMyRoom);
  $('room-list').innerHTML = (official.length ? '<li class="rl-head off">公式の部屋</li>' + official.map((r) => roomCard(r)).join('') : '')
    + '<li class="rl-head rl-head-row"><span>参加中の部屋</span><button type="button" id="open-find" class="find-btn">部屋をさがす</button></li>'
    + (mine.length ? mine.map((r) => roomCard(r)).join('')
      : '<li class="rl-empty">まだ入った部屋はありません。<br>「部屋をさがす」から、みんなが作った部屋を見つけられます</li>');
  $('open-find').onclick = openFind;
  bindRoomCards($('room-list'));
  // 「消す」→ 画面の真ん中に確認を出す
  $('room-list').querySelectorAll('button[data-del]').forEach((b) => (b.onclick = async () => {
    const r = rooms.find((x) => String(x.room_id) === b.dataset.del);
    if (!(await Sure.ask({ title: `「${r ? r.room_name : ''}」を削除しますか？`, text: 'この操作は取り消せません。', ok: '削除' }))) return;
    try { await api(`/rooms/${b.dataset.del}/delete`, {}); toast('部屋を消しました'); openLobby(); } catch (e) { toast(e.message); }
  }));
}
// 部屋をさがす：カテゴリをプルダウンでえらんで「検索」を押すと、「みんな」が入れる部屋（公式と自分の部屋以外）を出す
function openFind() {
  $('find-cat').innerHTML = ['すべて', ...roomCats].map((c) => opt(c, c === 'すべて' ? 'すべてのカテゴリ' : c)).join('');
  $('find-cat').value = roomCat;
  $('find-list').innerHTML = '<li class="rl-empty">カテゴリをえらんで「検索」を押してください</li>';
  $('find').hidden = false; $('find-cat').focus();
}
$('find-form').onsubmit = (e) => {
  e.preventDefault();
  roomCat = $('find-cat').value;
  const shown = lobbyRooms.filter((r) => !r.official && !r.mine && r.visibility === 'public' && (roomCat === 'すべて' || r.category === roomCat));
  $('find-list').innerHTML = shown.length ? shown.map((r) => roomCard(r, false)).join('')
    : `<li class="rl-empty">${roomCat === 'すべて' ? 'まだだれも部屋を作っていません。' : `「${esc(roomCat)}」の部屋はまだありません。`}<br>「＋ 部屋を作る」から作れます</li>`;
  bindRoomCards($('find-list'), () => ($('find').hidden = true));
};
$('find-close').onclick = () => ($('find').hidden = true);
$('find').addEventListener('click', (e) => { if (e.target.id === 'find') $('find').hidden = true; });

// ---------- 部屋を作る・ルームIDで入る ----------
const THEME_NAMES = { classic: 'いまの部屋', aizu: '会津の雪の夜', washitsu: '和室', library: '図書館', cafe: 'カフェ', attic: '屋根裏',
  school: '夜の教室', train: '只見線の車内', rooftop: '屋上の星空', spring: '春の桜' };
const FLOOR_NAMES = { '': '内装のまま', planks: 'フローリング', parquet: '寄木', stone: '石のタイル', hex: '六角タイル', checker: '白黒の市松',
  carpet: 'じゅうたん', rug: '丸いラグ', concrete: 'コンクリート', grass: '芝生' };
let previewing = false;
const opt = (v, t) => `<option value="${esc(v)}">${esc(t)}</option>`;
$('open-create').onclick = async () => {
  try {
    const o = await api('/rooms/options');
    if (!o.canDesign && o.ownCount >= o.ownMax) return toast(`作れる部屋は${o.ownMax}つまでです。使わない部屋を消してね`);
    $('create-form').reset();
    $('cr-cat').innerHTML = opt('', 'カテゴリをえらぶ') + o.categories.map((c) => opt(c, c)).join('');
    $('cr-design').hidden = !o.canDesign;
    if (o.canDesign) {
      $('cr-theme').innerHTML = o.themes.map((t) => opt(t, THEME_NAMES[t] || t)).join('');
      $('cr-floor').innerHTML = ['', ...o.floors].map((f) => opt(f, FLOOR_NAMES[f] || f)).join('');
    }
    $('create').hidden = false; $('cr-name').focus();
  } catch (e) { toast(e.message); }
};
$('cr-cancel').onclick = () => ($('create').hidden = true);
$('cr-preview').onclick = () => {
  // 管理者が選んだ内装と床を、だれもいない部屋でためしに見る（‹ でもどる）
  previewing = true; $('create').hidden = true;
  $('room-name').textContent = 'ためしに見る：' + THEME_NAMES[$('cr-theme').value]; $('room-id').hidden = true;
  $('room-count').textContent = '';
  $('scr-room').classList.add('preview');
  show('room');
  Room.start($('cr-theme').value, $('cr-floor').value);
  Room.setState([], me.userId); Room.setHiddenSeats([]);
};
$('create-form').onsubmit = async (e) => {
  e.preventDefault();
  const design = !$('cr-design').hidden;
  try {
    const r = await api('/rooms', {
      name: $('cr-name').value, description: $('cr-desc').value, category: $('cr-cat').value,
      visibility: document.querySelector('#create-form input[name=cr-vis]:checked').value,
      ...(design ? { theme: $('cr-theme').value, floor: $('cr-floor').value } : {}),
    });
    $('create').hidden = true;
    if (r.visibility === 'private') { // プライベートの部屋は、ルームIDを見せてから入る
      $('made-note').textContent = 'このIDを教えた人だけが入れます';
      $('made-code').textContent = r.room_code;
      $('made-go').onclick = () => { $('made').hidden = true; openRoom(r.room_id, r.room_name, r.theme, r.floor_style); };
      $('made').hidden = false; openLobby();
    } else {
      toast('部屋を作りました');
      openRoom(r.room_id, r.room_name, r.theme, r.floor_style);
    }
  } catch (err) { toast(err.message); }
};
$('made-copy').onclick = async () => {
  try { await navigator.clipboard.writeText($('made-code').textContent); toast('コピーしました'); } catch { toast('コピーできませんでした'); }
};
$('open-code').onclick = () => { $('code-form').reset(); $('code').hidden = false; $('code-in').focus(); };
$('code-cancel').onclick = () => ($('code').hidden = true);
$('code-form').onsubmit = async (e) => {
  e.preventDefault();
  try {
    const r = await api('/rooms/code', { code: $('code-in').value });
    $('code').hidden = true;
    openRoom(r.room_id, r.room_name, r.theme, r.floor_style);
  } catch (err) { toast(err.message); }
};

// ---------- 自習室 ----------
function connect() {
  if (socket) return;
  socket = io();
  socket.on('state', (s) => {
    if (s.roomId !== currentRoom) return;
    if (s.code) { $('room-id').textContent = 'ID ' + s.code; $('room-id').hidden = false; }
    roomAnon = !!s.anonymous; roomMembers = s.members; // クイズ対戦でさそう相手のアバターに使う
    Room.setState(s.members, me.userId);
    Room.setHiddenSeats(s.hiddenSeats);
    names = new Map(s.members.map((m) => [m.userId, m.nickname]));
    const seated = s.members.filter((m) => m.seat != null).length;
    // はじめての人にだけ、座り方を1行で出す（一度座ったら、もう出さない）
    $('hint').hidden = !!seatedAt || localStorage.getItem('sn_sat') === '1';
    $('room-count').textContent = `${s.members.length}人 ・ 勉強中${seated}`; // 号室は出さない（見えている人数だけ）
    $('room-count').title = s.shards > 1 ? `人が多いので${s.shards}つに分かれています（部屋全体で${s.total}人）。チャットは全体でつながっています` : '';
    renderSide(s.members);
  });
  // だれかが歩いた（その人の位置だけが届く）
  socket.on('moved', (v) => {
    if (v.roomId !== currentRoom || !roomMembers) return;
    const m = roomMembers.find((x) => x.userId === v.userId);
    if (!m) return;
    m.pos = v.pos; m.seat = null;
    Room.setState(roomMembers, me.userId);
  });
  socket.on('sat', () => {
    seatedAt = Date.now(); awayMs = 0; awaySince = null; setSeated(true); localStorage.setItem('sn_sat', '1'); $('hint').hidden = true; toast('着席しました。タイマーが動きはじめます');
    // 教科・内容は、立ち上がったあとの「勉強の記録」で書く
  });
  socket.on('result', (r) => {
    setSeated(false);
    $('res-min').textContent = r.minutes;
    // 1分以上なら「記録に残す？」→ 残すなら時間・教科・内容・タイムラインを書く
    resultRec = r.minutes > 0 && r.sessionId ? { id: r.sessionId, max: r.minutes, min: r.minutes } : null;
    $('res-q').textContent = resultRec ? 'この勉強を記録に残しますか？' : '1分に満たないので、記録はありません';
    $('res-keep').hidden = $('res-drop').hidden = !resultRec;
    $('res-ok').hidden = !!resultRec;
    if (resultRec) {
      resultPick = subjectChips($('res-chips'), r.subject || localStorage.getItem('sn-subject'));
      $('res-memo').value = r.memo || '';
      $('res-share').checked = !!r.share;
      paintResMin();
    }
    $('res-ask').hidden = false; $('res-form').hidden = true;
    $('result').hidden = false;
  });
  socket.on('error_msg', (t) => toast(t));
  socket.on('done_msg', (t) => toast(t));
  socket.on('survey', (q) => {
    $('sv-q').textContent = q.text; $('sv-opts').textContent = '';
    $('sv-opts').classList.toggle('scale', !!q.scale); // 0〜10点の質問は小さいボタンを横にならべる
    q.options.forEach((o, i) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = o;
      b.onclick = () => { socket.emit('survey_answer', { questionNo: q.questionNo, answerNo: i + 1 }); $('survey').hidden = true; };
      $('sv-opts').append(b); });
    setTimeout(() => ($('survey').hidden = false), 900); // 座ってひと息ついてから出す
  });
  socket.on('survey_help', (t) => { $('sv-help-text').textContent = t; $('sv-help').hidden = false; });
  socket.on('chat_log', (list) => { $('chat-log').innerHTML = ''; list.forEach(addChat); });
  socket.on('chat', (c) => { addChat(c); Room.say(c.userId, c.body); });
  socket.on('stamp', (s) => {
    Room.fx(s.to, 'cheer');
    if (s.to === me.userId && !s.quiet) toast(`${s.fromName}さんから「${s.label}」が届きました`);
    if (s.from === me.userId) toast(`「${s.label}」を送りました`);
  });
  socket.on('friend_update', (u) => Friends.update(u));
  socket.on('contact_reply', () => window.Contact && Contact.replied());
  socket.on('friend_invite', (v) => Friends.invited(v));
  socket.on('puzzle_update', (u) => Puzzle.update(u));
  socket.on('puzzle_invite', (v) => Puzzle.invited(v));
  if (window.Quiz) Quiz.bind(socket); // クイズ対戦の申し込み・試合の進行
  socket.on('kicked', () => { toast('別の画面でこの部屋に入りました'); leaveRoom(); });
  socket.on('connect', () => { if (currentRoom != null) socket.emit('join', currentRoom); }); // つながり直したら入り直す
}

function openRoom(id, name, theme, floor) {
  currentRoom = id;
  $('room-name').textContent = name; $('room-id').hidden = true; // ルームIDは state で届く
  $('room-title').classList.remove('copied');
  show('room');
  $('chat-log').innerHTML = '';
  Room.start(theme, floor);
  setSeated(false);
  socket.emit('join', id);
}
function leaveRoom() {
  $('survey').hidden = true;
  if (currentRoom != null) socket.emit('leave');
  currentRoom = null;
  Room.stop();
  setSeated(false);
  openLobby();
}
$('back-lobby').onclick = () => {
  if (!previewing) return leaveRoom();
  previewing = false; Room.stop(); $('scr-room').classList.remove('preview');
  show('lobby'); $('create').hidden = false; // 作る画面にもどる（入力はそのまま）
};
// 部屋一覧（自習室の中）：いま入れる部屋を出し、押すとその部屋へ移る。「退出」はホームへもどる
// カテゴリでしぼりこめる（ホームの「部屋をさがす」と同じ）。部屋はホームと同じカードで出す
let pickRooms = [];
function renderPick() {
  const ul = $('rp-list'), cat = $('rp-cat').value || 'すべて';
  const shown = pickRooms.filter((r) => cat === 'すべて' || r.category === cat);
  ul.innerHTML = shown.map((r) => roomCard(r, false)).join('')
    || `<li class="rl-empty">${cat === 'すべて' ? '入れる部屋がありません' : `「${esc(cat)}」の部屋はありません`}</li>`;
  const here = ul.querySelector(`button.room[data-id="${currentRoom}"]`);
  if (here) { here.disabled = true; here.setAttribute('aria-current', 'true'); here.closest('li').classList.add('here'); here.querySelector('.num')?.remove(); here.insertAdjacentHTML('afterbegin', '<span class="here-tag">いまここ</span>'); }
  ul.querySelectorAll('button.room:not([disabled])').forEach((b) => (b.onclick = () => {
    $('room-pick').hidden = true;
    $('survey').hidden = true; $('room-menu').hidden = true;
    if (currentRoom != null) socket.emit('leave'); // 座っていたら、ここまでの記録が保存される
    Room.stop(); setSeated(false);
    openRoom(Number(b.dataset.id), b.dataset.name, b.dataset.theme, b.dataset.floor);
  }));
}
$('room-switch').onclick = async () => {
  const ul = $('rp-list'); ul.innerHTML = '<li class="small">読みこみ中…</li>'; $('room-pick').hidden = false;
  try { pickRooms = await api('/rooms'); } catch (e) { ul.innerHTML = ''; return toast(e.message); }
  const cats = roomCats || [...new Set(pickRooms.map((r) => r.category).filter(Boolean))];
  $('rp-cat').innerHTML = ['すべて', ...cats].map((c) => opt(c, c === 'すべて' ? 'すべてのカテゴリ' : c)).join('');
  $('rp-cat').value = 'すべて';
  renderPick();
};
$('rp-form').onsubmit = (e) => { e.preventDefault(); renderPick(); };
$('rp-close').onclick = () => ($('room-pick').hidden = true);
$('room-pick').addEventListener('click', (e) => { if (e.target.id === 'room-pick') $('room-pick').hidden = true; });
// 部屋の名前を押すと、ルームIDをコピーする（友だちに教えると、その人も「ルームIDで入る」から入れる）
$('room-title').onclick = async () => {
  const id = $('room-id').hidden ? '' : $('room-id').textContent.replace(/^ID /, '');
  if (!id) return;
  try { await navigator.clipboard.writeText(id); toast(`ルームID ${id} をコピーしました`); } catch { toast(`ルームIDは ${id} です`); }
};
$('stand-btn').onclick = () => socket.emit('stand');
// ---------- 勉強おわり：記録に残す？ → 時間・教科・内容・タイムライン ----------
function paintResMin() {
  $('res-edit-min').textContent = resultRec.min;
  $('result').querySelectorAll('.res-time .tm').forEach((b) => {
    const d = Number(b.dataset.d);
    b.disabled = d > 0 ? resultRec.min >= resultRec.max : resultRec.min <= 1;
  });
}
$('result').querySelectorAll('.res-time .tm').forEach((b) => (b.onclick = () => {
  resultRec.min = Math.max(1, Math.min(resultRec.max, resultRec.min + Number(b.dataset.d)));
  paintResMin();
}));
$('res-ok').onclick = () => ($('result').hidden = true);
$('res-keep').onclick = () => { $('res-ask').hidden = true; $('res-form').hidden = false; };
$('res-back').onclick = () => { $('res-form').hidden = true; $('res-ask').hidden = false; };
$('res-drop').onclick = async () => {
  const rec = resultRec; $('result').hidden = true;
  try { await api(`/records/${rec.id}/finish`, { keep: false }); toast('今回の勉強は記録しませんでした'); }
  catch (e) { toast(e.message); }
};
$('res-save').onclick = async () => {
  const rec = resultRec, subject = resultPick();
  const body = { keep: true, minutes: rec.min, subject, memo: $('res-memo').value.trim(), share: $('res-share').checked };
  $('res-save').disabled = true;
  try {
    const r = await api(`/records/${rec.id}/finish`, body);
    if (subject) localStorage.setItem('sn-subject', subject);
    $('result').hidden = true;
    toast(`記録しました${r.shared ? '（タイムラインに出しました）' : ''}${r.tickets ? `・チケット ${r.tickets}枚` : ''}`);
  } catch (e) { toast(e.message); } finally { $('res-save').disabled = false; }
};

// ---------- 教科のチップ（勉強おわりの「勉強の記録」で使う） ----------
let resultRec = null, resultPick = () => null;
// 教科のチップを box に出す。教科はえらばなくてもよい（いちばん左の「教科なし」）。えらんでいる教科を返す関数を返す
function subjectChips(box, selected) {
  let cur = selected || null;
  box.textContent = '';
  const chips = [[null, '教科なし'], ...Subjects.LIST.map((n) => [n, n])];
  const paint = () => box.querySelectorAll('button').forEach((x, i) => x.setAttribute('aria-pressed', String(chips[i][0] === cur)));
  chips.forEach(([value, label]) => {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = label;
    b.onclick = () => { cur = cur === value ? null : value; paint(); };
    box.append(b);
  });
  paint();
  return () => cur;
}
// ---------- チャット ----------
function addChat(c) {
  const li = document.createElement('li');
  if (c.userId === me.userId) li.className = 'me';
  const b = document.createElement('b'); b.textContent = c.nickname;
  li.append(b, document.createTextNode(c.body)); // textContent なので HTML は効かない
  $('chat-log').append(li);
  while ($('chat-log').children.length > 50) $('chat-log').firstChild.remove();
  $('chat-log').scrollTop = $('chat-log').scrollHeight;
}
$('sv-help-close').onclick = () => ($('sv-help').hidden = true);
$('sv-skip').onclick = () => { socket.emit('survey_skip'); $('survey').hidden = true; };
$('chat-form').onsubmit = (e) => {
  e.preventDefault();
  const t = $('chat-in').value.trim();
  if (!t) return;
  socket.emit('chat', t); $('chat-in').value = '';
};
$('chat-min').onclick = () => {
  const min = $('chat').classList.toggle('min');
  $('chat-min').textContent = min ? '+' : '−';
  $('chat-min').setAttribute('aria-expanded', String(!min));
  $('chat-min').setAttribute('aria-label', min ? 'チャットを開く' : 'チャットを閉じる');
  Room.relayout();
};
// 自習室のメニュー（パズル・クイズ）。パズルを開いても部屋からは出ない（席とタイマーはそのまま）
$('room-menu-btn').onclick = () => { $('room-menu').hidden = false; $('to-puzzle').focus(); };
$('rm-close').onclick = () => ($('room-menu').hidden = true);
$('room-menu').addEventListener('click', (e) => { if (e.target.id === 'room-menu') $('room-menu').hidden = true; });
function backToRoom() { $('room-menu').hidden = true; show('room'); Room.relayout(); }
// パソコンでチャットをたたんだとき、右上に出る「チャットを開く」
$('side-close').onclick = () => { if (!$('chat').classList.contains('min')) $('chat-min').onclick(); };
$('chat-open').onclick = () => { $('chat-min').onclick(); $('chat-in').focus(); };

// ---------- 人をタップ → がんばれ / ブロック / 通報 ----------
function openAct(userId, name) {
  actTarget = { userId, name }; $('act-name').textContent = name + 'さん'; $('act').hidden = false;
  $('act-quiz').hidden = roomAnon; // 全国（名前を出さない）の部屋では、人に申し込めない（CPUとはできる）
  // お試し用のボット（運営が今だけ出している）には、スタンプだけ送れる
  const bot = !!roomMembers.find((m) => m.userId === userId)?.bot;
  $('act-bot').hidden = !bot;
  $('act-quiz').hidden ||= bot; document.querySelector('#act .act-row').hidden = bot;
  // 友だち申請（全国の部屋ではできない）。いまの関係をサーバーに聞いてボタンを出す
  const fb = $('act-friend'); fb.hidden = true;
  if (bot) return;
  socket.emit('friend_status', userId, (st) => {
    if (actTarget?.userId !== userId || st === 'unavailable') return;
    fb.hidden = false; fb.disabled = st === 'friend' || st === 'sent';
    fb.textContent = { friend: 'もう友だちです', sent: '友だち申請中です', incoming: '友だち申請を承認する', none: '友だち申請する' }[st];
  });
}
$('act-friend').onclick = () => {
  const t = actTarget; $('act').hidden = true;
  socket.emit('friend_request', t.userId, (r) => {
    if (r.error) return toast(r.error);
    toast(r.status === 'friend' ? `${t.name}さんと友だちになりました` : `${t.name}さんに友だち申請を送りました`);
  });
};
document.querySelectorAll('#act [data-stamp]').forEach((b) => (b.onclick = () => {
  socket.emit('stamp', { to: actTarget.userId, type: Number(b.dataset.stamp) }); $('act').hidden = true;
}));
$('act-close').onclick = () => ($('act').hidden = true);
$('act-block').onclick = async () => {
  const t = actTarget;
  if (!(await Sure.ask({ title: `${t.name}さんをブロックしますか？`, text: '相手のチャットやスタンプが表示されなくなります。ブロックしたことは相手に通知されません。', ok: 'ブロック' }))) return;
  socket.emit('block', t.userId); $('act').hidden = true;
};
$('act-report').onclick = () => {
  $('act').hidden = true; $('rep-name').textContent = actTarget.name + 'さん';
  $('report-form').reset(); $('rep-detail').hidden = true; $('report').hidden = false;
};
// 「その他」をえらんだときだけ書きこみ欄を出す
$('report-form').addEventListener('change', (e) => {
  if (e.target.name !== 'reason') return;
  $('rep-detail').hidden = e.target.value !== '9';
  if (!$('rep-detail').hidden) $('rep-detail').focus();
});
$('rep-cancel').onclick = () => ($('report').hidden = true);
$('report-form').onsubmit = (e) => {
  e.preventDefault();
  const r = document.querySelector('#report-form input[name=reason]:checked');
  if (!r) return toast('理由をえらんでください');
  const other = r.value === '9';
  if (other && !$('rep-detail').value.trim()) { $('rep-detail').focus(); return toast('詳細を入力してください'); }
  socket.emit('report', { to: actTarget.userId, reason: Number(r.value), detail: other ? $('rep-detail').value.trim() : '', alsoBlock: $('rep-block').checked });
  $('report').hidden = true;
};
const resetBlockBtn = () => { $('act-block').dataset.sure = ''; $('act-block').textContent = 'ブロック'; };
new MutationObserver(resetBlockBtn).observe($('act'), { attributes: true, attributeFilter: ['hidden'] });

// ---------- パソコン（横に広い画面）のとき ----------
// 左のメニュー（#pc-nav）。押すと、スマホで部屋一覧のボタンを押したときと同じ画面を開く
window.PcNav = (() => {
  const GO = { profile: 'to-profile', log: 'to-log', friends: 'to-friends', gacha: 'to-gacha', closet: 'to-closet' };
  const PARENT = { settings: 'profile', blocks: 'profile', contact: 'profile', puzzle: 'lobby', notice: 'lobby' }; // 設定などはプロフィールの中の画面
  const btns = [...document.querySelectorAll('#pc-nav [data-go]')];
  btns.forEach((b) => (b.onclick = () => { const g = b.dataset.go; if (g === 'lobby') openLobby(); else $(GO[g]).onclick(); }));
  // バッジ（友だち申請・パズルのさそい・お知らせ）は部屋一覧のバッジと同じにする
  document.querySelectorAll('[data-badge]').forEach((nb) => {
    const src = $(nb.dataset.badge);
    const sync = () => { nb.hidden = src.hidden; nb.textContent = src.textContent; };
    new MutationObserver(sync).observe(src, { attributes: true, childList: true, characterData: true, subtree: true }); sync();
  });
  return { mark(id) { let k = PARENT[id] || id;
    if (k === 'profile' && !window.matchMedia('(min-width: 960px)').matches) k = 'lobby'; // スマホのタブにはプロフィールがないので、ホームを光らせる
    btns.forEach((b) => (b.dataset.go === k ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'))); } };
})();
// スマホでは下のタブにプロフィールがないので、左上の自分の顔と名前を押すとプロフィールを開く
{ const mb = document.querySelector('#scr-lobby .me-btn');
  mb.setAttribute('role', 'button'); mb.tabIndex = 0; mb.setAttribute('aria-label', 'プロフィールを開く');
  mb.onclick = () => $('to-profile').onclick();
  mb.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); mb.onclick(); } }; }
// 自習室の右に「いまいる人」とチャットを出す。スマホでは今までどおり下にチャット
const wide = window.matchMedia('(min-width: 960px)');
function placeChat() {
  const chat = $('chat');
  if (wide.matches) $('room-side').appendChild(chat);
  else document.querySelector('.room-bottom').prepend(chat);
  Room.relayout();
}
wide.addEventListener('change', placeChat);
function renderSide(members) {
  const ul = $('side-list'); ul.innerHTML = '';
  $('side-count').textContent = members.length + '人';
  const order = (m) => (m.userId === me.userId ? 0 : m.seat != null && !m.away ? 1 : m.seat != null ? 2 : 3);
  [...members].sort((x, y) => order(x) - order(y)).forEach((m) => {
    const li = document.createElement('li');
    const b = document.createElement('button'); b.type = 'button';
    const st = m.seat == null ? ['立っている', 'stand'] : m.away ? ['離席中', 'away'] : ['勉強中', 'on'];
    const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = m.nickname + (m.userId === me.userId ? '（あなた）' : '');
    const tag = document.createElement('span'); tag.className = 'st ' + st[1]; tag.textContent = st[0];
    b.append(nm, tag);
    if (m.userId === me.userId) b.disabled = true;
    else { b.onclick = () => openAct(m.userId, m.nickname); b.setAttribute('aria-label', `${m.nickname}さん（${st[0]}）。がんばれ・友だち申請など`); }
    li.appendChild(b); ul.appendChild(li);
  });
}

JinMap.init($('jin-map'), $('jin-info'));
Room.init($('room-canvas'), {
  insets: () => { const t = document.querySelector('.room-top'); return { top: t.offsetTop + t.offsetHeight + 8 + (window.EventTime ? EventTime.barHeight() : 0), bottom: document.querySelector('.room-bottom').offsetHeight + 8 }; },
  onPersonTap: openAct,
  onFloorTap(x, y) {
    if (seatedAt) { toast('いまは勉強中です。立ち上がってから歩いてね'); return false; }
    if (socket && currentRoom != null && !previewing) socket.emit('move', { x, y });
  },
  onSeatTap(seatNo, taken) {
    if (seatedAt) return toast('いまは勉強中です。立ち上がってから移動してね');
    if (taken) return toast('その席はほかの人が使っています');
    socket.emit('sit', seatNo);
  },
});

function setSeated(on) {
  $('timer-box').hidden = !on;
  $('hint').hidden = on;
  Room.relayout();
  clearInterval(timerId);
  if (!on) { seatedAt = null; return; }
  tick(); timerId = setInterval(tick, 1000);
}
const pad = (n) => String(n).padStart(2, '0');
function tick() {
  if (!seatedAt) return;
  const now = Date.now();
  const sec = Math.floor((now - seatedAt - awayMs - (awaySince ? now - awaySince : 0)) / 1000);
  $('timer').textContent = `${Math.floor(sec / 3600)}:${pad(Math.floor(sec % 3600 / 60))}:${pad(sec % 60)}`;
  $('timer-sub').textContent = `次のチケットまで ${30 - Math.floor(sec / 60) % 30}分`;
}

// 画面を閉じている間はタイマーを止める（サーバーでも同じように止めています）
document.addEventListener('visibilitychange', () => {
  const visible = document.visibilityState === 'visible';
  if (socket && currentRoom != null) socket.emit('visibility', visible);
  if (!seatedAt) return;
  if (!visible && !awaySince) awaySince = Date.now();
  if (visible && awaySince) { awayMs += Date.now() - awaySince; awaySince = null; tick(); }
});

const resetToken = new URLSearchParams(location.search).get('reset');
if (resetToken) openReset(resetToken);
else api('/me').then(enter).catch(() => show('login'));
placeChat();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');
