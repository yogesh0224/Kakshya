import EndTeachingSessionDialog from './EndTeachingSessionDialog'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, Keyboard, Maximize2, Minimize2, Pencil, Presentation, X } from 'lucide-react'
import TeachingSurfaceSwitcher from './TeachingSurfaceSwitcher'
import TeachingSaveIndicator from './TeachingSaveIndicator'
import BoardTeacherResourceStage from './BoardTeacherResourceStage'
import {
  loadBoardTeacherMaterials, loadBoardTeachingMemory,
  checkpointBoardTeachingMemory, finishBoardTeachingMemory,
} from '../lib/classroomAccessApi'
import { assembleBoardMemory, hydrateBoardMemory } from '../lib/boardMemorySnapshot'
import { createBoardCheckpointSchedule, validBoardCheckpointReceipt, validBoardFinishReceipt, validBoardTurnReceipt, boardCheckpointAction, verifiedBoardMaterials } from '../lib/boardCheckpointScheduling'
import { createBoundedReadPoll } from '../lib/boundedReadPoll'
import { createBoardFinishMarker, writeBoardFinishMarker, verifiedFinishAttemptReceipt } from '../lib/boardFinishRecovery'
import { appendViewportSnapshot, currentMaterialVisit, newBoardVisitKey } from '../lib/viewportHistory'
import {
  AnnotationLayer, PresenterToolbar, WhiteboardStage,
} from '../pages/LiveTeachingPage'
import { resolveTeachingShortcut } from '../lib/teachingKeyboardShortcuts'
import {
  temporaryBoardSheet, commitTemporaryStrokes, undoTemporaryStrokes, redoTemporaryStrokes,
} from '../lib/sharedBoardInk'

// The institution board is a restricted appliance, never a personal
// authenticated teaching session. Reuse the same presentational components
// as /classes/:classId/live, but NEVER call private teaching/material APIs
// from the board's four-digit PIN claim.

