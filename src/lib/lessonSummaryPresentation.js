// This is display-only. Saved materials and Class Memory keep the original
// filename for identity, downloads and history.
export function readableMaterialName(value) {
  const raw = String(value || '').trim()
  if (!raw) return 'Your class materials'
  const friendly = raw
    .replace(/\.(pptx?|pdf|docx?|xlsx?|png|jpe?g)$/i, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
  return friendly || raw
}
