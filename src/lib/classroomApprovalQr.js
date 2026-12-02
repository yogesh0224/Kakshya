// Approval links must stay on the frontend that issued the challenge.
// A public URL setting is not proof that a second host uses the same API,
// authentication realm or database. Do not send approval tokens there.
function parseOrigin(value) {
  if (typeof value !== 'string' || !/^https?:\/\/[^/?#]+\/?$/i.test(value) || /[\s\\]/.test(value)) return null
  try {
    const url = new URL(value)
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
        url.pathname !== '/' || url.search || url.hash) return null
    return url
  } catch { return null }
}

export function classroomApprovalQrPolicy(currentOrigin, configuredOrigin = '') {
  const current = parseOrigin(currentOrigin)
  if (!current) return { origin: '', notice: 'QR unavailable: the current site address is invalid. Use the manual code in the intended environment.' }
  if (configuredOrigin !== '') {
    const configured = parseOrigin(configuredOrigin)
    if (!configured || configured.origin !== current.origin) {
      return { origin: '', notice: 'QR unavailable: the configured public site does not match this site. Use the manual code in the same environment, or open both devices at the verified site address.' }
    }
  }
  const host = current.hostname.toLowerCase().replace(/\.$/, '')
  const local = host === 'localhost' || host.endsWith('.localhost') ||
    /^127\./.test(host) || host === '[::1]' || host === '0.0.0.0' || host === '[::]'
  return {
    origin: current.origin,
    notice: local ? 'This QR is for same-device testing only. A separate phone cannot reach this loopback address. Use the manual code in the same environment or open both devices at a reachable development site.' : '',
  }
}

const validChallenge = token => typeof token === 'string' && token.length >= 32 &&
  token.length <= 256 && !/[\s\u0000-\u001f\u007f]/.test(token)

export function classroomOpeningQrUrl(challenge, policy) {
  const origin = parseOrigin(policy?.origin)
  if (!origin || !validChallenge(challenge)) return ''
  const url = new URL('/classroom/activate', origin.origin)
  url.searchParams.set('challenge', challenge)
  return url.toString()
}

// Accept only an absolute same-origin activation URL; return a relative
// route so navigation never transfers a challenge to another site.
export function classroomOpeningScanDestination(value, currentOrigin) {
  const current = parseOrigin(currentOrigin)
  if (!current || typeof value !== 'string' || !/^https?:\/\//i.test(value) || /[\s\\]/.test(value)) return ''
  try {
    const url = new URL(value)
    const tokens = url.searchParams.getAll('challenge')
    if (url.origin !== current.origin || url.username || url.password || url.hash ||
        url.pathname !== '/classroom/activate' || tokens.length !== 1 ||
        [...url.searchParams.keys()].length !== 1 || !validChallenge(tokens[0])) return ''
    return '/classroom/activate?challenge=' + encodeURIComponent(tokens[0])
  } catch { return '' }
}
