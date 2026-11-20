import { useEffect, useState } from 'react'

// Every staff list is verified for its CURRENT filters. Old responses must
// never appear as current results when a filter changes or a request fails.
const EMPTY = { count: 0, results: [] }

export function useAdminDirectory({ queryKey, fetchRecords, onPayload, delayMs = 0 }) {
  const [refreshCount, setRefreshCount] = useState(0)
  const token = JSON.stringify([queryKey, refreshCount])
  const [result, setResult] = useState({
    token: null, status: 'loading', payload: EMPTY, error: '',
  })

  useEffect(() => {
    let active = true
    setResult({ token, status: 'loading', payload: EMPTY, error: '' })
    const timer = setTimeout(() => {
      Promise.resolve().then(fetchRecords).then((payload) => {
        if (!active) return
        if (!Array.isArray(payload?.results) || typeof payload?.count !== 'number') {
          throw new Error('Unexpected server response. Records could not be verified.')
        }
        onPayload?.(payload)
        setResult({ token, status: 'ready', payload, error: '' })
      }).catch((error) => {
        if (!active) return
        setResult({
          token, status: 'error', payload: EMPTY,
          error: error?.message || 'Could not load these records.',
        })
      })
    }, delayMs)

    return () => { active = false; clearTimeout(timer) }
    // fetchRecords closes over exactly the queryKey parameters for this request.
  }, [token, delayMs])

  const current = result.token === token
  return {
    payload: current && result.status === 'ready' ? result.payload : EMPTY,
    state: current ? result.status : 'loading',
    error: current && result.status === 'error' ? result.error : '',
    reload: () => setRefreshCount((value) => value + 1),
  }
}
