// PWA 用のサービスワーカー（キャッシュはしない。ホーム画面に追加できるようにするのと、プッシュ通知を受けとるため）
self.addEventListener('fetch', () => {});

// プッシュ通知（友だちからの「もどってきて」など。server/push.js が送る）
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || 'StudyNest', {
    body: d.body || '', tag: d.tag || 'studynest', renotify: true,
    icon: '/img/icon-192.png', badge: '/img/icon-192.png', data: { url: d.url || '/' },
  }));
});

// 通知をタップしたら、開いているアプリにもどる（なければ開く）
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || '/', self.location.origin).href;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const w = wins.find((c) => new URL(c.url).origin === self.location.origin);
    if (w) { await w.focus(); return; }
    await self.clients.openWindow(url);
  })());
});
