// Untrusted URLs can originate from old Django rows, saved browser data or
// current API responses. Never put raw values directly into an outbound href.
export function safeExternalHttpUrl(value) {
  if (typeof value !== 'string') return ''
  const candidate = value.trim()
  if (!candidate || /[\u0000-\u001f\u007f\\]/.test(candidate)) return ''
  try {
    const url = new URL(candidate)
    if (!['http:', 'https:'].includes(url.protocol)
      || !url.hostname || url.username || url.password) return ''
    return url.href
  } catch {
    return ''
  }
}
