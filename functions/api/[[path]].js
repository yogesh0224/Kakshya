function getApiOrigin(env) {
  const value = env.API_ORIGIN?.trim()
  if (!value) {
    return new Response('API_ORIGIN is not configured.', { status: 500 })
  }

  let origin
  try {
    origin = new URL(value)
  } catch {
    return new Response('API_ORIGIN must be a valid HTTPS origin.', { status: 500 })
  }

  if (origin.protocol !== 'https:' || origin.pathname !== '/' || origin.search || origin.hash) {
    return new Response('API_ORIGIN must be an HTTPS origin with no path.', { status: 500 })
  }

  return origin.origin
}

export async function onRequest({ request, env }) {
  const apiOrigin = getApiOrigin(env)
  if (apiOrigin instanceof Response) return apiOrigin

  const incomingUrl = new URL(request.url)
  // Keep the configured API origin even when the incoming path begins with
  // two slashes (//attacker.example), which URL(base) would treat as a host.
  const upstreamUrl = new URL(apiOrigin)
  upstreamUrl.pathname = incomingUrl.pathname
  upstreamUrl.search = incomingUrl.search
  const upstreamRequest = new Request(upstreamUrl, request)

  return fetch(upstreamRequest)
}
