/**
 * Single-page PDF renderer shared by the live teaching desk and Class Memory.
 * Unlike an <iframe>, this never opens the browser's native PDF viewer:
 * page number, zoom and annotation coordinates remain Kakshya-owned.
 *
 * Only fetch authorized same-origin Django resource URLs. Keep a tiny,
 * in-memory, user-scoped cache so switching PDF pages does not download and
 * parse the entire file repeatedly. No file data is persisted in storage.
 */
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/build/pdf.mjs'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { isAllowedProtectedPdfUrl } from './protectedPdfUrls'

GlobalWorkerOptions.workerSrc = pdfWorkerUrl

const MAX_CACHED_DOCUMENTS = 3
const documentCache = new Map()
let cacheOwner = null

function discard(entry) {
  Promise.resolve(entry.promise)
    .then((document) => document.destroy())
    .catch(() => {})
}

function ensureOwner(owner) {
  if (cacheOwner === owner) return
  for (const entry of documentCache.values()) discard(entry)
  documentCache.clear()
  cacheOwner = owner
}

// When a shared classroom changes teachers, discard any PDF bytes held in
// memory for the previous PIN-authorized turn. This does not replace the
// backend's authorization on every file request.
export function forgetProtectedPdfOwner(ownerKey) {
  if (cacheOwner === String(ownerKey)) ensureOwner(null)
}

export function invalidateProtectedPdf(fileUrl, userId) {
  const key = String(userId || '') + ':' + String(fileUrl || '')
  const entry = documentCache.get(key)
  if (entry) {
    documentCache.delete(key)
    discard(entry)
  }
}

export function openProtectedPdf(fileUrl, userId) {
  if (!userId) return Promise.reject(new Error('Sign in to view this PDF.'))
  // Never let an untrusted preview manifest load an arbitrary external URL.
  if (!isAllowedProtectedPdfUrl(fileUrl)) {
    return Promise.reject(new Error('Invalid class PDF URL.'))
  }
  ensureOwner(String(userId))

  const key = userId + ':' + fileUrl
  const cached = documentCache.get(key)
  if (cached) {
    documentCache.delete(key)
    documentCache.set(key, cached)
    return cached.promise
  }

  const task = getDocument({ url: fileUrl, withCredentials: true })
  const entry = {
    promise: task.promise.catch((error) => {
      if (documentCache.get(key) === entry) documentCache.delete(key)
      throw error
    }),
  }
  documentCache.set(key, entry)
  while (documentCache.size > MAX_CACHED_DOCUMENTS) {
    const oldestKey = documentCache.keys().next().value
    const oldest = documentCache.get(oldestKey)
    documentCache.delete(oldestKey)
    discard(oldest)
  }
  return entry.promise
}

/** Render at device pixel resolution, bounded for budget classroom laptops. */
export async function renderProtectedPdfPage(pdf, page, canvas, cssWidth, deviceScale = 1, onTask) {
  const pdfPage = await pdf.getPage(page)
  const base = pdfPage.getViewport({ scale: 1 })
  const width = Math.max(1, Number(cssWidth) || base.width)
  const scale = Math.min(width * Math.min(Math.max(deviceScale || 1, 1), 2), 2800) / base.width
  const viewport = pdfPage.getViewport({ scale })
  canvas.width = Math.max(1, Math.round(viewport.width))
  canvas.height = Math.max(1, Math.round(viewport.height))
  const context = canvas.getContext('2d', { alpha: false })
  if (!context) throw new Error('PDF canvas rendering is not supported by this browser.')
  const task = pdfPage.render({ canvasContext: context, viewport })
  onTask?.(task)
  await task.promise
  return { width: canvas.width, height: canvas.height }
}
