const supportedExtensions = /\.(pdf|pptx|png|jpe?g|webp)$/i
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024

export function validateLibraryUpload(file, names = []) {
  if (!file) return 'Choose a file to upload.'
  if (!supportedExtensions.test(file.name || '')) {
    return 'Unsupported file. Choose PDF, PPTX, PNG, JPG or WebP; old .ppt files cannot be previewed.'
  }
  if (!Number.isFinite(file.size) || file.size <= 0) return 'This file is empty.'
  if (file.size > MAX_UPLOAD_BYTES) return 'Files must be 25 MB or smaller.'
  if (names.some((name) => name.trim().toLowerCase() === String(file.name || '').trim().toLowerCase())) {
    return 'A file with this name already exists in your Library. Rename it before uploading.'
  }
  return ''
}