export default function SharedBoardTeachingDesk({
  shift, busy, onFinish, onFinishPending, error = '', offline = false,
}) {
  const rootRef = useRef(null)
  const [dockTarget, setDockTarget] = useState(null)
  const [sheets, setSheets] = useState(() => [temporaryBoardSheet(1)])
  const [activeId, setActiveId] = useState('board-1')
  const materialsButtonRef = useRef(null)
  const [presentationFocus, setPresentationFocus] = useState(false)
  const ownedFullscreenRef = useRef(false)
  const focusExitButtonRef = useRef(null)
  const [materials, setMaterials] = useState([])
  const [materialsBusy, setMaterialsBusy] = useState(true)
  const [materialsError, setMaterialsError] = useState('')
  const [mode, setMode] = useState('whiteboard')
  const [resourceId, setResourceId] = useState('')
  const [hasResourceInk, setHasResourceInk] = useState(false)
  const [resourceInk, setResourceInk] = useState({})
  const [resourcePages, setResourcePages] = useState({})
  const [visits, setVisits] = useState([])
  const [memoryReady, setMemoryReady] = useState(false)
  const [saveState, setSaveState] = useState('loading')
  const [saveError, setSaveError] = useState('')
  const [endOpen, setEndOpen] = useState(false)
  const [finishing, setFinishing] = useState(false)
  const revisionRef = useRef(0)
  const lessonIdRef = useRef('')
  const checkpointSchedule = useMemo(() => createBoardCheckpointSchedule(), [])
  const acknowledgedRef = useRef('')
  const latestCheckpointRef = useRef(null)
  const flushPromiseRef = useRef(null)
  const uncertainWriteRef = useRef(false)
  const pendingCheckpointRef = useRef(null)
  const finishingRef = useRef(false)
  const [tool, setTool] = useState('pen')
  const [penColor, setPenColor] = useState('#155EEF')
  const [highlightColor, setHighlightColor] = useState('#FEC84B')
  const [penSize, setPenSize] = useState(3)
  const [highlightSize, setHighlightSize] = useState(22)
  const [eraserRadius, setEraserRadius] = useState(12)
  const [palmErase, setPalmErase] = useState(true)
  const [helpOpen, setHelpOpen] = useState(false)
  const [message, setMessage] = useState('')
  const [seconds, setSeconds] = useState(0)

  const inkSettings = { tool, setTool, penColor, setPenColor, highlightColor, setHighlightColor, penSize, setPenSize, highlightSize, setHighlightSize, eraserRadius, setEraserRadius, palmErase, setPalmErase }

  useEffect(() => { if (mode === 'whiteboard' && tool === 'pan') setTool('pen') }, [mode, tool])

  const onMaterialEvent = useCallback((action, id, total) => {
    if (action === 'select') {
      if (!materials.some((item) => item.id === id)) return
      setResourceId(id)
      setMode('resource')
    } else if (action === 'metadata') {
      const pageCount = Math.max(1, Math.min(400, Number(total || 1)))
      setMaterials((previous) => {
        const found = previous.find((item) => item.id === id)
        return !found || found.total === pageCount ? previous :
          previous.map((item) => item.id === id ? { ...item, total: pageCount } : item)
      })
    }
  }, [materials])

  useEffect(() => {
    let mounted = true
    setMaterialsBusy(true)
    setMaterialsError('')
    setMaterials([])
    setResourceId('')

    const materialPoll = createBoundedReadPoll(async (signal, initial = false) => {
      const result = await loadBoardTeacherMaterials(shift.id, signal, shift.independent)
      if (!mounted) return
      if (initial) setMaterialsBusy(false)
      const wrongTurn = result.ok && !validBoardTurnReceipt(result.data, shift)
      const invalidMaterials = result.ok && !verifiedBoardMaterials(result.data, shift)
      if (!result.ok || wrongTurn || invalidMaterials) {
        setMaterialsError(wrongTurn ? 'These materials belong to a different teaching turn. Wait for the board to update.' :
          result.error || 'Could not retrieve teacher class materials. Check the board session.')
        // An explicit permission denial revokes the presentation immediately.
        // A transient network failure leaves already rendered content visible
        // to the classroom; no new file bytes can be fetched until recovery.
        if (wrongTurn || invalidMaterials || result.status === 401 || result.status === 403) {
          setMaterials([])
          setResourceId('')
          setMode('whiteboard')
          void import('../lib/pdfCanvasRenderer.js').then(
            ({ forgetProtectedPdfOwner }) => forgetProtectedPdfOwner([
              'board', shift.id, shift.current_teacher_id, shift.teaching_started_at,
            ].join(':')),
          ).catch(() => {})
        }
        return
      }
      setMaterialsError('')
      const incoming = result.data.materials.map((item) => ({
        id: String(item.id),
        name: item.name || 'Untitled material',
        kind: item.kind === 'pptx' ? 'slides' : item.kind,
        visibility: item.visibility,
      }))
      setMaterials((previous) => {
        const old = new Map(previous.map((item) => [item.id, item]))
        const next = incoming.map((item) => ({
          ...item, total: old.get(item.id)?.total || 1,
        }))
        return previous.length === next.length && previous.every((item, i) =>
          item.id === next[i].id && item.name === next[i].name &&
          item.kind === next[i].kind && item.visibility === next[i].visibility &&
          item.total === next[i].total
        ) ? previous : next
      })
      // Never replace a revoked resource with an unrelated file.
      setResourceId((current) => incoming.some((item) => item.id === current) ? current : '')
      if (!incoming.length) setMode('whiteboard')
      // Start with a full teaching canvas; materials remain one tap away.
    }, 30000)
    void materialPoll.run(true)
    // PIN rotation, teacher removal and room revocation must lock files even
    // when this tab stays open. Endpoint authorization still runs on each
    // individual file/preview request.
    const timer = window.setInterval(() => { void materialPoll.run(false) }, 15000)
    return () => {
      mounted = false
      window.clearInterval(timer)
      materialPoll.stop()
    }
  }, [shift.id, shift.current_teacher_id, shift.teaching_started_at])

  // Restore acknowledged ink and slide positions BEFORE accepting a pen
  // stroke. A failed bootstrap must not fall back to an unsaved stage.
  useEffect(() => {
    let alive = true
    setMemoryReady(false)
    setSaveState('loading')
    setSaveError('')
    void loadBoardTeachingMemory(shift.id, shift.independent).then((result) => {
      if (!alive) return
      if (!result.ok || !validBoardTurnReceipt(result.data, shift) || !Number.isSafeInteger(result.data?.revision) ||
          result.data.revision < 0 || typeof result.data?.session_id !== 'string' ||
          !result.data.session_id) {
        setSaveState('error')
        setSaveError(result.error || 'Could not verify the saved lesson for this teaching turn. Retry without drawing.')
        return
      }
      const restored = hydrateBoardMemory(result.data)
      setSheets(restored.sheets)
      setActiveId(restored.activeId)
      setResourceInk(restored.resourceInk)
      setResourcePages(restored.resourcePages)
      setVisits(restored.visits)
      setMode(restored.mode)
      if (restored.resourceId) setResourceId(restored.resourceId)
      revisionRef.current = restored.revision
      lessonIdRef.current = result.data.session_id
      uncertainWriteRef.current = false
      checkpointSchedule.reset()
      acknowledgedRef.current = JSON.stringify(assembleBoardMemory({
        sheets: restored.sheets,
        resourceInk: restored.resourceInk,
        resourcePages: restored.resourcePages,
        visits: restored.visits,
        mode: restored.mode,
        activeId: restored.activeId,
        resourceId: restored.resourceId,
      }))
      setMemoryReady(true)
      setSaveState('saved')
    })
    return () => { alive = false }
  }, [shift.id, shift.current_teacher_id, shift.teaching_started_at])

  useEffect(() => {
    if (!memoryReady) return
    const next = mode === 'resource'
      ? { kind: 'resource', id: resourceId, page: resourcePages[resourceId] || 1 }
      : { kind: 'whiteboard', id: activeId }
    if (!next.id) return
    next.client_key = newBoardVisitKey()
    setVisits((current) => {
      const last = current[current.length - 1]
      if (last?.kind === next.kind && last?.id === next.id &&
          (last.page || 1) === (next.page || 1)) return current
      if (current.length >= 400) return current
      // Preserve the departing stage's exact ink before the next moment.
      // This makes rapid A -> B -> A visits replay in teaching order, not
      // as copies of the final state of A.
      let recorded = current
      if (last) {
        const sheet = last.kind === 'whiteboard'
          ? sheets.find((item) => item.id === last.id) : null
        const resourceSheet = last.kind === 'resource'
          ? resourceInk[last.id + ':' + last.page] : null
        const captured = {
          ...last,
          strokes_snapshot: sheet?.strokes || resourceSheet?.strokes || [],
          ...(sheet ? { background_style_snapshot: sheet.backgroundStyle } : {}),
        }
        recorded = [...current.slice(0, -1), captured]
      }
      return [...recorded, next]
    })
  }, [mode, activeId, resourceId, resourcePages, memoryReady])

  const captureTargetKey = memoryReady && mode === 'resource'
    ? currentMaterialVisit(visits, resourceId, resourcePages[resourceId] || 1) : ''
  function recordSettledView(key, geometry, ink) {
    if (finishingRef.current) return
    setVisits(current => appendViewportSnapshot(current, key, geometry, ink, seconds))
  }
  const snapshot = useMemo(() => assembleBoardMemory({
    sheets, resourceInk, resourcePages, visits, mode, activeId, resourceId,
  }), [sheets, resourceInk, resourcePages, visits, mode, activeId, resourceId])
  // Keep the immutable snapshot and its comparison encoding together. The
  // save loop can reuse this encoding instead of traversing all ink again.
  const checkpoint = useMemo(() => ({ snapshot, encoded: JSON.stringify(snapshot) }), [snapshot])
  const snapshotJson = checkpoint.encoded
  latestCheckpointRef.current = checkpoint
  useEffect(() => {
    if (!memoryReady) return undefined
    const warn = event => {
      if (uncertainWriteRef.current || latestCheckpointRef.current?.encoded !== acknowledgedRef.current) {
        event.preventDefault(); event.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [memoryReady])
  // Render the Save indicator from the actual acknowledged snapshot, not
  // only a delayed effect. A newly drawn stroke must NEVER look saved.
  const visibleSaveState = memoryReady &&
    snapshotJson !== acknowledgedRef.current && saveState !== 'error'
    ? 'saving' : saveState

  const flushCheckpoint = useCallback(async (explicitRetry = false) => {
    if (flushPromiseRef.current) return flushPromiseRef.current
    checkpointSchedule.reset()
    const attempt = (async () => {
      while (true) {
        const submitted = pendingCheckpointRef.current || latestCheckpointRef.current
        const { snapshot: pending, encoded } = submitted
        const action = boardCheckpointAction(encoded, acknowledgedRef.current, uncertainWriteRef.current, explicitRetry)
        if (action === 'blocked') return false
        if (action === 'clean') {
          setSaveState('saved')
          setSaveError('')
          return true
        }
        setSaveState('saving')
        const expectedRevision = pendingCheckpointRef.current?.revision ?? revisionRef.current
        const expectedLessonId = pendingCheckpointRef.current?.sessionId ?? lessonIdRef.current
        if (expectedLessonId !== lessonIdRef.current || expectedRevision !== revisionRef.current) return false
        pendingCheckpointRef.current = { snapshot: pending, encoded, revision: expectedRevision, sessionId: expectedLessonId }
        // The write may commit even if its reply is lost. Latch uncertainty
        // before dispatch; clear it only with a verified exact receipt.
        uncertainWriteRef.current = true
        let result
        try {
          result = await checkpointBoardTeachingMemory(
            shift.id, pending, expectedRevision, expectedLessonId, shift.independent,
          )
        } catch {
          setSaveState('error')
          setSaveError('Checkpoint confirmation was lost. Keep this board open and use Retry save.')
          return false
        }
        if (!result.ok) {
          setSaveState('error')
          setSaveError(result.error || 'Could not save this lesson. Your ink remains on this board.')
          return false
        }
        if (!validBoardCheckpointReceipt(result.data, expectedLessonId, expectedRevision)) {
          setSaveState('error')
          setSaveError('The checkpoint receipt could not be verified. Keep this board open; handoff is blocked.')
          return false
        }
        revisionRef.current = result.data.revision
        acknowledgedRef.current = encoded
        pendingCheckpointRef.current = null
        uncertainWriteRef.current = false
      }
    })()
    flushPromiseRef.current = attempt
    try { return await attempt } finally { flushPromiseRef.current = null }
  }, [shift.id, checkpointSchedule])

  useEffect(() => {
    if (!memoryReady || finishingRef.current || uncertainWriteRef.current ||
        snapshotJson === acknowledgedRef.current) {
      checkpointSchedule.reset()
      return undefined
    }
    setSaveState('saving')
    // Continuous edits may move the quiet deadline, but never the first
    // dirty deadline. An in-flight flush already loops to the latest snapshot.
    const timeout = window.setTimeout(() => {
      if (!finishingRef.current) void flushCheckpoint()
    }, checkpointSchedule.delay())
    return () => window.clearTimeout(timeout)
  }, [snapshotJson, memoryReady, flushCheckpoint, checkpointSchedule])

  const selectedResource = materials.find((item) => item.id === resourceId) || null
  useEffect(() => {
    if (mode === 'resource' && !materialsBusy && !selectedResource) {
      setMode('whiteboard')
      void import('../lib/pdfCanvasRenderer.js').then(({ forgetProtectedPdfOwner }) =>
        forgetProtectedPdfOwner(['board', shift.id, shift.current_teacher_id, shift.teaching_started_at].join(':'))
      ).catch(() => {})
    }
  }, [mode, materialsBusy, selectedResource, shift.id, shift.current_teacher_id, shift.teaching_started_at])
  const finish = async () => {
    if (!memoryReady || finishingRef.current || busy || offline) return
    setEndOpen(false)
    if (uncertainWriteRef.current && !flushPromiseRef.current) {
      setSaveError("Confirm the pending save using Retry save before closing the board.")
      setSaveState("error")
      return
    }
    const expectedLessonId = lessonIdRef.current
    finishingRef.current = true
    setFinishing(true)
    let finalAttempt = null
    try {
      if (!await flushCheckpoint()) return
      if (lessonIdRef.current !== expectedLessonId) {
        setSaveState('error')
        setSaveError('The teaching turn changed. Handoff is blocked.')
        return
      }
      const marker = createBoardFinishMarker(shift.id, expectedLessonId, revisionRef.current)
      if (!marker || (!shift.independent && !writeBoardFinishMarker(marker))) {
        setSaveError('Cannot retain a final save reference. Keep this board open; check browser storage or ask the original teacher to recover the synced lesson.')
        return
      }
      const latest = { ...latestCheckpointRef.current.snapshot, finish_attempt_id: marker.attemptId }
      uncertainWriteRef.current = true
      finalAttempt = { shift, snapshot: latest, revision: revisionRef.current, sessionId: expectedLessonId, marker }
      onFinishPending?.({ ...finalAttempt, inFlight: true })
      const result = await finishBoardTeachingMemory(
        shift.id, latest, finalAttempt.revision, expectedLessonId, shift.independent,
      )
      if (!result.ok || !validBoardFinishReceipt(result.data, expectedLessonId) ||
          !verifiedFinishAttemptReceipt(result.data, marker)) {
        setSaveState('error')
        const problem = result.error || 'The final Class Memory save was not confirmed. Keep this board open and verify the lesson before handing over.'
        setSaveError(problem)
        onFinishPending?.({ ...finalAttempt, inFlight: false, error: problem })
        return
      }
      uncertainWriteRef.current = false
      setSaveState('saved')
      await onFinish(shift, result.data)
    } catch {
      uncertainWriteRef.current = true
      setSaveState('error')
      setSaveError('The final save could not be confirmed. Check the class memory before retrying or closing this board.')
      if (finalAttempt) onFinishPending?.({ ...finalAttempt, inFlight: false, error: 'The final save was not confirmed.' })
    } finally {
      finishingRef.current = false
      setFinishing(false)
    }
  }
  const index = Math.max(0, sheets.findIndex((sheet) => sheet.id === activeId))
  const active = sheets[index]
  const updateActive = useCallback((modifier) => {
    setSheets((current) => current.map((sheet) =>
      sheet.id === activeId ? modifier(sheet) : sheet,
    ))
  }, [activeId])

  const recordStrokes = useCallback((next) => {
    updateActive((sheet) => commitTemporaryStrokes(
      sheet, typeof next === 'function' ? next(sheet.strokes) : next,
    ))
  }, [updateActive])
  const undo = useCallback(() => updateActive(undoTemporaryStrokes), [updateActive])
  const redo = useCallback(() => updateActive(redoTemporaryStrokes), [updateActive])
  const clear = useCallback(() => {
    if (!active.strokes.length || !window.confirm(
      'Clear this whiteboard sheet? The deletion will replace the saved ink at the next checkpoint.',
    )) return
    recordStrokes([])
  }, [active.strokes.length, recordStrokes])
  const addSheet = useCallback(() => {
    if (sheets.length >= 20) {
      setMessage('This lesson supports up to 20 whiteboard sheets.')
      return
    }
    const next = temporaryBoardSheet(sheets.length + 1, active.backgroundStyle)
    setSheets((current) => [...current, next])
    setActiveId(next.id)
  }, [sheets.length, active.backgroundStyle])
  const switchSheet = useCallback((step) => {
    const next = sheets[index + step]
    if (next) setActiveId(next.id)
  }, [sheets, index])

  useEffect(() => {
    const start = Date.parse(shift.teaching_started_at || '')
    const tick = () => setSeconds(Number.isFinite(start)
      ? Math.max(0, Math.floor((Date.now() - start) / 1000)) : 0)
    tick()
    const interval = window.setInterval(tick, 1000)
    return () => window.clearInterval(interval)
  }, [shift.teaching_started_at])

  useEffect(() => {
    function keyDown(event) {
      const action = resolveTeachingShortcut(event, {
        helpOpen, mode,
      })
      if (!action) return
      if (['undo', 'redo', 'next', 'previous'].includes(action) && mode !== 'whiteboard') return
      if (action === 'fit' || action === 'fit-width') return
      event.preventDefault()
      if (action === 'undo') undo()
      else if (action === 'redo') redo()
      else if (action === 'pointer' || action === 'pen' ||
               action === 'highlight' || action === 'eraser') setTool(action)
      else if (action === 'next') switchSheet(1)
      else if (action === 'previous') switchSheet(-1)
      else if (action === 'materials') materialsButtonRef.current?.click()
      else if (action === 'present') { if (materials.length) onMaterialEvent('select', resourceId || materials[0].id) }
      else if (action === 'whiteboard') setMode('whiteboard')
      else if (action === 'open-help') setHelpOpen(true)
      else if (action === 'close-help') setHelpOpen(false)
    }
    window.addEventListener('keydown', keyDown)
    return () => window.removeEventListener('keydown', keyDown)
  }, [helpOpen, undo, redo, switchSheet, mode, materials, resourceId, onMaterialEvent])

  const enterPresentationFocus = useCallback(() => {
    setPresentationFocus(true)
    if (rootRef.current?.requestFullscreen && !document.fullscreenElement) {
      ownedFullscreenRef.current = true
      try {
        Promise.resolve(rootRef.current.requestFullscreen()).catch(() => {
          ownedFullscreenRef.current = false
        })
      } catch {
        ownedFullscreenRef.current = false
      }
    }
  }, [])
  const exitPresentationFocus = useCallback(() => {
    setPresentationFocus(false)
    ownedFullscreenRef.current = false
    if (document.fullscreenElement === rootRef.current) {
      Promise.resolve(document.exitFullscreen?.()).catch(() => {})
    }
  }, [])
  useEffect(() => {
    const fullscreenExit = () => {
      if (ownedFullscreenRef.current && document.fullscreenElement !== rootRef.current) {
        exitPresentationFocus()
      }
    }
    const escapeFocus = (event) => {
      if (event.key === 'Escape' && presentationFocus && !helpOpen) exitPresentationFocus()
    }
    document.addEventListener('fullscreenchange', fullscreenExit)
    window.addEventListener('keydown', escapeFocus)
    return () => {
      document.removeEventListener('fullscreenchange', fullscreenExit)
      window.removeEventListener('keydown', escapeFocus)
    }
  }, [exitPresentationFocus, presentationFocus, helpOpen])
  useEffect(() => {
    if (!presentationFocus) return undefined
    const frame = window.requestAnimationFrame(() => focusExitButtonRef.current?.focus())
    return () => window.cancelAnimationFrame(frame)
  }, [presentationFocus, mode])

  const canFinish = !busy && !offline && memoryReady && !finishing && saveState !== 'error'
  const elapsedLabel = String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0')
  const goToMaterial = () => {
    if (selectedResource) onMaterialEvent('select', selectedResource.id)
    else if (materials.length === 1) onMaterialEvent('select', materials[0].id)
    else materialsButtonRef.current?.click()
  }

  return <div ref={rootRef} className="live-room-enter flex h-screen supports-[height:100dvh]:h-dvh min-h-0 w-full max-w-[100vw] overflow-hidden bg-[#F4F7FB]">
    <EndTeachingSessionDialog open={endOpen} board elapsedLabel={Math.floor(seconds / 60) + " min"}
      resourcesUsed={materials.length} onCancel={() => setEndOpen(false)} onEnd={finish}/>
    {finishing && <div role="status" aria-live="polite" className="fixed inset-0 z-[75] flex items-center justify-center bg-white/85 p-8 text-center text-[18px] font-semibold text-ink">
      Saving the complete lesson to Class Memory. Keep this smartboard open until handoff is confirmed…
    </div>}
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      {!presentationFocus && <header aria-label="Current lesson" className="flex min-h-12 shrink-0 items-center justify-between gap-3 border-b border-line bg-white px-4 py-2 sm:px-5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-500" aria-hidden="true"/>
          <h1 className="truncate text-sm font-semibold text-ink sm:text-base">{shift.class_name || 'Classroom'}</h1>
          {shift.class_subject && <span className="hidden truncate border-l border-line pl-3 text-sm text-muted sm:block">{shift.class_subject}</span>}
        </div>
        <div className="min-w-0 truncate text-sm text-muted" title={mode === 'resource' ? selectedResource?.name : active.name}>
          {mode === 'resource' ? selectedResource?.name : active.name}
          {mode === 'resource' && selectedResource?.visibility === 'present-only' && <span className="ml-2 text-xs text-attention">Present only · not saved to Class Memory</span>}
        </div>
        <div className="flex shrink-0 items-center gap-3"><TeachingSaveIndicator state={visibleSaveState} compact/><span className="text-sm font-medium tabular-nums text-muted">{elapsedLabel}</span></div>
      </header>}
      {(error || offline) && <p role="alert" className="shrink-0 border-b border-danger/30 bg-danger-soft px-4 py-2 text-[12px] font-semibold text-danger">
        {error || 'Offline: new strokes remain on this screen until the server confirms a checkpoint. Do not close or hand over.'}
      </p>}
      {!memoryReady && <div role="status" className="shrink-0 bg-attention-soft px-4 py-3 text-[13px] text-attention-strong">
        {saveError || 'Restoring this class’s saved teaching checkpoint before drawing…'}
        {saveError && <button className="ml-3 underline" type="button" onClick={() => window.location.reload()}>Retry restore</button>}
      </div>}
      {memoryReady && visits.some(visit => visit.viewportCaptureLimited) && <div role="status" className="shrink-0 bg-attention-soft px-4 py-2 text-[12px] text-attention-strong">Recorded view history is full. Ordinary handwriting and lesson saving continue.</div>}
      {memoryReady && saveError && <div role="alert" className="shrink-0 border-b border-danger/30 bg-danger-soft px-4 py-2 text-[12px] text-danger">
        <strong>Save failed — handoff blocked.</strong> {saveError} <button type="button" className="ml-2 underline" onClick={() => { void flushCheckpoint(true) }}>Retry save</button>
      </div>}
      {materialsBusy && <p role="status" className="shrink-0 bg-white px-4 py-2 text-[12px] text-muted">Loading this teacher’s class materials…</p>}
      {materialsError && <p role="alert" className="shrink-0 border-b border-danger/20 bg-danger-soft px-4 py-2 text-[12px] text-danger">{materialsError}</p>}
      {memoryReady && <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <main aria-label="Shared classroom teaching desk" className={(mode === 'whiteboard' ? 'flex' : 'hidden') + ' min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[#F5F7FA]'}>
          <PresenterToolbar
            mode="whiteboard" classroom boardDock boardActive={mode === 'whiteboard'} dockTarget={dockTarget}
            focusMode={presentationFocus && mode === 'whiteboard'}
            palmErase={palmErase} onPalmEraseChange={setPalmErase}
            resource={null} resources={materials} boards={sheets}
            activeId={resourceId} activeBoardId={activeId}
            onSelectResource={(id) => onMaterialEvent('select', id)} onSelectBoard={setActiveId}
            page={1}
            boardName={active.name} boardIndex={index} boardCount={sheets.length}
            onPreviousBoard={() => switchSheet(-1)}
            onNextBoard={() => switchSheet(1)}
            onNewBoard={addSheet}
            boardBackground={active.backgroundStyle}
            onBoardBackgroundChange={(backgroundStyle) => updateActive((sheet) => ({ ...sheet, backgroundStyle }))}
            activeTool={tool} onToolChange={setTool}
            penColor={penColor} highlightColor={highlightColor}
            penSize={penSize} highlightSize={highlightSize}
            eraserRadius={eraserRadius} onEraserRadiusChange={setEraserRadius}
            onPenColorChange={setPenColor} onHighlightColorChange={setHighlightColor}
            onPenSizeChange={setPenSize} onHighlightSizeChange={setHighlightSize}
            onUndo={undo} onRedo={redo} onClear={clear}
            canUndo={active.undo.length > 0 || active.strokes.length > 0}
            canRedo={active.redo.length > 0}
          />
          {message && <div role="status" className="flex items-center justify-between gap-3 border-b border-line bg-white px-4 py-2 text-[12px] text-ink">
            <span>{message}</span><button type="button" onClick={() => setMessage('')} aria-label="Dismiss information"><X size={15}/></button>
          </div>}
          <div className="relative flex min-h-0 flex-1 items-stretch justify-stretch overflow-hidden">
            <WhiteboardStage
              name={active.name}
              backgroundStyle={active.backgroundStyle}
              overlay={<AnnotationLayer
                key={active.id}
                targetKey={active.id}
                tool={tool}
                color={tool === 'highlight' ? highlightColor : penColor}
                width={tool === 'highlight' ? highlightSize : penSize}
                opacity={tool === 'highlight' ? 0.32 : 0.95}
                strokes={active.strokes}
                eraserRadius={eraserRadius} boardTouch palmErase={palmErase} stageActive={mode === 'whiteboard'}
                onAddStroke={(stroke) => recordStrokes((existing) => [...existing, stroke])}
                onEraseCommit={(strokes) => recordStrokes(strokes)}
              />}
            />
          </div>
        </main>
        <BoardTeacherResourceStage
          shift={shift} resource={selectedResource}
          active={mode === 'resource'}
          materials={materials}
          onWhiteboard={() => setMode('whiteboard')}
          onSelectResource={onMaterialEvent}
          onInkChanged={setHasResourceInk}
          resourceInk={resourceInk} onResourceInkChange={setResourceInk}
          resourcePages={resourcePages} onResourcePagesChange={setResourcePages}
          captureTargetKey={captureTargetKey} onSettledCapture={recordSettledView}
          focusMode={presentationFocus && mode === 'resource'}
          inkSettings={inkSettings} dockTarget={dockTarget}
        />
      </div>}
      <nav aria-label="Classroom board controls" className="board-session-dock shrink-0 border-t border-line bg-white px-3 py-1.5">
        <div className="board-session-navigation flex min-w-0 items-center gap-1">
          <TeachingSurfaceSwitcher compact touch
            triggerRef={materialsButtonRef}
            emptyResourceMessage="No materials shared with this class."
            resources={materials} boards={sheets} mode={mode}
            activeId={resourceId} activeBoardId={activeId}
            onSelectResource={(id) => onMaterialEvent('select', id)}
            onSelectBoard={(id) => { setActiveId(id); setMode('whiteboard') }}
            disabled={!memoryReady}
          />
          <button type="button" className="board-nav-button" disabled={!memoryReady || !materials.length} aria-pressed={mode === 'resource'} onClick={goToMaterial}><Presentation size={20}/> Present</button>
          <button type="button" className="board-nav-button" disabled={!memoryReady} aria-pressed={mode === 'whiteboard'} onClick={() => setMode('whiteboard')}><Pencil size={20}/> Whiteboard</button>
        </div>
        <div className="board-drawing-controls min-w-0" ref={setDockTarget}/>
        <div className="board-session-actions flex shrink-0 items-center gap-1">
          {presentationFocus && mode === 'resource' && selectedResource?.visibility === 'present-only' && <span className="text-xs text-attention">Present only · not saved</span>}
          {presentationFocus && <TeachingSaveIndicator state={visibleSaveState} compact/>}
          <button type="button" className="board-nav-button" aria-label="Keyboard shortcuts" title="Keyboard shortcuts" onClick={() => setHelpOpen(true)}><Keyboard size={20}/></button>
          {presentationFocus ? <button type="button" className="board-nav-button" ref={focusExitButtonRef} aria-label="Exit presentation focus" onClick={exitPresentationFocus}><Minimize2 size={20}/><span className="sr-only">Exit focus</span></button>
            : <button type="button" className="board-nav-button" aria-label="Enter presentation focus" onClick={enterPresentationFocus}><Maximize2 size={20}/><span className="sr-only">Full screen</span></button>}
          <button type="button" className="focus-ring min-h-12 rounded-lg bg-danger-strong px-3 text-sm font-semibold text-white disabled:opacity-40" disabled={!canFinish} onClick={() => setEndOpen(true)}>{'Finish & hand over'}</button>
        </div>
      </nav>
    </div>
    {helpOpen && <div className="fixed inset-0 z-[80] grid place-items-center bg-black/60 p-4" role="presentation">
      <section role="dialog" aria-modal="true" aria-labelledby="room-board-shortcuts" className="w-full max-w-[450px] rounded-xl bg-white p-6 shadow-xl">
        <h2 id="room-board-shortcuts" className="text-[20px] font-semibold text-ink">Whiteboard shortcuts</h2>
        <p className="mt-2 text-[13px] text-muted">1 Pointer · 3 Pen · 4 Highlight · 5 Eraser · M Materials · Esc Close. On whiteboard: Left/Right sheets · Ctrl/Cmd+Z Undo · Ctrl/Cmd+Shift+Z Redo.</p>
        <button type="button" className="focus-ring mt-5 rounded-lg bg-brand px-4 py-2 text-white" onClick={() => setHelpOpen(false)}>Close</button>
      </section>
    </div>}
  </div>
}
