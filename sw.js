
const CACHE_VERSION = 'gi-v8.645.0';
const CACHE_STATIC  = `${CACHE_VERSION}-static`;
const CACHE_DATA    = `${CACHE_VERSION}-data`;

const STATIC_PRECACHE = [
  '/assets/dashboard.css?v=8.620.0',
  '/assets/news-view.css?v=1.0.0',
  '/assets/news-view.js?v=1.0.0',
  '/assets/derivatives-view.css?v=1.1.0',
  '/assets/derivatives-view.js?v=1.1.0',
  '/assets/command-bar.css?v=8.491.5',
  '/assets/pair-detail.css?v=3.0.0',
  '/assets/showcase.css?v=0.8.5',
  '/assets/risk-composite.js?v=1.1.0',
  '/assets/esi-core.js?v=1.3.0',
  '/assets/sentiment.js?v=0.10.0',
  '/assets/dashboard.js?v=8.634.0',
  '/assets/pair-detail.js?v=3.0.0',
  '/assets/rotation.js?v=1.1.0',
  '/assets/cot-dealer.js?v=1.2.0',
  '/assets/showcase-multi.js?v=0.12.0',
  '/assets/showcase.js?v=0.9.15',
  '/assets/command-bar.js?v=8.638.0',
  '/assets/data-base.js?v=1.1.0',
  '/assets/gi-auth.js?v=1.7.9',
  '/assets/gi-overview.js?v=2.0.1',
  '/assets/fx-websocket.js?v=1.0.7',
  '/assets/cot-modal-chart.js?v=8.590.0',
  '/assets/cb-rates-modal.js?v=8.0.10',
  '/assets/real-carry-modal.js?v=2.7.13',
  '/assets/corr-modal.js?v=2.7.0',
  '/assets/yc-modal.js?v=8.590.12',
  '/assets/heatmap-modal.js?v=2.7.0',
  '/assets/econ-surprises-modal.js?v=1.4.3',
  '/assets/onboarding.js?v=7.89.13',
  '/assets/layout-resizer.js?v=1.0.2',
  '/assets/feed.js?v=1.0.2',
  '/assets/share.js?v=1.1.2',
  '/assets/inline-panel.js?v=1.4.2',
  '/assets/calendar-panel.js?v=1.21.5',
  '/assets/econ-matrix.js?v=2.6.12',
  '/assets/capital-flows.js?v=2.2.3',
  '/assets/version-tag.js?v=1.0.0',
  '/assets/gdpr.js',
  '/assets/sw-register.js',
  '/favicon.ico',
  '/favicon-32x32.png',
  '/favicon-192x192.png',
  '/apple-touch-icon.png',
  '/manifest.json',
];

const DATA_PATH_PREFIXES = [
  '/ai-analysis/',
  '/bond2y-data/',
  '/bond10y-data/',
  '/calendar-data/',
  '/capital-flows-data/',
  '/cot-data/',
  '/dtcc-data/',
  '/economic-data/',
  '/extended-data/',
  '/fair-value-data/',
  '/fx-data/',
  '/growth-differential-data/',
  '/intraday-data/',
  '/meetings-data/',
  '/news-data/',
  '/ofr-fsi-data/',
  '/ohlc-data/',
  '/rates/',
  '/research-data/',
  '/rr-data/',
  '/seasonality-data/',
  '/sentiment-data/',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_STATIC).then(cache => cache.addAll(STATIC_PRECACHE))
  );
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(k => k !== CACHE_STATIC && k !== CACHE_DATA)
          .map(k => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

const DATA_ORIGIN = 'https://raw.githubusercontent.com';
const SWR_DATA_PREFIXES = ['/ohlc-data/', '/cot-data/', '/rr-data/', '/fair-value-data/'];
const SWR_MAX_AGE_MS = 60 * 60 * 1000;
const DATA_ORIGIN_PATH_PREFIX = '/GlobalInvesting/gi-datasets/main';

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);

  if (request.method !== 'GET') return;

  const isCrossOriginData = url.origin === DATA_ORIGIN && url.pathname.startsWith(DATA_ORIGIN_PATH_PREFIX);

  if (url.origin !== self.location.origin && !isCrossOriginData) return;

  const dataPathname = isCrossOriginData ? url.pathname.slice(DATA_ORIGIN_PATH_PREFIX.length) : url.pathname;

  const isData = DATA_PATH_PREFIXES.some(p => dataPathname.startsWith(p));

  const isEntryPoint = !isCrossOriginData && (url.pathname === '/' || url.pathname === '/index.html');

  const useSwr = isData && isCrossOriginData && request.cache !== 'no-store' && request.cache !== 'reload' &&
    SWR_DATA_PREFIXES.some(p => dataPathname.startsWith(p));

  if (useSwr) {
    event.respondWith(
      caches.open(CACHE_DATA).then(cache => cache.match(request).then(cached => {
        const cachedAt = cached ? Number(cached.headers.get('x-gi-cached-at')) : 0;
        const fresh = cached && cachedAt && (Date.now() - cachedAt) < SWR_MAX_AGE_MS;
        const refresh = fetch(request).then(response => {
          if (!response.ok) return response;
          const copy = response.clone();
          copy.blob().then(blob => {
            const headers = new Headers(copy.headers);
            headers.set('x-gi-cached-at', String(Date.now()));
            cache.put(request, new Response(blob, { status: copy.status, statusText: copy.statusText, headers }));
          }).catch(() => {});
          return response;
        });
        if (fresh) {
          event.waitUntil(refresh.catch(() => {}));
          return cached;
        }
        return refresh.catch(() => cached || Response.error());
      }))
    );
    return;
  }

  if (isEntryPoint || isData) {
    event.respondWith(
      fetch(request)
        .then(response => {
          if (response.ok) {
            const clone = response.clone();
            const cacheName = isData ? CACHE_DATA : CACHE_STATIC;
            caches.open(cacheName).then(cache => cache.put(request, clone));
          }
          return response;
        })
        .catch(() => caches.match(request))
    );
  } else {
    event.respondWith(
      caches.match(request).then(cached => {
        const networkFetch = fetch(request).then(response => {
          if (response.ok) {
            const clone = response.clone();
            caches.open(CACHE_STATIC).then(cache => cache.put(request, clone));
          }
          return response;
        }).catch(() => {});
        return cached || networkFetch;
      })
    );
  }
});

self.addEventListener('push', event => {
  var data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) {  }

  var title   = data.title   || 'COT Report Updated';
  var body    = data.body    || 'CFTC data for GBP, EUR, JPY & AUD is now live.';
  var url     = data.url     || '/';
  var icon    = data.icon    || '/favicon-192x192.png';
  var badge   = data.badge   || '/favicon-32x32.png';

  event.waitUntil(
    self.registration.showNotification(title, {
      body:  body,
      icon:  icon,
      badge: badge,
      tag:   'cot-update',
      renotify: false,
      data:  { url: url }
    })
  );
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  var targetUrl = (event.notification.data && event.notification.data.url)
    ? event.notification.data.url
    : '/';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      for (var i = 0; i < list.length; i++) {
        var c = list[i];
        if (c.url.includes('global-investing.pages.dev') && 'focus' in c) {
          return c.focus();
        }
      }
      if (clients.openWindow) return clients.openWindow(targetUrl);
    })
  );
});
