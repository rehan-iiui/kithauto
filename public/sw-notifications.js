/* Service Worker notification & background push handlers for Kith */
function getBaseUrl() {
  const scope = self.registration?.scope || '/';
  return scope.endsWith('/') ? scope : `${scope}/`;
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const baseUrl = getBaseUrl();
  const targetUrl = data.chatId
    ? `${baseUrl}?chat=${encodeURIComponent(data.chatId)}`
    : baseUrl;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          return client.focus().then((focused) => {
            if (focused && data.chatId) {
              focused.postMessage({ type: 'OPEN_CHAT', chatId: data.chatId });
            }
            return focused;
          });
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});

self.addEventListener('push', (event) => {
  const baseUrl = getBaseUrl();
  let payload = { title: 'Kith', body: 'New encrypted message', chatId: '' };
  if (event.data) {
    try {
      const json = event.data.json();
      payload = {
        title: json.notification?.title || json.title || 'Kith',
        body: json.notification?.body || json.body || 'New encrypted message',
        chatId: json.data?.chatId || json.chatId || '',
      };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: `${baseUrl}pwa-192x192.png`,
      badge: `${baseUrl}pwa-192x192.png`,
      tag: payload.chatId ? `kith-chat-${payload.chatId}` : 'kith-message',
      renotify: true,
      vibrate: [180, 80, 180],
      data: { chatId: payload.chatId },
    })
  );
});
