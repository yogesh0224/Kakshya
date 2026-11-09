import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle, X } from 'lucide-react'
import {
  AnnotationLayer, DeskRail, LiveTopBar, PresenterToolbar, WhiteboardStage,
} from '../pages/LiveTeachingPage'
import { resolveTeachingShortcut } from '../lib/teachingKeyboardShortcuts'

// The institution board is a restricted appliance, never a personal
// authenticated teaching session. Reuse the same presentational components
// as /classes/:classId/live, but NEVER call private teaching/material APIs
// from the board's four-digit PIN claim.
const emptySheet = (count) => ({
  id: 'board-' + count,
  name: 'Whiteboard ' + count,
  backgroundStyle: 'grid',
  strokes: [], undo: [], redo: [],
})

export default function SharedBoardTeachingDesk({
  shift, busy, onFinish, error = '', offline = false,
}) {
  const rootRef = useRef(null)
  const [sheets, setSheets] = useState(() => [emptySheet(1)])
  const [activeId, setActiveId] = useState('board-1')
  const [materialsOpen, setMaterialsOpen] = useState(false)
  const [tool, setTool] = useState('pen')
  const [penColor, setPenColor] = useState('#155EEF')
  const [highlightColor, setHighlightColor] = useState('#FEC84B')
  const [penSize, setPenSize] = useState(5)
  const [highlightSize, setHighlightSize] = useState(22)
  const [eraserRadius, setEraserRadius] = useState(8)
  const [helpOpen, setHelpOpen] = useState(false)
  const [message, setMessage] = useState('')
  const [seconds, setSeconds] = useState(0)

  const index = Math.max(0, sheets.findIndex((sheet) => sheet.id === activeId))
  const active = sheets[index]
  const updateActive = useCallback((modifier) => {
    setSheets((current) => current.map((sheet) =>
      sheet.id === activeId ? modifier(sheet) : sheet,
    ))
  }, [activeId])

  const recordStrokes = useCallback((next) => {
    updateActive((sheet) => ({
      ...sheet,
      undo: [...sheet.undo.slice(-39), sheet.strokes],
      strokes: typeof next === 'function' ? next(sheet.strokes) : next,
      redo: [],
    }))
  }, [updateActive])
  const undo = useCallback(() => updateActive((sheet) => sheet.undo.length
    ? {
      ...sheet,
      strokes: sheet.undo[sheet.undo.length - 1],
      undo: sheet.undo.slice(0, -1),
      redo: [...sheet.redo, sheet.strokes],
    } : sheet), [updateActive])
  const redo = useCallback(() => updateActive((sheet) => sheet.redo.length
    ? {
      ...sheet,
      strokes: sheet.redo[sheet.redo.length - 1],
      redo: sheet.redo.slice(0, -1),
      undo: [...sheet.undo, sheet.strokes],
    } : sheet), [updateActive])
  const clear = useCallback(() => {
    if (!active.strokes.length || !window.confirm(
      'Clear this whiteboard sheet? Board-only ink has not been saved.',
    )) return
    recordStrokes([])
  }, [active.strokes.length, recordStrokes])
  const addSheet = useCallback(() => {
    if (sheets.length >= 20) {
      setMessage('Board-only mode supports up to 20 temporary whiteboard sheets.')
      return
    }
    const next = emptySheet(sheets.length + 1)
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
  }, [helpOpen, undo, redo, switchSheet])

  return <div ref={rootRef} className="live-room-enter flex h-screen min-h-0 w-full max-w-[100vw] overflow-hidden bg-[#F4F7FB]">
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      <LiveTopBar
        item={{ name: shift.class_name || 'Classroom', subject: shift.class_subject || '' }}
        elapsed={seconds}
        participantCount={0} totalStudents={0}
        teachingMode="classroom"
        memorySaveState="board-ephemeral"
        endLabel="Finish & hand over"
        onEnd={() => onFinish(shift)}
        canEnd={!busy}
        materialsOpen={materialsOpen}
        materialsCount={0}
        onToggleMaterials={() => setMaterialsOpen((old) => !old)}
        onPresent={() => setMessage('Private teaching materials need a personal teacher-approved grant.')}
        onWhiteboard={() => setTool('pen')}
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
        stageMode="whiteboard"
      />
      {(error || offline) && <p role="alert" className="shrink-0 border-b border-danger/30 bg-danger-soft px-4 py-2 text-[12px] font-semibold text-danger">
        {error || 'Offline: board ink is temporary and cannot be saved.'}
      </p>}
      <div className="shrink-0 border-b border-attention/20 bg-attention-soft px-4 py-2 text-[12px] font-medium text-attention-strong">
        <AlertTriangle size={14} className="mr-1 inline-block" aria-hidden="true"/>
        Board-only preview: handwriting will be lost on refresh or handoff. Private materials and Class Memory saving are not enabled for a PIN-only turn.
      </div>
      <div className={'grid min-h-0 flex-1 grid-cols-1 ' + (materialsOpen ? 'lg:grid-cols-[256px_minmax(0,1fr)]' : '')}>
        {materialsOpen && <DeskRail
          resources={[]} positions={{}} activeId=""
          onSelect={() => {}} boards={sheets} activeBoardId={activeId}
          onWhiteboard={setActiveId} onAddWhiteboard={addSheet}
          onAddResource={() => setMessage('Teacher Library resources are locked on the shared board until personally approved access is available.')}
          mode="whiteboard"
        />}
        <main aria-label="Shared classroom teaching desk" className="flex min-h-0 min-w-0 flex-col overflow-hidden bg-[#F5F7FA]">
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
      </div>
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
