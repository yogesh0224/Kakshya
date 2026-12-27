import { isAllowedProtectedPdfUrl } from './protectedPdfUrls.js'
import { safeExternalHttpUrl } from './safeExternalHttpUrl.js'

// Public demo paths are fixed; never accept arbitrary same-origin paths.
const PUBLIC_DEMO_FILES = new Set([
  '/resources/dbms-notes-v1.pdf',
  '/resources/dbms-notes-v2.pdf',
  '/resources/er-model-notes-v1.pdf',
  '/resources/html-forms-validation-v1.pdf',
])

export function safeResourceFileUrl(value) {
  return PUBLIC_DEMO_FILES.has(value) || isAllowedProtectedPdfUrl(value) ? value : ''
}

export function safeSnapshotResourceUrl(kind, value) {
  return kind === 'link' ? safeExternalHttpUrl(value) : safeResourceFileUrl(value)
}

export function isAllowedOfflineResourceUrl(value) {
  return PUBLIC_DEMO_FILES.has(value) ||
    (Boolean(safeResourceFileUrl(value)) && value.startsWith('/api/resources/') && value.endsWith('/file/'))
}
