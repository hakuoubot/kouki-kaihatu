// 21時の「みんなで勉強タイム」（app.js の $, api, toast, esc, openRoom, currentRoom を使う）
// ・部屋一覧にカード（つぎの回までのカウントダウン／開催中ののこり時間と人数）。タップで集まる部屋へ
// ・集まる部屋の中では、開催中に「のこり○分」を出す
// ・設定の「21時のみんなで勉強タイム」がオンなら、アプリを開いているときに 5分前 と はじまり をお知らせ
window.EventTime = (function () {
  let ev = null, offset = 0, fetchedAt = 0, loading = null;
  const told = new Set(); // 同じお知らせを2回出さない
  const now = () => Date.now() + offset; // サーバーの時計にあわせる
  const pad = (n) => String(n).padStart(2, '0');
  const JST = 9 * 3600000;
  const NEAR = 30 * 60000; // カードを出しはじめる時間（はじまる30分前）
  const ymd = (ms) => new Date(ms + JST).toISOString().slice(0, 10);
  const hm = (ms) => { const d = new Date(ms + JST); return d.getUTCHours() + ':' + pad(d.getUTCMinutes()); };
  const left = (ms) => { const m = Math.max(1, Math.ceil(ms / 60000)); return (m >= 60 ? Math.floor(m / 60) + '時間' : '') + (m % 60 || m < 60 ? (m % 60) + '分' : ''); };

  async function refresh() {
    if (loading) return loading;
    loading = api('/event').then((e) => {
      ev = e; offset = e.serverNow - Date.now(); fetchedAt = Date.now(); render();
    }).catch(() => {}).finally(() => (loading = null));
    return loading;
  }

  function render() {
    const card = $('ev-card');
    if (!ev || !ev.room) { card.hidden = true; return; }
    const t = now(), on = t >= ev.startsAt && t < ev.endsAt, soon = !on && ev.startsAt - t <= 10 * 60000;
    // ずっとは出さない：はじまる30分前から、終わるまでだけ
    if (!on && ev.startsAt - t > NEAR) { card.hidden = true; return; }
    const day = ev.date === ymd(t) ? (new Date(ev.startsAt + JST).getUTCHours() >= 18 ? '今夜' : '今日') : 'あした';
    card.hidden = false;
    card.classList.toggle('live', on);
    card.classList.toggle('soon', soon);
    $('ev-title').textContent = on ? `いま開催中！ ${ev.title}` : `${day} ${hm(ev.startsAt)} ${ev.title}`;
    $('ev-desc').textContent = on ? `${ev.room.room_name}で ${hm(ev.endsAt)}まで ・ のこり${left(ev.endsAt - t)}`
      : `${ev.desc} ・ ${soon ? 'まもなく！ ' : ''}あと${left(ev.startsAt - t)}`;
    $('ev-people').textContent = on ? (ev.room.seated ? `いま${ev.room.seated}人が勉強中 ・ ` : '') + `今回の参加 ${ev.joined ?? 0}人`
      : ev.lastJoined ? `前回は${ev.lastJoined}人で勉強しました` : 'はじめの1人になろう';
    $('ev-go').textContent = on ? '参加する ›' : '部屋をのぞく ›';
  }

  function inRoomBar() {
    const bar = $('ev-bar');
    const t = now();
    const show = !!ev && !!ev.room && currentRoom === ev.room.room_id && t >= ev.startsAt && t < ev.endsAt;
    if (bar.hidden === !show) { if (show) bar.textContent = `${ev.title} のこり${left(ev.endsAt - t)}`; return; }
    bar.hidden = !show;
    if (show) bar.textContent = `${ev.title} のこり${left(ev.endsAt - t)}`;
    Room.relayout();
  }

  function notify() {
    if (!ev || !ev.room) return;
    const t = now(), k = ev.date;
    const inRoom = currentRoom === ev.room.room_id;
    if (ev.notify && t >= ev.startsAt - 5 * 60000 && t < ev.startsAt && !told.has(k + 'pre')) {
      told.add(k + 'pre');
      toast(inRoom ? `あと5分で${ev.title}。席に座って待とう` : `あと5分で${ev.title}。部屋一覧のカードから参加できます`);
    }
    if (ev.notify && t >= ev.startsAt && t < ev.startsAt + 5 * 60000 && !told.has(k + 'start')) {
      told.add(k + 'start');
      toast(inRoom ? `${ev.title}がはじまりました！ ${hm(ev.endsAt)}までがんばろう` : `${ev.title}がはじまりました！ ${ev.room.room_name}に集まろう`);
    }
    if (inRoom && t >= ev.endsAt && t < ev.endsAt + 5 * 60000 && !told.has(k + 'end')) {
      told.add(k + 'end');
      toast(`${ev.title}おつかれさま！ また明日の${hm(ev.startsAt)}に`);
    }
  }

  function tick() {
    if (!ev) return;
    const t = now();
    // 回が切りかわったとき・1分たったら、人数などを取りなおす
    if (t >= ev.endsAt + 60000 || (t >= ev.startsAt && ev.status !== 'live') || Date.now() - fetchedAt > 60000) {
      if (!document.hidden) refresh();
    }
    notify();
    if (!$('scr-lobby').hidden) render();
    inRoomBar();
  }

  $('ev-card').onclick = () => {
    if (!ev || !ev.room) return;
    openRoom(ev.room.room_id, ev.room.room_name, ev.room.theme || '', ev.room.floor_style || '');
  };
  setInterval(tick, 1000);

  return {
    refresh,
    // ホームのアバターのセリフ用：'live'（開催中）/ 'soon'（30分前から）/ null
    phase() { if (!ev || !ev.room) return null; const t = now(); return t >= ev.startsAt && t < ev.endsAt ? 'live' : ev.startsAt - t <= NEAR && t < ev.startsAt ? 'soon' : null; },
    barHeight: () => ($('ev-bar').hidden ? 0 : $('ev-bar').offsetHeight + 6),
    setNotify(on) { if (ev) ev.notify = on; },
  };
})();
