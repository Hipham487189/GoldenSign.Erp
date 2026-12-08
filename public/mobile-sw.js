self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', event => {
  let duLieu = {};
  try {
    duLieu = event.data ? event.data.json() : {};
  } catch (_) {
    duLieu = { title: 'Golden Sign ERP', body: event.data ? event.data.text() : 'Bạn có thông báo mới' };
  }

  const tieuDe = duLieu.title || 'Golden Sign ERP';
  const tuyChon = {
    body: duLieu.body || 'Bạn có thông báo mới',
    icon: '/public/img/goldensign-logo.png',
    badge: '/public/img/goldensign-logo.png',
    tag: `gs-notif-${duLieu.id || Date.now()}`,
    data: { url: duLieu.url || '/mobile?moThongBao=1', id: duLieu.id || '' }
  };

  const tacVu = [self.registration.showNotification(tieuDe, tuyChon)];
  if (self.navigator && typeof self.navigator.setAppBadge === 'function') {
    const soBadge = Math.max(1, Number(duLieu.badge) || 1);
    tacVu.push(self.navigator.setAppBadge(soBadge).catch(() => {}));
  }

  event.waitUntil(Promise.all(tacVu));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const urlDich = event.notification.data?.url || '/mobile?moThongBao=1';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(dsCuaSo => {
      for (const cuaSo of dsCuaSo) {
        if (cuaSo.url && cuaSo.url.includes('/mobile') && 'focus' in cuaSo) {
          cuaSo.postMessage({ loai: 'MO_THONG_BAO', id: event.notification.data?.id || '' });
          return cuaSo.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(urlDich);
      }
      return undefined;
    })
  );
});
