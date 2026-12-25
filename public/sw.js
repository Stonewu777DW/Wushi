// Shows phone notifications and opens the right screen. It caches nothing.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  const { title, body, path, group_id } = event.data.json();
  event.waitUntil(self.registration.showNotification(title, { body, icon: '/icon-192.png', data: { path, group: group_id } }));
});

// The app may be on another group, so the notifications screen switches group first, then opens the path.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = `/notifications?${new URLSearchParams(event.notification.data)}`;
  event.waitUntil(
    self.clients.matchAll({ type: 'window' }).then(async ([open]) => {
      if (!open) return self.clients.openWindow(url);
      await open.focus();
      open.postMessage({ url }); // the running app moves there without reloading
    }),
  );
});
