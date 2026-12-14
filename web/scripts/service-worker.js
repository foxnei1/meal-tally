/* global release, assets */
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(release)
      const paths = ['/', ...assets]
      for (let i = 0; i < paths.length; i += 10)
        await cache.addAll(
          paths.slice(i, i + 10).map((p) => new Request(p, { cache: 'reload', credentials: 'omit' })),
        )
      await self.skipWaiting()
    })(),
  )
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith('meal-tally-shell-') && name !== release) await caches.delete(name)
      await self.clients.claim()
    })(),
  )
})
self.addEventListener('fetch', (event) => {
  const r = event.request
  const url = new URL(r.url)
  if (
    r.method !== 'GET' ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/') ||
    url.search
  )
    return
  if (r.mode === 'navigate') {
    event.respondWith(fetch(r).catch(async () => (await caches.open(release)).match('/')))
  } else if (assets.includes(url.pathname)) {
    event.respondWith((async () => (await (await caches.open(release)).match(url.pathname)) ?? fetch(r))())
  }
})
