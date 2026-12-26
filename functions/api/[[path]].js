function setPrivateHeaders(headers) {
  headers.set('Cache-Control', 'private, no-store')
  headers.set('Pragma', 'no-cache')
  headers.set('X-Content-Type-Options', 'nosniff')
  headers.set('X-Frame-Options', 'DENY')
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

export async function onRequest({ request, env }) {
  const apiOrigin = getApiOrigin(env)
  if (apiOrigin instanceof Response) return apiOrigin

  const incomingUrl = new URL(request.url)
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
  setPrivateHeaders(response.headers)
  return response
}
