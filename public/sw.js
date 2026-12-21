/* eslint-disable no-restricted-globals */
/*
 * Jayeandra Association Safe PWA Service Worker
 *
 * Strictly caches immutable static application-shell assets and /offline.html.
 * NEVER caches authentication credentials, Supabase responses, /api/* routes,
 * member records, contribution balances, payment histories, admin data,
 * or Razorpay checkout responses.
 */

const CACHE_VERSION = '__BUILD_CACHE_VERSION__';
const CACHE_NAME = CACHE_VERSION.startsWith('__')
  ? 'jayeandra-shell-v1'
  : CACHE_VERSION;

const DEFAULT_PRECACHE_URLS = [
  '/offline.html',
  '/manifest.json',
  '/favicon.ico',
  '/logo.png',
  '/images/sjsv.jpeg',
  '/icons/favicon-16x16.png',
  '/icons/favicon-32x32.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png',
];

const BUILT_PRECACHE = '__PRECACHE_URLS__';
const PRECACHE_URLS = Array.isArray(BUILT_PRECACHE)
  ? BUILT_PRECACHE
  : DEFAULT_PRECACHE_URLS;

const SAFE_STATIC_PREFIXES = ['/static/', '/icons/', '/images/'];
const SAFE_ROOT_STATIC = new Set([
  '/offline.html',
  '/manifest.json',
  '/favicon.ico',
  '/logo.png',
  '/robots.txt',
]);

function isSafeStaticAsset(url) {
  if (url.origin !== self.location.origin) return false;
  if (SAFE_ROOT_STATIC.has(url.pathname)) return true;
  return SAFE_STATIC_PREFIXES.some((prefix) => url.pathname.startsWith(prefix));
}

function shouldBypass(request, url) {
  if (request.method !== 'GET') return true;
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return true;
  // Never touch cross-origin traffic (Supabase Auth/DB, Razorpay Checkout, EmailJS, CDNs)
  if (url.origin !== self.location.origin) return true;
  // Never cache backend API routes, payment endpoints, webhooks, or health checks
  if (url.pathname === '/sw.js' || url.pathname.startsWith('/api/')) return true;
  // Never intercept authenticated requests carrying Bearer tokens
  if (request.headers.has('authorization')) return true;
  return false;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.allSettled(
        PRECACHE_URLS.map(async (assetUrl) => {
          try {
            const response = await fetch(new Request(assetUrl, { cache: 'reload' }));
            if (response && response.ok && response.type === 'basic') {
              await cache.put(assetUrl, response);
            }
          } catch {
            // Skip missing optional asset cleanly without blocking SW installation
          }
        })
      );
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('jayeandra-') && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event?.data?.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (shouldBypass(request, url)) {
    return;
  }

  // Navigation requests: Network-first so live auth, balances, and routes stay fresh.
  // When offline, serve /offline.html rather than stale dashboard or member HTML.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => {
        const cache = await caches.open(CACHE_NAME);
        const offlinePage = await cache.match('/offline.html');
        return (
          offlinePage ||
          new Response('You are offline. Reconnect to load Jayeandra Association.', {
            status: 503,
            statusText: 'Offline',
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          })
        );
      })
    );
    return;
  }

  // Cache ONLY verified static shell assets (static JS/CSS bundles, icons, logos, offline page).
  if (isSafeStaticAsset(url)) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((response) => {
            if (response && response.ok && response.type === 'basic') {
              cache.put(request, response.clone());
            }
            return response;
          })
          .catch(() => null);

        if (cached) {
          event.waitUntil(networkPromise);
          return cached;
        }

        const networkResponse = await networkPromise;
        return (
          networkResponse ||
          new Response('', { status: 503, statusText: 'Offline' })
        );
      })
    );
  }
});
