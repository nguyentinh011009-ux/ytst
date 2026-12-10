const CACHE_NAME = 'mc-ops-pwa-v3';
const PRECACHE_URLS = [
  '/mindcare/ops-pwa/pwa-192x192.png?v=3',
  '/mindcare/ops-pwa/pwa-512x512.png?v=3',
  '/mindcare/ops-pwa/pwa-maskable-512x512.png?v=3',
  '/mindcare/ops-pwa/apple-touch-icon-180x180.png?v=3',
  '/mindcare/specialist.webmanifest',
  '/mindcare/admin.webmanifest'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => Promise.allSettled(PRECACHE_URLS.map((u) => cache.add(u))))
      .catch(() => {})
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    Promise.all([
      self.clients.claim(),
      caches
        .keys()
        .then((keys) =>
          Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
        )
    ])
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith('/mindcare')) return;
  if (url.pathname.startsWith('/mindcare/api')) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(async () => {
        const cached = await caches.match(req);
        if (cached) return cached;
        if (req.mode === 'navigate') {
          const shell = await caches.match('/mindcare/');
          if (shell) return shell;
        }
        return Response.error();
      })
  );
});

self.addEventListener('push', (event) => {
  let payload = {
    title: 'Thông báo Tâm lý học đường',
    body: 'Bạn có cập nhật mới cần kiểm tra.',
    url: '/mindcare/?portal=chuyen-vien',
    tag: `mc-push-${Date.now()}`,
    kind: 'ticket',
    urgent: false,
    requireInteraction: false
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = {
          ...payload,
          ...parsed
        };
      }
    } catch {
      const text = event.data.text();
      if (text) payload.body = text;
    }
  }

  const isUrgent = Boolean(
    payload.urgent || payload.kind === 'voice_call' || payload.kind === 'emergency_alert'
  );
  const title = String(payload.title || 'Thông báo Tâm lý học đường').slice(0, 140);
  const options = {
    body: String(payload.body || 'Có yêu cầu mới trong hệ thống.').slice(0, 260),
    icon: '/mindcare/ops-pwa/pwa-192x192.png?v=3',
    badge: '/mindcare/ops-pwa/pwa-192x192.png?v=3',
    tag: String(payload.tag || `mc-push-${Date.now()}`),
    renotify: isUrgent,
    requireInteraction: Boolean(payload.requireInteraction || isUrgent),
    vibrate: isUrgent ? [260, 120, 260, 120, 420] : [140, 80, 140],
    data: {
      url:
        typeof payload.url === 'string' && payload.url.startsWith('/mindcare')
          ? payload.url
          : '/mindcare/?portal=chuyen-vien',
      kind: payload.kind || 'ticket'
    }
  };

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, options),
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
        for (const client of clients) {
          if (client.url.includes('/mindcare')) {
            client.postMessage({
              type: 'MC_PUSH_RECEIVED',
              kind: payload.kind,
              urgent: isUrgent,
              title
            });
          }
        }
      })
    ])
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawTargetUrl =
    event.notification && event.notification.data && event.notification.data.url
      ? String(event.notification.data.url)
      : '/mindcare/?portal=chuyen-vien';
  const targetUrl = rawTargetUrl.startsWith('/mindcare')
    ? rawTargetUrl
    : '/mindcare/?portal=chuyen-vien';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients) => {
      for (const client of clients) {
        if (client.url.includes('/mindcare') && 'focus' in client) {
          await client.focus();
          if ('navigate' in client && typeof client.navigate === 'function') {
            try {
              await client.navigate(targetUrl);
            } catch {
              // Ignore cross-hash navigation error; focus is enough
            }
          }
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.includes('/mindcare')) {
          client.postMessage({ type: 'MC_PUSH_RESUBSCRIBE' });
        }
      }
    })
  );
});

