// Revisioned board checkpoints. Never show Saved unless Django acknowledged
// the latest exact draft. No localStorage/shared-device offline persistence.
import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchBoardClassMemory, saveBoardClassMemory } from './classroomAccessApi'

export function useBoardMemorySync({ shiftKey, shiftId, draft, onRestore }) {
  const [state, setState] = useState('loading')
  const [error, setError] = useState('')
  const [ready, setReady] = useState(false)
  const latestRef = useRef(draft)
  latestRef.current = draft
  const revisionRef = useRef(0)
  const readyRef = useRef(false)
  const blockedRef = useRef(false)
  const dirtyRef = useRef(0)
  const savedRef = useRef(0)
  const inFlightRef = useRef(null)
  const timerRef = useRef(null)
  const hydratedRef = useRef(false)
  const aliveRef = useRef(false)

  const flush = useCallback(async () => {
    if (!readyRef.current || blockedRef.current) return false
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = null
    if (inFlightRef.current) {
      await inFlightRef.current
      if (blockedRef.current) return false
    }
    while (dirtyRef.current > savedRef.current && !blockedRef.current) {
      const target = dirtyRef.current
      const payload = {
        ...latestRef.current, expected_revision: revisionRef.current,
      }
      setState('saving')
      setError('')
      const pending = saveBoardClassMemory(shiftId, payload)
      inFlightRef.current = pending
      const result = await pending
      inFlightRef.current = null
      if (!aliveRef.current) return false
      if (!result.ok || !Number.isInteger(result.data?.revision)) {
        blockedRef.current = result.status === 409 || result.status === 401 || result.status === 403
        setState(blockedRef.current ? 'conflict' : 'error')
        setError(result.error || 'Teaching changes could not be saved. Try again before handoff.')
        return false
      }
      revisionRef.current = result.data.revision
      savedRef.current = target
    }
    if (!blockedRef.current && aliveRef.current) {
      setState('saved')
      setError('')
      return true
    }
    return false
  }, [shiftId])

  useEffect(() => {
    aliveRef.current = true
    blockedRef.current = false
    readyRef.current = false
    hydratedRef.current = false
    dirtyRef.current = 0
    savedRef.current = 0
    revisionRef.current = 0
    setReady(false)
    setState('loading')
    setError('')
    let active = true
    void fetchBoardClassMemory(shiftId).then((result) => {
      if (!active) return
      if (!result.ok || !Number.isInteger(result.data?.revision)) {
        blockedRef.current = true
        setState('conflict')
        setError(result.error || 'Could not restore the latest saved lesson. Teaching is locked to protect it.')
        return
      }
      revisionRef.current = result.data.revision
      onRestore(result.data)
      hydratedRef.current = true
      readyRef.current = true
      setReady(true)
      setState('saved')
    })
    return () => {
      active = false
      aliveRef.current = false
      readyRef.current = false
      if (timerRef.current) clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [shiftId, shiftKey, onRestore])

  useEffect(() => {
    if (!ready) return undefined
    if (hydratedRef.current) {
      // React applies the restored board/page/ink state on the first render
      // after GET. It must not be treated as an unsaved local edit.
      hydratedRef.current = false
      return undefined
    }
    dirtyRef.current += 1
    setState('saving')
    if (timerRef.current) clearTimeout(timerRef.current)
    if (!blockedRef.current) {
      timerRef.current = setTimeout(() => { void flush() }, 850)
    }
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [draft, ready, flush])

  useEffect(() => {
    if (!ready) return undefined
    const listener = (event) => {
      if (dirtyRef.current <= savedRef.current) return
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', listener)
    return () => window.removeEventListener('beforeunload', listener)
  }, [ready])

  const retry = useCallback(async () => {
    if (blockedRef.current) return false
    return flush()
  }, [flush])

  return { state, error, ready, flush, retry }
}
