import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Pen, Highlighter, Eraser, Undo2, Redo2, Presentation, RotateCcw } from 'lucide-react'
import BoardSessionDock from '../BoardSessionDock'
import { commitTemporaryStrokes, undoTemporaryStrokes, redoTemporaryStrokes } from '../../lib/sharedBoardInk'
import { boardView, touchesStroke } from './lessonGeometry'
import { MountainLesson, Marks, problem } from './LessonArt'

const tools = { Pen, Highlighter, Eraser, Undo: Undo2, Redo: Redo2 }

function point(event) {
  const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(
    event.currentTarget.getScreenCTM().inverse(),
  )
  return [x, y]
}

function BoardCanvas({ canvas, expanded, page, sheet, tool, commit, replay, reduced }) {
  const [size, setSize] = useState({ width: 1280, height: 412 })
  const [draft, setDraft] = useState(null)
  const pointer = useRef(null)
  const sequence = useRef(sheet.strokes.at(-1)?.id ?? 0)
  useLayoutEffect(() => {
    const el = canvas.current
    const resize = () => {
      if (el.clientWidth && el.clientHeight) setSize({ width: el.clientWidth, height: el.clientHeight })
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    return () => observer.disconnect()
  }, [canvas, expanded])
  const { width, height } = size

  function start(event) {
    if (event.button !== 0 || pointer.current || !event.isPrimary) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    pointer.current = {
      id: event.pointerId,
      base: sheet,
      strokes: sheet.strokes,
      stroke: { id: ++sequence.current, tool, weight: tool === 'Pen' ? 4 : 27, points: [point(event)] },
    }
    extend(event)
  }

  function extend(event) {
    const current = pointer.current
    if (current?.id !== event.pointerId || current.base !== sheet) return
    const sample = point(event)
    if (current.stroke.tool === 'Eraser') {
      current.strokes = current.strokes.filter((stroke) => !touchesStroke(stroke, sample))
    } else {
      const stroke = current.stroke
      stroke.points.push(sample)
      current.strokes = [...sheet.strokes, { ...stroke, points: stroke.points.slice() }]
    }
    setDraft(current.strokes)
  }

  function cancel(event) {
    if (pointer.current?.id !== event.pointerId) return
    pointer.current = null
    setDraft(null)
  }

  function finish(event) {
    if (pointer.current?.id !== event.pointerId) return
    extend(event)
    const { base, stroke, strokes } = pointer.current
    if (base === sheet && (stroke.tool !== 'Eraser' || strokes.length < sheet.strokes.length)) {
      commit(commitTemporaryStrokes(sheet, strokes))
    }
    cancel(event)
  }

  return (
    <svg
      className="board-canvas"
      ref={canvas}
      viewBox={boardView(width, height, expanded).join(' ')}
      preserveAspectRatio="xMidYMax meet"
      role="img"
      aria-label={page ? 'Practice whiteboard' : problem}
      data-tool={tool}
      onPointerDown={start}
      onPointerMove={extend}
      onPointerUp={finish}
      onPointerCancel={cancel}
      onLostPointerCapture={cancel}
      onDragStart={(event) => event.preventDefault()}
    >
      {!page && <MountainLesson width={width} replay={replay} reduced={reduced} />}
      <Marks strokes={draft ?? sheet.strokes} />
    </svg>
  )
}

export default function SampleBoard({ children, sheets, setSheets, canvas, reduced, onFinish, reading }) {
  const [page, setPage] = useState(0)
  const [tool, setTool] = useState('Pen')
  const [replay, setReplay] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const [dock, setDock] = useState(null)
  const lesson = useRef(null)
  const sheet = sheets[page]

  function commit(next) {
    setSheets((current) => current.map((item, i) => (i === page ? next : item)))
  }

  function choose(key) {
    if (key === 'Undo') commit(undoTemporaryStrokes(sheet))
    else if (key === 'Redo') commit(redoTemporaryStrokes(sheet))
    else setTool(key)
  }

  function showMaterial() {
    setPage(0)
    setReplay((value) => value + 1)
  }

  useLayoutEffect(() => {
    if (!expanded) return
    const group = lesson.current
    const outside = group
      .closest('.public-landing')
      .querySelectorAll('.skip, #top, .intro, .after, #schools, #notebook, footer')
    outside.forEach((el) => {
      el.inert = true
    })
    group.querySelector('.board-fullscreen-direct')?.focus({ preventScroll: true })
    return () => {
      outside.forEach((el) => {
        el.inert = false
      })
      group.querySelector('.board-fullscreen-direct')?.focus({ preventScroll: true })
    }
  }, [expanded])

  useEffect(() => {
    function shortcut(event) {
      if (reading || event.defaultPrevented || event.target.closest('input,textarea,[contenteditable]')) return
      if (event.key === 'Escape' && expanded) setExpanded(false)
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'z') return
      const rect = lesson.current.getBoundingClientRect()
      if (rect.bottom <= 0 || rect.top >= window.innerHeight) return
      event.preventDefault()
      const edit = event.shiftKey ? redoTemporaryStrokes : undoTemporaryStrokes
      setSheets((current) => current.map((item, i) => (i === page ? edit(item) : item)))
    }
    document.addEventListener('keydown', shortcut)
    return () => document.removeEventListener('keydown', shortcut)
  }, [expanded, page, reading, setSheets])

  return (
    <>
      <section className="opening" aria-labelledby="headline">
        <div className="paper" />
        {children}
        <div
          id="lesson"
          ref={lesson}
          role="group"
          aria-label="Sample maths lesson"
          className={expanded ? 'expanded' : ''}
        >
          <div className="plane" id="how-it-works">
            <BoardCanvas key={page} {...{ canvas, expanded, page, sheet, tool, commit, replay, reduced }} />
          </div>
          <div className="lesson-dock">
            <BoardSessionDock
              materialsPicker={
                <button
                  type="button"
                  className="board-nav-button board-material-trigger"
                  aria-pressed={!page}
                  title="Heights and distances"
                  aria-label="Materials"
                  onClick={showMaterial}
                >
                  <Presentation size={19} />
                  <span>Materials</span>
                </button>
              }
              mode={page ? 'whiteboard' : 'resource'}
              onWhiteboard={() => setPage(1)}
              setDockTarget={setDock}
              presentationFocus={expanded}
              enterPresentationFocus={() => setExpanded(true)}
              exitPresentationFocus={() => setExpanded(false)}
              canFinish
              finishLabel="Finish example and view saved notes"
              onFinish={() => {
                setExpanded(false)
                onFinish(page)
              }}
            />
            {dock &&
              createPortal(
                <div className="board-primary-tools">
                  {Object.entries(tools).map(([name, Icon]) => (
                    <button
                      type="button"
                      className="board-tool-button"
                      key={name}
                      aria-label={name}
                      title={name}
                      aria-pressed={name === 'Undo' || name === 'Redo' ? undefined : tool === name}
                      onClick={() => choose(name)}
                      disabled={(name === 'Undo' && !sheet.undo.length) || (name === 'Redo' && !sheet.redo.length)}
                    >
                      <Icon size={20} />
                    </button>
                  ))}
                </div>,
                dock,
              )}
          </div>
        </div>
      </section>
      <div className="after bound">
        <span>Sample lesson</span>
        <span aria-live="polite">{page ? 'Whiteboard' : 'Heights and distances'}</span>
        <button type="button" className="replay" onClick={showMaterial}>
          <RotateCcw size={17} />
          Replay
        </button>
      </div>
    </>
  )
}
