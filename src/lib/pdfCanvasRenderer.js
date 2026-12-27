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
import { getAuthSession, getAuthRevision, subscribeToAuthChanges } from './localAuth'
import { createProtectedPdfCache, personalPdfOwner } from './protectedPdfCache'
export { renderPdfPageRaster as renderProtectedPdfPage } from './pdfPageRaster'

GlobalWorkerOptions.workerSrc = pdfWorkerUrl

const MAX_CACHED_DOCUMENTS = 3
const cache = createProtectedPdfCache({
  maxDocuments: MAX_CACHED_DOCUMENTS,
  // Passive canvas rendering does not need dynamic string evaluation or XFA forms.
  load: fileUrl => getDocument({
    url: fileUrl,
    withCredentials: true,
    isEvalSupported: false,
    enableXfa: false,
  }),
  ownerIsCurrent: ownerKey => ownerKey.startsWith('board:') ||
    ownerKey === personalPdfOwner(getAuthSession(), getAuthRevision()),
})

// Local personal auth events (including same-account verification changes)
// clear personal documents and pending loading tasks. Do not conflate a
// personal login with a restricted board's independent PIN turn.
subscribeToAuthChanges(() => cache.invalidatePersonal())

export function forgetProtectedPdfOwner(ownerKey) {
  cache.forget(String(ownerKey))
}

export function invalidateProtectedPdf(fileUrl, userId) {
  cache.invalidate(fileUrl, userId)
}

export function openProtectedPdf(fileUrl, userId) {
  if (!userId) return Promise.reject(new Error('Sign in to view this PDF.'))
  if (!isAllowedProtectedPdfUrl(fileUrl)) {
    return Promise.reject(new Error('Invalid class PDF URL.'))
  }
  // Board turn keys only open restricted board endpoints; personal keys
  // only open personal/class/institution routes. Backend ACLs still apply.
  const boardFile = fileUrl.startsWith('/api/classroom-access/')
  if (boardFile !== userId.startsWith('board:')) {
    return Promise.reject(new Error('Invalid document owner scope.'))
  }
  return cache.open(fileUrl, userId)
}
