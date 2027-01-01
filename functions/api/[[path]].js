const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const inlinePdfRoute = new RegExp(
  '^/api/(?:resources/' + uuid +
  '|institutions/' + uuid + '/memories/' + uuid + '/resources/' + uuid +
  '|classroom-access/(?:shifts|independent)/' + uuid + '/teaching/materials/' + uuid +
  ')/(?:file|rendered)/$',
)

function setPrivateHeaders(headers, allowInlinePdf = false) {
  headers.set('Cache-Control', 'private, no-store')
  headers.set('Pragma', 'no-cache')
  headers.set('X-Content-Type-Options', 'nosniff')
  headers.set('X-Frame-Options', allowInlinePdf ? 'SAMEORIGIN' : 'DENY')
}

function apiResponse(body, status) {
  const response = new Response(body, { status })
  setPrivateHeaders(response.headers)
  return response
}

function getApiOrigin(env) {
  const value = env.API_ORIGIN?.trim()
  if (!value) return apiResponse('API_ORIGIN is not configured.', 500)
  let origin
  try { origin = new URL(value) } catch {
    return apiResponse('API_ORIGIN must be a valid HTTPS origin.', 500)
  }
  if (origin.protocol !== 'https:' || origin.pathname !== '/' || origin.search || origin.hash || origin.username || origin.password) {
    return apiResponse('API_ORIGIN must be an HTTPS origin with no path or credentials.', 500)
  }
  return origin.origin
}

// Bound only the small sign-in form. Keep file and lesson uploads streaming.
const loginLimit = 16 * 1024

async function boundedLogin(request) {
  const length = request.headers.get('Content-Length')
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > loginLimit)) {
    return apiResponse('Sign-in request too large.', 413)
  }
  if (!request.body) return request
  const reader = request.body.getReader()
  const bytes = new Uint8Array(loginLimit)
  let size = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      if (value.byteLength > loginLimit - size) {
        void reader.cancel().catch(() => {})
        return apiResponse('Sign-in request too large.', 413)
      }
      bytes.set(value, size)
      size += value.byteLength
    }
  } catch {
    return apiResponse('Could not read sign-in request.', 400)
  } finally {
    reader.releaseLock()
  }
  return new Request(request, { body: bytes.slice(0, size) })
}

export async function onRequest({ request, env }) {
  const apiOrigin = getApiOrigin(env)
  if (apiOrigin instanceof Response) return apiOrigin

  const incomingUrl = new URL(request.url)
  if (request.method === 'POST' && incomingUrl.pathname === '/api/auth/login/') {
    request = await boundedLogin(request)
    if (request instanceof Response) return request
  }
  const upstreamUrl = new URL(apiOrigin)
  upstreamUrl.pathname = incomingUrl.pathname
  upstreamUrl.search = incomingUrl.search
  const headers = new Headers(request.headers)
  // Never forward caller-controlled assertions of trusted edge identity.
  for (const name of ['X-Kakshya-Edge-Secret', 'X-Kakshya-Client-IP', 'X-Forwarded-For', 'X-Forwarded-Proto', 'X-Forwarded-Host', 'Forwarded']) {
    headers.delete(name)
  }
  const secret = env.KAKSHYA_EDGE_SECRET
  if (secret && !/^[A-Za-z0-9_-]{32,128}$/.test(secret)) {
    return apiResponse('API proxy configuration needs review.', 503)
  }
  const clientIp = request.headers.get('CF-Connecting-IP')
  if (secret && clientIp) {
    headers.set('X-Kakshya-Edge-Secret', secret)
    headers.set('X-Kakshya-Client-IP', clientIp)
  }
  const upstreamRequest = new Request(new Request(upstreamUrl, request), {headers, redirect: 'manual'})
  const upstream = await fetch(upstreamRequest, {cache: 'no-store'})
  const response = new Response(upstream.body, upstream)
  // Never allow a proxy subrequest to follow a redirect carrying session,
  // CSRF or edge authentication headers to another origin.
  if (upstream.status >= 300 && upstream.status < 400 && upstream.headers.has('Location')) {
    let target
    try { target = new URL(upstream.headers.get('Location'), upstreamUrl) } catch {
      return apiResponse('Invalid API redirect.', 502)
    }
    if (target.origin !== apiOrigin || !target.pathname.startsWith('/api/') || target.username || target.password) {
      return apiResponse('Unexpected API redirect.', 502)
    }
    response.headers.set('Location', target.pathname + target.search + target.hash)
  }
  // Preserve the backend's narrow, authorized inline PDF exception only
  // on known material routes; downloads, redirects and errors always deny.
  const allowInlinePdf = request.method === 'GET' &&
    inlinePdfRoute.test(incomingUrl.pathname) &&
    (upstream.status === 200 || upstream.status === 206) &&
    upstream.headers.get('X-Frame-Options') === 'SAMEORIGIN' &&
    upstream.headers.get('Content-Type') === 'application/pdf' &&
    (upstream.headers.get('Content-Disposition') || '').startsWith('inline;')
  setPrivateHeaders(response.headers, allowInlinePdf)
  return response
}
