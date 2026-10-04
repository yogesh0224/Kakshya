const RESOURCE_CACHE = 'kakshya-resource-files-v1'
const SEEDED_RESOURCE_FILES = [
  '/resources/dbms-notes-v1.pdf',
  '/resources/html-forms-validation-v1.pdf',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(RESOURCE_CACHE)
      .then((cache) => cache.addAll(SEEDED_RESOURCE_FILES))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin || !url.pathname.startsWith('/resources/')) return

  event.respondWith(
    caches.open(RESOURCE_CACHE).then(async (cache) => {
      const cached = await cache.match(request)
      if (cached) return cached

      try {
        return await fetch(request)
      } catch {
        return new Response('This Kakshya resource is not available offline on this device.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        })
      }
    }),
  )
})
