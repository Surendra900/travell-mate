const CACHE_NAME = 'travelmate-static-v17-precache-assets'
const APP_SHELL = ['/', '/index.html', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png']

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME)
    await Promise.allSettled(APP_SHELL.map((u) => cache.add(u)))
    try {
      const htmlRes = await fetch('/index.html', { cache: 'no-cache' })
      if (htmlRes.ok) {
        const html = await htmlRes.text()
        const assetUrls = [...new Set([...html.matchAll(/\/assets\/[^"'\s>]+\.(?:js|css)/g)].map((m) => m[0]))]
        await Promise.allSettled(assetUrls.map((u) => cache.add(u)))
      }
    } catch {}
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)

  // Provider, PNR and availability responses must never be persisted by the service worker.
  if (url.origin === self.location.origin && url.pathname.startsWith('/api/')) {
    event.respondWith(
      fetch(request, { cache: 'no-store' }).catch(
        () => new Response(JSON.stringify({ ok: false, offline: true, error: 'Network unavailable offline.' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' }
        })
      )
    )
    return
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', response.clone()))
          return response
        })
        .catch(async () => (await caches.match('/index.html')) || Response.error())
    )
    return
  }

  const cacheableDestination = ['script', 'style', 'font', 'image', 'manifest'].includes(request.destination)
  const isBuildAsset = url.origin === self.location.origin && url.pathname.startsWith('/assets/')
  if (url.origin !== self.location.origin || (!cacheableDestination && !isBuildAsset)) return

  event.respondWith(
    caches.match(request.url, { ignoreVary: true }).then((cached) => {
      if (cached) return cached
      return fetch(request)
        .then((response) => {
          if (response.ok && response.type === 'basic') {
            const clone = response.clone()
            caches.open(CACHE_NAME).then((cache) => cache.put(request.url, clone))
          }
          return response
        })
        .catch(() => Response.error())
    })
  )
})
