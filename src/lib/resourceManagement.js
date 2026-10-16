export const RESOURCE_NAME_MAX_LENGTH = 180

export function validateResourceName(value) {
  const name = String(value || '').trim()
  if (!name) return { ok: false, error: 'Enter a resource name.' }
  if (name.length > RESOURCE_NAME_MAX_LENGTH) {
    return { ok: false, error: 'Use a name of 180 characters or fewer.' }
  }
  return { ok: true, name }
}

export const SUPPORTED_LIBRARY_EXTENSIONS = ['pdf', 'pptx', 'png', 'jpg', 'jpeg', 'webp']

export function validateLibraryUpload(file, maxBytes = 0) {
  if (!file) return { ok: false, error: 'Choose a file to upload.' }
  const extension = String(file.name || '').split('.').pop()?.toLowerCase()
  if (!SUPPORTED_LIBRARY_EXTENSIONS.includes(extension)) {
    return { ok: false, error: 'Supported files: PDF, PPTX, PNG, JPG and WebP. Legacy .ppt is not supported.' }
  }
  if (!file.size) return { ok: false, error: 'The selected file is empty.' }
  if (maxBytes > 0 && file.size > maxBytes) {
    return { ok: false, error: 'This file is too large.' }
  }
  return { ok: true, type: extension === 'pptx' ? 'slides' :
    ['png', 'jpg', 'jpeg', 'webp'].includes(extension) ? 'image' : 'pdf' }
}

export function sortLibraryResources(items, sort = 'recent') {
  const rows = [...items]
  if (sort === 'name') return rows.sort((a, b) =>
    String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base' }))
  if (sort === 'type') return rows.sort((a, b) =>
    String(a.type || '').localeCompare(String(b.type || '')) ||
    String(a.name || '').localeCompare(String(b.name || '')))
  if (sort === 'added') return rows.sort((a, b) =>
    (Date.parse(b.createdAt || b.added || '') || 0) - (Date.parse(a.createdAt || a.added || '') || 0))
  return rows
}
