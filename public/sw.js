/* Incubation LMS service worker: app-shell caching + push notifications.
 *
 * - Pages (navigations): network first, so a new deploy is picked up right away;
 *   the cached shell is only used when offline.
 * - /assets/* (hashed, never change): cache first. Old files stay cached, so a tab
 *   opened before a deploy keeps working; if one is truly missing, the app's
 *   "reload once" fix in main.tsx takes over.
 * - Supabase and every other origin: not touched.
 */
const SHELL = 'shell-v2'
const ASSETS = 'assets-v1'
const STATIC = 'static-v2'
const MAX_ASSETS = 150

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL)
      .then((c) => c.addAll(['/', '/manifest.webmanifest', '/favicon.svg?v=2', '/icons/icon-192.png?v=2', '/icons/badge-96.png?v=2']))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => ![SHELL, ASSETS, STATIC].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

async function trimAssets() {
  const cache = await caches.open(ASSETS)
  const keys = await cache.keys()
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_ASSETS))) await cache.delete(k)
}

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone()
            caches.open(SHELL).then((c) => c.put('/', copy))
          }
          return res
        })
        .catch(() => caches.match('/', { cacheName: SHELL }).then((r) => r || Response.error())),
    )
    return
  }

  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.open(ASSETS).then(async (cache) => {
        const hit = await cache.match(req)
        if (hit) return hit
        const res = await fetch(req)
        // Never keep an HTML page (e.g. a host's fallback) under an asset address.
        if (res.ok && !(res.headers.get('content-type') || '').includes('text/html')) {
          await cache.put(req, res.clone())
          trimAssets()
        }
        return res
      }),
    )
    return
  }

  if (url.pathname === '/sw.js') return

  // Icons, manifest, favicon: serve cached, refresh in the background.
  event.respondWith(
    caches.open(STATIC).then(async (cache) => {
      const hit = await cache.match(req)
      const net = fetch(req)
        .then((res) => {
          if (res.ok) cache.put(req, res.clone())
          return res
        })
        .catch(() => hit)
      return hit || net
    }),
  )
})

// ------------------------------------------------------------- push

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { title: 'Incubation LMS', body: event.data ? event.data.text() : '' }
  }
  const title = data.title || 'Incubation LMS'
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      icon: '/icons/icon-192.png?v=2',
      badge: '/icons/badge-96.png?v=2',
      tag: data.tag || undefined,
      renotify: !!data.tag,
      data: { url: data.url || '/' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin).href
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (wins) => {
      for (const w of wins) {
        if (new URL(w.url).origin === self.location.origin) {
          await w.focus()
          if ('navigate' in w) return w.navigate(target)
          return
        }
      }
      return self.clients.openWindow(target)
    }),
  )
})
