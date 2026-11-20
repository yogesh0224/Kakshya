import { useEffect, useState } from 'react'
import {
  EMPTY_ADMIN_DIRECTORY, verifyAdminDirectoryPayload, adminDirectorySnapshot,
} from './adminDirectoryState'

// Every staff list is verified for its CURRENT filters. Old responses must
// never appear as current results when a filter changes or a request fails.
export function useAdminDirectory({ queryKey, fetchRecords, onPayload, delayMs = 0 }) {
  const [refreshCount, setRefreshCount] = useState(0)
  const token = JSON.stringify([queryKey, refreshCount])
  const [result, setResult] = useState({
    token: null, status: 'loading', payload: EMPTY_ADMIN_DIRECTORY, error: '',
  })

  useEffect(() => {
    let active = true
    setResult({ token, status: 'loading', payload: EMPTY_ADMIN_DIRECTORY, error: '' })
    const timer = setTimeout(() => {
      Promise.resolve().then(fetchRecords).then((payload) => {
        if (!active) return
        const verified = verifyAdminDirectoryPayload(payload)
        onPayload?.(verified)
        setResult({ token, status: 'ready', payload: verified, error: '' })
      }).catch((error) => {
        if (!active) return
        setResult({
          token, status: 'error', payload: EMPTY_ADMIN_DIRECTORY,
          error: error?.message || 'Could not load these records.',
        })
      })
    }, delayMs)

    return () => { active = false; clearTimeout(timer) }
    // fetchRecords closes over exactly the queryKey parameters for this request.
  }, [token, delayMs])

  return {
    ...adminDirectorySnapshot(result, token),
    reload: () => setRefreshCount((value) => value + 1),
  }
}
