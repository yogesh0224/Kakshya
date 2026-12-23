import EndTeachingSessionDialog from './EndTeachingSessionDialog'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, Keyboard, Minimize2, Pencil, X } from 'lucide-react'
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
  AnnotationLayer, DeskRail, LiveTopBar, PresenterToolbar, WhiteboardStage,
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
  const [sheets, setSheets] = useState(() => [temporaryBoardSheet(1)])
  const [activeId, setActiveId] = useState('board-1')
  const [materialsOpen, setMaterialsOpen] = useState(false)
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
  const [penSize, setPenSize] = useState(5)
  const [highlightSize, setHighlightSize] = useState(22)
  const [eraserRadius, setEraserRadius] = useState(8)
  const [helpOpen, setHelpOpen] = useState(false)
  const [message, setMessage] = useState('')
  const [seconds, setSeconds] = useState(0)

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
    const next = temporaryBoardSheet(sheets.length + 1)
    setSheets((current) => [...current, next])
    setActiveId(next.id)
  }, [sheets.length])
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
    if (mode !== 'whiteboard') return undefined
    function keyDown(event) {
      const action = resolveTeachingShortcut(event, {
        helpOpen, mode: 'whiteboard',
      })
      if (!action) return
      if (action === 'present' || action === 'fit' || action === 'fit-width') return
      event.preventDefault()
      if (action === 'undo') undo()
      else if (action === 'redo') redo()
      else if (action === 'pointer' || action === 'pen' ||
               action === 'highlight' || action === 'eraser') setTool(action)
      else if (action === 'next') switchSheet(1)
      else if (action === 'previous') switchSheet(-1)
      else if (action === 'materials') setMaterialsOpen((old) => !old)
      else if (action === 'open-help') setHelpOpen(true)
      else if (action === 'close-help') setHelpOpen(false)
    }
    window.addEventListener('keydown', keyDown)
    return () => window.removeEventListener('keydown', keyDown)
  }, [helpOpen, undo, redo, switchSheet, mode])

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

  const focusSurfaceControls = presentationFocus ? <>
    <TeachingSurfaceSwitcher compact
      emptyResourceMessage="No materials shared with this class."
      resources={materials} boards={sheets} mode={mode}
      activeId={resourceId} activeBoardId={activeId}
      onSelectResource={(id) => onMaterialEvent('select', id)}
      onSelectBoard={(id) => { setActiveId(id); setMode('whiteboard') }}
      disabled={!memoryReady}
    />
    <button type="button" aria-label="Switch to whiteboard" aria-pressed={mode === 'whiteboard'}
      onClick={() => setMode('whiteboard')}
      className={'focus-ring inline-flex h-9 shrink-0 items-center gap-1 rounded-[8px] border px-2 text-[12px] font-semibold ' +
        (mode === 'whiteboard' ? 'border-brand/30 bg-brand-soft text-brand' : 'border-line text-ink hover:bg-subtle')}>
      <Pencil size={14} aria-hidden="true"/> Board
    </button>
    <button type="button" aria-label="Keyboard shortcuts" title="Keyboard shortcuts"
      onClick={() => setHelpOpen(true)}
      className="focus-ring grid h-9 w-9 shrink-0 place-items-center rounded-[8px] border border-line text-ink hover:bg-subtle">
      <Keyboard size={16} aria-hidden="true"/>
    </button>
  </> : null
  const focusPinnedControls = presentationFocus ? <div role="group"
    aria-label="Focus teaching controls" className="flex shrink-0 items-center gap-1 border-l border-line pl-1.5">
    <TeachingSaveIndicator state={visibleSaveState} compact/>
    <button type="button" ref={focusExitButtonRef} onClick={exitPresentationFocus}
      aria-label="Exit presentation focus" title="Exit presentation focus (Esc)"
      className="focus-ring inline-flex h-9 shrink-0 items-center gap-1 rounded-[8px] border border-line bg-white px-2 text-[12px] font-semibold text-ink hover:bg-subtle">
      <Minimize2 size={15} aria-hidden="true"/> Exit focus
    </button>
  </div> : null

  return <div ref={rootRef} className="live-room-enter flex h-screen supports-[height:100dvh]:h-dvh min-h-0 w-full max-w-[100vw] overflow-hidden bg-[#F4F7FB]">
    <EndTeachingSessionDialog open={endOpen} board elapsedLabel={Math.floor(seconds / 60) + " min"}
      resourcesUsed={materials.length} onCancel={() => setEndOpen(false)} onEnd={finish}/>
    {finishing && <div role="status" aria-live="polite" className="fixed inset-0 z-[75] flex items-center justify-center bg-white/85 p-8 text-center text-[18px] font-semibold text-ink">
      Saving the complete lesson to Class Memory. Keep this smartboard open until handoff is confirmed…
    </div>}
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      {!presentationFocus && <LiveTopBar
        item={{ name: shift.class_name || 'Classroom', subject: shift.class_subject || '' }}
        elapsed={seconds}
        participantCount={0} totalStudents={0}
        teachingMode="classroom"
        memorySaveState={visibleSaveState}
        endLabel="Finish & hand over"
        onEnd={() => setEndOpen(true)}
        canEnd={!busy && !offline && memoryReady && !finishing && saveState !== 'error'}
        materialsOpen={materialsOpen}
        materialsCount={materials.length}
        onToggleMaterials={() => setMaterialsOpen((old) => !old)}
        onPresent={() => {
          if (!memoryReady) return
          if (!materials.length) setMessage('No materials uploaded by this teacher to this class are available.')
          else { setResourceId(selectedResource?.id || materials[0].id); setMode('resource') }
        }}
        onWhiteboard={() => { if (memoryReady) setMode('whiteboard') }}
        onShowShortcuts={() => setHelpOpen(true)}
        onFocus={enterPresentationFocus}
        stageMode={mode}
      />}
      {(error || offline) && <p role="alert" className="shrink-0 border-b border-danger/30 bg-danger-soft px-4 py-2 text-[12px] font-semibold text-danger">
        {error || 'Offline: new strokes remain on this screen until the server confirms a checkpoint. Do not close or hand over.'}
      </p>}
      {!memoryReady && <div role="status" className="shrink-0 bg-attention-soft px-4 py-3 text-[13px] text-attention-strong">
        {saveError || 'Restoring this class’s saved teaching checkpoint before drawing…'}
        {saveError && <button className="ml-3 underline" type="button" onClick={() => window.location.reload()}>Retry restore</button>}
      </div>}
      {memoryReady && visits.some(visit => visit.viewportCaptureLimited) && <div role="status" className="shrink-0 bg-attention-soft px-4 py-2 text-[12px] text-attention-strong">Recorded view history is full. Ordinary handwriting and lesson saving continue.</div>}
      {memoryReady && saveError && <div role="alert" className="shrink-0 border-b border-danger/30 bg-danger-soft px-4 py-2 text-[12px] text-danger">
        {saveError} <button type="button" className="ml-2 underline" onClick={() => { void flushCheckpoint(true) }}>Retry save</button>
      </div>}
      {memoryReady && !presentationFocus && <div className="shrink-0 border-b border-line bg-white px-4 py-1.5 text-[11px] text-muted">
        Class Memory checkpoint: {visibleSaveState === 'saved' ? 'All changes saved' : visibleSaveState === 'saving' ? 'Saving…' : visibleSaveState === 'error' ? 'Save failed — handoff blocked' : 'Restoring…'}
      </div>}
      {materialsBusy && <p role="status" className="shrink-0 bg-white px-4 py-2 text-[12px] text-muted">Loading this teacher’s class materials…</p>}
      {materialsError && <p role="alert" className="shrink-0 border-b border-danger/20 bg-danger-soft px-4 py-2 text-[12px] text-danger">{materialsError}</p>}
      {memoryReady && <div className={'grid min-h-0 flex-1 grid-cols-1 ' + (materialsOpen && !presentationFocus ? 'lg:grid-cols-[256px_minmax(0,1fr)]' : '')}>
        {materialsOpen && !presentationFocus && <DeskRail
          resources={materials} positions={{}} activeId={resourceId}
          onSelect={(id) => onMaterialEvent('select', id)}
          boards={sheets} activeBoardId={activeId}
          onWhiteboard={(id) => { setActiveId(id); setMode('whiteboard') }}
          onAddWhiteboard={() => { addSheet(); setMode('whiteboard') }}
          onAddResource={() => setMessage('Class materials must be attached by the teacher in their personal workspace.')}
          allowAddResources={false}
          emptyResourceMessage="No files attached to this class by the current teacher. Add teaching materials from your personal workspace."
          mode={mode}
        />}
        <main aria-label="Shared classroom teaching desk" className={(mode === 'whiteboard' ? 'flex' : 'hidden') + ' min-h-0 min-w-0 flex-col overflow-hidden bg-[#F5F7FA]'}>
          <PresenterToolbar
            mode="whiteboard" classroom
            focusMode={presentationFocus && mode === 'whiteboard'}
            focusSurfaceControls={mode === 'whiteboard' ? focusSurfaceControls : null}
            focusPinnedControls={mode === 'whiteboard' ? focusPinnedControls : null}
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
                eraserRadius={eraserRadius}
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
          focusSurfaceControls={mode === 'resource' ? focusSurfaceControls : null}
          focusPinnedControls={mode === 'resource' ? focusPinnedControls : null}
        />
      </div>}
    </div>
    {helpOpen && <div className="fixed inset-0 z-[80] grid place-items-center bg-black/60 p-4" role="presentation">
      <section role="dialog" aria-modal="true" aria-labelledby="room-board-shortcuts" className="w-full max-w-[450px] rounded-xl bg-white p-6 shadow-xl">
        <h2 id="room-board-shortcuts" className="text-[20px] font-semibold text-ink">Whiteboard shortcuts</h2>
        <p className="mt-2 text-[13px] text-muted">1 Pointer · 3 Pen · 4 Highlight · 5 Eraser · Left/Right sheets · Ctrl/Cmd+Z Undo · Ctrl/Cmd+Shift+Z Redo · M Materials · Esc Close</p>
        <button type="button" className="focus-ring mt-5 rounded-lg bg-brand px-4 py-2 text-white" onClick={() => setHelpOpen(false)}>Close</button>
      </section>
    </div>}
  </div>
}
