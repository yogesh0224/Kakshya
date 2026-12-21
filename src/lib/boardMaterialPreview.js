import { validBoardTurnReceipt } from './boardCheckpointScheduling.js'
import { safeExternalHttpUrl } from './safeExternalHttpUrl.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const invalid = value => typeof value !== 'string' || !UUID.test(value)

// Match Python quote(path, safe='/') exactly, including punctuation.
function mediaUrl(base, path) {
  if (typeof path !== 'string' || !path.startsWith('ppt/media/') ||
      /[\u0000-\u001f\u007f\\]/.test(path) ||
      path.split('/').some(part => !part || part === '.' || part === '..')) return ''
  try {
    const encoded = path.split('/').map(part => encodeURIComponent(part)
      .replace(/[!'()*]/g, ch => '%' + ch.charCodeAt(0).toString(16).toUpperCase())).join('/')
    return base + 'pptx-media/?path=' + encoded
  } catch { return '' }
}

// Only render the exact requested resource and exact server-authorized turn.
// These checks are not a substitute for Django authorization on each file.
export function normalizeBoardMaterialPreview(payload, shift, resourceId) {
  if (!validBoardTurnReceipt(payload, shift) || invalid(shift.id) ||
      invalid(resourceId) || payload.resource_id !== resourceId) return null
  const base = '/api/classroom-access/' + (shift.independent ? 'independent/' : 'shifts/') + shift.id + '/teaching/materials/' + resourceId + '/'
  const kind = payload.kind
  const rendered = payload.rendered === true
  const fileUrl = payload.file_url ?? ''
  if (!['pdf', 'pptx', 'image', 'link'].includes(kind) ||
      (rendered && (kind !== 'pdf' || payload.source_kind !== 'pptx'))) return null
  if (kind === 'pdf' || kind === 'image') {
    if (fileUrl !== base + (rendered ? 'rendered/' : 'file/')) return null
  } else if (fileUrl !== '') return null

  const pageCount = payload.page_count
  if (!Number.isSafeInteger(pageCount) || pageCount < 1) return null
  const slides = Array.isArray(payload.slides) ? payload.slides : []
  if (kind === 'pptx') {
    if (!Array.isArray(payload.slides)) return null
    for (const slide of slides) {
      if (!Array.isArray(slide?.elements)) return null
      for (const element of slide.elements) {
        if (!element || typeof element !== 'object') return null
        if (element.type === 'image') {
          const expected = mediaUrl(base, element.mediaPath)
          if (!expected || element.src !== expected) return null
        }
      }
    }
  }
  return {
    resourceId, name: payload.name || 'Class material', kind, pageCount,
    width: Number(payload.width || 0), height: Number(payload.height || 0),
    pages: Array.isArray(payload.pages) ? payload.pages : [],
    slides: kind === 'pptx' ? slides : [],
    fileUrl, sourceUrl: kind === 'link' ? safeExternalHttpUrl(payload.source_url) : '',
    rendered,
  }
}
