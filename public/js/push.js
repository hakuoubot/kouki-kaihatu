// プッシュ通知と「もどってきて」（app.js の $, api, toast, socket を使う）
//  ・設定 →「この端末に通知を送る」で、この端末を登録する（ボタンを押したときだけ許可を聞く）
//  ・iPhone は「ホーム画面に追加」して開いたときだけ通知を受けとれる（iOS 16.4 から）
//  ・友だちが勉強の席で画面を閉じているとき（離席中）、部屋や友だちの画面から「もどってきて」を送れる
window.PushNotify = (() => {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const device = () => {
    const ua = navigator.userAgent;
    const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /CrOS/.test(ua) ? 'Chromebook' : 'その他';
    const br = /Edg\//.test(ua) ? 'Edge' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /FxiOS|Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : '';
    return `${os} ${br}`.trim();
  };
  const b64 = (s) => { const p = '='.repeat((4 - (s.length % 4)) % 4); const r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...r].map((c) => c.charCodeAt(0))); };

  async function current() {
    if (!supported) return null;
    const reg = await navigator.serviceWorker.ready;
    return reg.pushManager.getSubscription();
  }
  // 設定画面の「この端末に通知を送る」の表示を決める
  async function draw() {
    const btn = $('st-push'), v = $('st-push-v');
    if (!btn) return;
    btn.disabled = false;
    if (!supported) {
      v.textContent = ios && !standalone ? 'ホーム画面に追加すると使えます' : 'この端末では使えません';
      btn.disabled = !(ios && !standalone);
      return;
    }
    if (Notification.permission === 'denied') { v.textContent = '端末の設定でオフ'; return; }
    v.textContent = (await current()) ? 'オン' : 'オフ';
  }
  async function enable() {
    const { publicKey } = await api('/push/key');
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') throw new Error('通知が許可されませんでした');
    const reg = await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(publicKey) });
    await api('/push/subscribe', { subscription: sub.toJSON(), device: device() });
  }
  async function disable() {
    const sub = await current();
    if (!sub) return;
    await api('/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => {});
    await sub.unsubscribe();
  }
  async function toggle() {
    if (!supported) {
      if (ios && !standalone) $('push-ios').hidden = false; // ホーム画面に追加のしかた
      return;
    }
    try {
      if (await current()) { await disable(); toast('この端末には通知を送りません'); }
      else { await enable(); toast('この端末に通知を送ります'); }
    } catch (e) { toast(e.message); }
    draw();
  }

  // ---------- もどってきて ----------
  async function send(userId, name) {
    try {
      const r = await api('/comeback', { userId });
      toast(r.pushed ? `${name}さんに「もどってきて」を送りました（通知も届きました）` : `${name}さんに「もどってきて」を送りました`);
    } catch (e) { toast(e.message); }
  }
  // 画面を閉じている間に届いた「もどってきて」は、もどってきたときに出す
  let missed = null;
  function received(v) {
    if (document.visibilityState === 'visible') return toast(`${v.from}さんから「もどってきて！」`);
    missed = v.names;
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !missed) return;
    const n = missed; missed = null;
    toast(`${n.slice(0, 2).join('さん・')}さん${n.length > 2 ? 'たち' : ''}が「もどってきて！」と待っていました`);
  });

  if ($('st-push')) $('st-push').onclick = toggle;
  if ($('push-ios-close')) $('push-ios-close').onclick = () => ($('push-ios').hidden = true);
  return { draw, send, received, supported };
})();
