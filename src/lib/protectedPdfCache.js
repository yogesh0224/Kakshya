// In-memory PDF.js loading-task ownership. No persisted bytes, authorization
// decision, or implicit permission grant. Callers still validate file URLs
// and the server authorizes each file request.
export function personalPdfOwner(session, revision) {
  return session?.authSource === 'django' && session.userId &&
    Number.isSafeInteger(revision) && revision >= 0
    ? 'personal:' + revision + ':' + session.userId : ''
}

export function createProtectedPdfCache({ load, ownerIsCurrent, maxDocuments = 3 }) {
  const entries = new Map()
  let owner = null

  function discard(entry) {
    // Destroy the loading task now, including downloads that have not
    // resolved a PDFDocumentProxy yet. Never wait for promise fulfillment.
    entry.promise.catch(() => {})
    try { Promise.resolve(entry.task.destroy()).catch(() => {}) } catch { /* best effort cleanup */ }
  }

  function forget(ownerKey) {
    if (owner !== ownerKey) return
    const old = [...entries.values()]
    entries.clear()
    owner = null
    for (const entry of old) discard(entry)
  }

  function invalidate(fileUrl, ownerKey) {
    if (owner !== ownerKey) return
    const entry = entries.get(fileUrl)
    if (!entry) return
    entries.delete(fileUrl)
    discard(entry)
  }

  function invalidatePersonal() {
    if (owner?.startsWith('personal:')) forget(owner)
  }

  function open(fileUrl, ownerKey) {
    // A delayed caller must not evict current documents or open a request
    // under a superseded personal authentication revision.
    if (!ownerKey || !ownerIsCurrent(ownerKey)) {
      return Promise.reject(new Error('Document verification changed. Reopen the document.'))
    }
    if (owner !== ownerKey) {
      forget(owner)
      owner = ownerKey
    }
    const cached = entries.get(fileUrl)
    if (cached) {
      entries.delete(fileUrl)
      entries.set(fileUrl, cached)
      return cached.promise
    }

    const task = load(fileUrl)
    const entry = { task, promise: null }
    entry.promise = Promise.resolve(task.promise).then(document => {
      if (owner !== ownerKey || entries.get(fileUrl) !== entry || !ownerIsCurrent(ownerKey)) {
        throw new Error('Document verification changed. Reopen the document.')
      }
      return document
    }).catch(error => {
      if (owner === ownerKey && entries.get(fileUrl) === entry) {
        entries.delete(fileUrl)
        discard(entry)
      }
      throw error
    })
    entries.set(fileUrl, entry)
    while (entries.size > maxDocuments) invalidate(entries.keys().next().value, ownerKey)
    return entry.promise
  }

  return { open, invalidate, forget, invalidatePersonal }
}
