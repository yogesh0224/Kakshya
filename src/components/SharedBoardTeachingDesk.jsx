import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, X } from 'lucide-react'
import BoardTeacherResourceStage from './BoardTeacherResourceStage'
import { loadBoardTeacherMaterials } from '../lib/classroomAccessApi'
import { useBoardMemorySync } from '../lib/boardMemorySync'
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
  shift, busy, onFinish, error = '', offline = false,
}) {
  const rootRef = useRef(null)
  const restoredStageModeRef = useRef('whiteboard')
  const [sheets, setSheets] = useState(() => [temporaryBoardSheet(1)])
  const [activeId, setActiveId] = useState('board-1')
  const [materialsOpen, setMaterialsOpen] = useState(true)
  const [materials, setMaterials] = useState([])
  const [materialsBusy, setMaterialsBusy] = useState(true)
  const [materialsError, setMaterialsError] = useState('')
  const [mode, setMode] = useState('whiteboard')
  const [resourceId, setResourceId] = useState('')
  const [hasResourceInk, setHasResourceInk] = useState(false)
  const [resourcePages, setResourcePages] = useState({})
  const [resourceInk, setResourceInk] = useState({})
  const [visits, setVisits] = useState([])
  const [tool, setTool] = useState('pen')
  const [penColor, setPenColor] = useState('#155EEF')
  const [highlightColor, setHighlightColor] = useState('#FEC84B')
  const [penSize, setPenSize] = useState(5)
  const [highlightSize, setHighlightSize] = useState(22)
  const [eraserRadius, setEraserRadius] = useState(8)
  const [helpOpen, setHelpOpen] = useState(false)
  const [message, setMessage] = useState('')
  const [seconds, setSeconds] = useState(0)

  const activePage = resourcePages[resourceId] || 1
  const stage = useMemo(() => mode === 'resource' && resourceId
    ? { mode: 'resource', resource_id: resourceId, page: activePage }
    : { mode: 'whiteboard', board_key: activeId },
    [mode, resourceId, activePage, activeId],
  )
  const visitSnapshot = useCallback((visit) => {
    if (visit.kind === 'whiteboard') {
      const sheet = sheets.find((entry) => entry.id === visit.board_key)
      return {
        strokes_snapshot: sheet?.strokes || [],
        background_style_snapshot: sheet?.backgroundStyle || 'grid',
      }
    }
    return {
      strokes_snapshot: resourceInk[
        String(visit.resource_id) + ':' + Number(visit.page || 1)
      ]?.strokes || [],
    }
  }, [sheets, resourceInk])

  const draft = useMemo(() => ({
    whiteboards: sheets.map((sheet) => ({
      client_key: sheet.id, name: sheet.name,
      background_style: sheet.backgroundStyle, strokes: sheet.strokes,
    })),
    annotations: Object.entries(resourceInk).map(([key, sheet]) => {
      const separator = key.lastIndexOf(':')
      return {
        resource_id: key.slice(0, separator),
        page: Number(key.slice(separator + 1)),
        strokes: sheet.strokes,
      }
    }),
    // Only the current visit remains mutable. Earlier visits were frozen
    // at the moment we navigated away, as in Django's TeachingMoment trace.
    visits: visits.map((visit, i) => i === visits.length - 1
      ? { ...visit, ...visitSnapshot(visit) } : visit),
    stage,
  }), [sheets, resourceInk, visits, stage, visitSnapshot])

  const restoreLesson = useCallback((saved) => {
    restoredStageModeRef.current = saved.stage?.mode === 'resource' ? 'resource' : 'whiteboard'
    const restored = Array.isArray(saved.whiteboards) && saved.whiteboards.length
      ? saved.whiteboards.map((sheet, i) => ({
        ...temporaryBoardSheet(i + 1),
        id: sheet.client_key,
        name: sheet.name,
        backgroundStyle: sheet.background_style || 'grid',
        strokes: Array.isArray(sheet.strokes) ? sheet.strokes : [],
      }))
      : [temporaryBoardSheet(1)]
    setSheets(restored)
    const nextInk = {}
    for (const item of saved.annotations || []) {
      const key = String(item.resource_id) + ':' + Number(item.page)
      nextInk[key] = {
        strokes: Array.isArray(item.strokes) ? item.strokes : [],
        undo: [], redo: [],
      }
    }
    setResourceInk(nextInk)
    setVisits(Array.isArray(saved.visits) ? saved.visits : [])
    setActiveId(saved.stage?.mode === 'whiteboard' &&
      restored.some((sheet) => sheet.id === saved.stage.board_key)
      ? saved.stage.board_key : restored[0].id)
    if (saved.stage?.mode === 'resource' && saved.stage.resource_id) {
      setResourceId(saved.stage.resource_id)
      setResourcePages({
        [saved.stage.resource_id]: Math.max(1, Number(saved.stage.page || 1)),
      })
      setMode('resource')
    } else {
      setMode('whiteboard')
    }
  }, [])
  const memory = useBoardMemorySync({
    shiftId: shift.id,
    shiftKey: [shift.id, shift.current_teacher_id, shift.teaching_started_at].join(':'),
    draft, onRestore: restoreLesson,
  })

  // Every explicit sheet/slide visit becomes a TeachingMoment in the existing
  // Django trace. Checkpoint writes are revisioned and idempotent on revisit.
  useEffect(() => {
    if (!memory.ready) return
    const target = stage.mode === 'resource'
      ? { kind: 'resource', resource_id: stage.resource_id, page: stage.page }
      : { kind: 'whiteboard', board_key: stage.board_key }
    setVisits((previous) => {
      const last = previous[previous.length - 1]
      if (last && last.kind === target.kind &&
          (target.kind === 'whiteboard'
            ? last.board_key === target.board_key
            : last.resource_id === target.resource_id && last.page === target.page)) {
        return previous
      }
      if (previous.length >= 250) return previous
      const completed = last
        ? [...previous.slice(0, -1), { ...last, ...visitSnapshot(last) }]
        : previous
      return [
        ...completed, {
          ...target,
          ...visitSnapshot(target),
          client_key: 'visit-' + (previous.length + 1),
        },
      ]
    })
  }, [memory.ready, stage, visitSnapshot])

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
    let requestId = 0
    setMaterialsBusy(true)
    setMaterialsError('')
    setMaterials([])
    setResourceId('')
    setMode('whiteboard')

    async function refreshMaterials(initial = false) {
      const sequence = ++requestId
      const result = await loadBoardTeacherMaterials(shift.id)
      if (!mounted || sequence !== requestId) return
      if (initial) setMaterialsBusy(false)
      if (!result.ok || !Array.isArray(result.data?.materials)) {
        setMaterialsError(result.error || 'Could not retrieve teacher class materials. Check the board session.')
        // An explicit permission denial revokes the presentation immediately.
        // A transient network failure leaves already rendered content visible
        // to the classroom; no new file bytes can be fetched until recovery.
        if (result.status === 401 || result.status === 403) {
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
        visibility: item.visibility || 'teacher-private',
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
      setResourceId((current) => incoming.some((item) => item.id === current)
        ? current : (incoming[0]?.id || ''))
      if (!incoming.length) setMode('whiteboard')
      if (initial && incoming.length) {
        // Do not override a restored whiteboard state just because the teacher
        // has attached resources. Their last acknowledged stage wins.
        if (restoredStageModeRef.current === 'resource') setMode('resource')
        setMaterialsOpen(true)
      }
    }
    void refreshMaterials(true)
    // PIN rotation, teacher removal and room revocation must lock files even
    // when this tab stays open. Endpoint authorization still runs on each
    // individual file/preview request.
    const timer = window.setInterval(() => { void refreshMaterials(false) }, 15000)
    return () => { mounted = false; window.clearInterval(timer) }
  }, [shift.id, shift.current_teacher_id, shift.teaching_started_at])

  const selectedResource = materials.find((item) => item.id === resourceId) || null
  const finish = async () => {
    if (!memory.ready) return
    const acknowledged = await memory.flush()
    if (!acknowledged) {
      setMessage('Your lesson has not been saved. Resolve the save issue before handing over.')
      return
    }
    if (!window.confirm(
      'Finish teaching? The saved lesson will be committed to Class Memory, then this board will clear for the next teacher.',
    )) return
    await onFinish(shift)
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
      'Clear this whiteboard sheet? The change will be saved to Class Memory after Django acknowledges it.',
    )) return
    recordStrokes([])
  }, [active.strokes.length, recordStrokes])
  const addSheet = useCallback(() => {
    if (sheets.length >= 20) {
      setMessage('Board-only mode supports up to 20 temporary whiteboard sheets.')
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

  return <div ref={rootRef} className="live-room-enter flex h-screen min-h-0 w-full max-w-[100vw] overflow-hidden bg-[#F4F7FB]">
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      <LiveTopBar
        item={{ name: shift.class_name || 'Classroom', subject: shift.class_subject || '' }}
        elapsed={seconds}
        participantCount={0} totalStudents={0}
        teachingMode="classroom"
        memorySaveState={memory.state}
        endLabel="Finish & hand over"
        onEnd={finish}
        canEnd={!busy && memory.ready && memory.state !== 'conflict'}
        materialsOpen={materialsOpen}
        materialsCount={materials.length}
        onToggleMaterials={() => setMaterialsOpen((old) => !old)}
        onPresent={() => {
          if (!materials.length) setMessage('No materials uploaded by this teacher to this class are available.')
          else setMode('resource')
        }}
        onWhiteboard={() => setMode('whiteboard')}
        onShowShortcuts={() => setHelpOpen(true)}
        onFocus={() => {
          if (rootRef.current?.requestFullscreen && !document.fullscreenElement) {
            void rootRef.current.requestFullscreen().catch(() => {
              setMessage('Full screen is unavailable in this browser.')
            })
          } else if (document.fullscreenElement) {
            void document.exitFullscreen?.()
          }
        }}
        stageMode={mode}
      />
      {(error || offline) && <p role="alert" className="shrink-0 border-b border-danger/30 bg-danger-soft px-4 py-2 text-[12px] font-semibold text-danger">
        {error || 'Offline: new handwriting is not saved. Reconnect and Retry saves before handing over.'}
      </p>}
      <div className="shrink-0 border-b border-attention/20 bg-attention-soft px-4 py-2 text-[12px] font-medium text-attention-strong">
        <AlertTriangle size={14} className="mr-1 inline-block" aria-hidden="true"/>
        Teacher-owned class materials are available. Ink checkpoints save to Django; Finish &amp; hand over commits the lesson to Class Memory.
      </div>
      {memory.error && <div role="alert" className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-danger/30 bg-danger-soft px-4 py-2 text-[12px] text-danger">
        <span>{memory.error}</span>
        {memory.state === 'error' && <button type="button" className="focus-ring rounded-lg border border-danger px-3 py-1 font-semibold"
          onClick={() => { void memory.retry() }}>Retry saves</button>}
      </div>}
      {memory.ready && <div className="flex shrink-0 items-center justify-end border-b border-line bg-white px-4 py-1">
        <button type="button" onClick={() => { void memory.flush() }} disabled={memory.state === 'conflict'}
          className="focus-ring rounded-lg border border-line px-3 py-1 text-[12px] font-semibold text-brand disabled:opacity-50">
          {memory.state === 'saved' ? 'All changes saved' : 'Save changes'}
        </button>
      </div>}
      {materialsBusy && <p role="status" className="shrink-0 bg-white px-4 py-2 text-[12px] text-muted">Loading this teacher’s class materials…</p>}
      {materialsError && <p role="alert" className="shrink-0 border-b border-danger/20 bg-danger-soft px-4 py-2 text-[12px] text-danger">{materialsError}</p>}
      <div className={'grid min-h-0 flex-1 grid-cols-1 ' + (materialsOpen ? 'lg:grid-cols-[256px_minmax(0,1fr)]' : '')}>
        {materialsOpen && <DeskRail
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
            resource={null} resources={[]} boards={sheets}
            activeId="" activeBoardId={activeId}
            onSelectResource={() => {}} onSelectBoard={setActiveId}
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
          pages={resourcePages} setPages={setResourcePages}
          ink={resourceInk} setInk={setResourceInk}
        />
      </div>
      {(!memory.ready || memory.state === 'conflict') && <div className="absolute inset-0 z-[60] grid place-items-center bg-white/95 p-6 text-center" role="status">
        <div>
          <p className="text-[17px] font-semibold text-ink">
            {memory.state === 'loading' ? 'Restoring your saved classroom lesson…' : 'Classroom lesson locked to protect saved work'}
          </p>
          <p className="mt-2 max-w-[500px] text-[13px] text-muted">
            {memory.error || 'The shared board will unlock writing after Django confirms the latest saved revision.'}
          </p>
        </div>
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
