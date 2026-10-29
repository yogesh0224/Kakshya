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

async function serveCachedResponse(request, cached) {
  const range = request.headers.get('range')
  if (!range) return cached

  const match = /bytes=(\d+)-(\d*)/.exec(range)
  if (!match) return cached

  const buffer = await cached.arrayBuffer()
  const start = Number(match[1])
  const requestedEnd = match[2] ? Number(match[2]) : buffer.byteLength - 1
  const end = Math.min(requestedEnd, buffer.byteLength - 1)

  if (start >= buffer.byteLength || start > end) {
    return new Response(null, {
      status: 416,
      headers: { 'Content-Range': 'bytes */' + buffer.byteLength },
    })
  }

  const body = buffer.slice(start, end + 1)
  const headers = new Headers(cached.headers)
  headers.set('Content-Range', 'bytes ' + start + '-' + end + '/' + buffer.byteLength)
  headers.set('Accept-Ranges', 'bytes')
  headers.set('Content-Length', String(body.byteLength))

  return new Response(body, {
    status: 206,
    statusText: 'Partial Content',
    headers,
  })
}

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin || !url.pathname.startsWith('/resources/')) return

  event.respondWith(
    caches.open(RESOURCE_CACHE).then(async (cache) => {
      const cached = await cache.match(request.url)
      if (cached) return serveCachedResponse(request, cached)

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
