/* Custom notification click & action handler loaded by VitePWA Workbox Service Worker */

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const action = event.action || 'open';
  const isSilentAction =
    action === 'snooze_10' ||
    action === 'snooze_60' ||
    action === 'snooze' ||
    action === 'taken' ||
    action === 'skip';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        client.postMessage({
          type: 'NOTIFICATION_ACTION',
          action,
          data,
        });
        if (!isSilentAction && 'focus' in client) {
          return client.focus();
        }
        return undefined;
      }
      if (!isSilentAction && self.clients.openWindow) {
        return self.clients.openWindow('/');
      }
      return undefined;
    })
  );
});
