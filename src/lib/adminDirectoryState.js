// Staff list records are shown only for the filter request that returned them.
// A failed request is never equivalent to an empty successful response.
export const EMPTY_ADMIN_DIRECTORY = Object.freeze({ count: 0, results: Object.freeze([]) })

export function verifyAdminDirectoryPayload(payload) {
  if (!Array.isArray(payload?.results) || !Number.isSafeInteger(payload?.count) ||
    payload.count < payload.results.length ||
    !payload.results.every((row) => row !== null && typeof row === 'object' && !Array.isArray(row))) {
    throw new Error('Unexpected server response. Records could not be verified.')
  }
  return payload
}

export function adminDirectorySnapshot(result, requestToken) {
  if (!result || result.token !== requestToken) {
    return { state: 'loading', payload: EMPTY_ADMIN_DIRECTORY, error: '' }
  }
  if (result.status === 'error') {
    return { state: 'error', payload: EMPTY_ADMIN_DIRECTORY,
      error: result.error || 'Could not load these records.' }
  }
  if (result.status === 'ready') {
    return { state: 'ready', payload: result.payload, error: '' }
  }
  return { state: 'loading', payload: EMPTY_ADMIN_DIRECTORY, error: '' }
}
