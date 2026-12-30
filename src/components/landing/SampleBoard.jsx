import { useDemoVisibility, useBoardFocus } from './lessonMotion'
import { useRef, useState, useLayoutEffect, useEffect } from 'react'

import { createPortal } from 'react-dom'
import {
  Monitor,
  Pen,
  Highlighter,
  Eraser,
  Undo2,
  Redo2,
  NotebookTabs,
  Pause,
  Play,
  ChevronLeft,
  Presentation,
  FileText,
  Check,
} from 'lucide-react'
import { select } from 'd3-selection'
import { timer } from 'd3-timer'
import { Lesson } from './BinarySearch'
import { touchesStroke } from './lessonGeometry'
import BoardSessionDock from '../BoardSessionDock'
import { Marks } from './LessonArt'

import {
  commitTemporaryStrokes,
  undoTemporaryStrokes,
  redoTemporaryStrokes,
} from '../../lib/sharedBoardInk'
const titles = ['Present slides', 'Use a whiteboard', 'Review class notes'],
  icons = [Presentation, Pen, NotebookTabs]
const clamp = (x) => Math.max(0, Math.min(1, x))
function point(event) {
  const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(
    event.currentTarget.getScreenCTM().inverse(),
  )
  return [x, y]
}

export function BoardCanvas({ canvas, page, sheet, tool, commit }) {
  const [draft, setDraft] = useState(null)
  const pointer = useRef(null)
  const sequence = useRef(sheet.strokes.at(-1)?.id ?? 0)
  function start(event) {
    if (event.button !== 0 || pointer.current || !event.isPrimary) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    pointer.current = {
      id: event.pointerId,
      base: sheet,
      strokes: sheet.strokes,
      stroke: {
        id: ++sequence.current,
        tool,
        weight: tool === 'Pen' ? 4 : 27,
        points: [point(event)],
      },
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
      tabIndex={0}
      ref={canvas}
      viewBox={'0 0 800 420'}
      preserveAspectRatio="xMidYMax meet"
      role="img"
      aria-label={page ? 'Practice whiteboard' : 'Binary search'}
      data-tool={tool}
      onPointerDown={(event) => {
        event.currentTarget.focus({ preventScroll: true })
        start(event)
      }}
      onPointerMove={extend}
      onPointerUp={finish}
      onPointerCancel={cancel}
      onLostPointerCapture={cancel}
      onDragStart={(event) => event.preventDefault()}
    >
      <Lesson page={page} />
      <Marks strokes={draft ?? sheet.strokes} />
    </svg>
  )
}

export default function SampleBoard({
  selection,
  children,
  canvas,
  reduced,
  sheets,
  setSheets: save,
  reading,
}) {
  const [manual, play] = useState(null),
    [stage, set] = useState(0),
    [tick, bump] = useState(0),
    [review, view] = useState(0),
    [full, expand] = useState(false),
    [dock, mount] = useState(null),
    [tool, pick] = useState('Pen')
  const page = stage === 2 ? review : stage,
    sheet = sheets[page],
    clock = useRef(0),
    panel = useRef(),
    userPause = manual ?? reduced
  const device = useRef()
  const visible = useDemoVisibility(device)
  useBoardFocus(device, full, expand)
  function go(i, stop = false) {
    clock.current = stop || userPause ? 6000 : 0
    set(i)
    view(0)
    bump((v) => v + 1)
    if (stop) play(true)
  }
  useLayoutEffect(() => {
    if (selection?.index === 0) {
      clock.current = 6000
      set(selection.index)
      view(0)
      bump((v) => v + 1)
      play(true)
    }
  }, [selection])
  function finish() {
    expand(false)
    go(2, true)
    view(page)
  }
  function commit(next) {
    save((old) => old.map((s, i) => (i === page ? next : s)))
  }
  function pause() {
    clock.current = 6000
    play(true)
  }
  function choose(name) {
    pause()
    if (name === 'Undo') commit(undoTemporaryStrokes(sheet))
    else if (name === 'Redo') commit(redoTemporaryStrokes(sheet))
    else pick(name)
  }
  useEffect(() => {
    if (reduced) play(null)
  }, [reduced])
  useEffect(() => {
    function key(e) {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === 'z' &&
        panel.current?.contains(e.target) &&
        !reading &&
        stage !== 2 &&
        e.target.tagName !== 'INPUT'
      ) {
        e.preventDefault()
        choose(e.shiftKey ? 'Redo' : 'Undo')
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  })
  useLayoutEffect(() => {
    const root = select(panel.current),
      paths = root.selectAll('[data-line]'),
      writes = root.selectAll('[data-write]'),
      progress = root.select('.selected i')
    function draw(t) {
      progress.style(
        'transform',
        'scaleX(' + (reduced && manual === null ? 1 : clamp(t / 6000)) + ')',
      )
      const time = stage === 2 || (reduced && manual === null) ? 6000 : t
      paths.attr('stroke-dashoffset', function () {
        return 1 - clamp((time - this.dataset.line) / this.dataset.span)
      })
      writes.style('clip-path', function () {
        return (
          'inset(-50% ' + (100 - 110 * clamp((time - this.dataset.write) / 960)) + '% -50% -10%)'
        )
      })
      // Keep the board and phone anchored and readable throughout the loop.
      // Only the actual teaching ink and the current step's progress move.
    }
    root.selectAll('.choices button:not(.selected) i').style('transform', null)
    draw(clock.current)
    if (userPause || reading || !visible) return
    let last = performance.now()
    const loop = timer(() => {
      const now = performance.now()
      if (!document.hidden) clock.current += Math.min(250, now - last)
      last = now
      draw(clock.current)
      if (clock.current >= 6000) {
        loop.stop()
        go((stage + 1) % 3)
      }
    })
    return () => loop.stop()
  }, [stage, tick, userPause, review, full, reading, reduced, manual, visible])
  const graphic = (
    <svg viewBox="0 0 800 420">
      <Lesson page={page} />
      <Marks strokes={sheet.strokes} />
    </svg>
  )
  const notes = (
    <div className="notes">
      <strong>Class Notebook</strong>
      <span>Grade 11 · Computer Science</span>
      <h2>Binary search</h2>
      <div className="sheet">{graphic}</div>
      <div className="pages">
        {['Slides', 'Whiteboard'].map((v, i) => (
          <button
            key={v}
            aria-pressed={page === i}
            onClick={() => {
              pause()
              view(i)
            }}
          >
            {v}
          </button>
        ))}
      </div>
    </div>
  )
  return (
    <div ref={panel} className="demo" role="group" aria-label="Interactive sample lesson; annotations are temporary" data-lesson-stage={stage}>
      <aside>
        <div className="choices">
          {titles.map((v, i) => {
            let Icon = icons[i]
            return (
              <button
                key={v}
                className={stage === i ? 'selected' : ''}
                aria-pressed={stage === i}
                onClick={() => go(i, true)}
              >
                <Icon />
                <span>{v}</span>
                <i />
              </button>
            )
          })}
        </div>
        {children}
      </aside>
      <section ref={device} aria-label="Teaching demo" className={'device ' + (full ? 'full' : '')}>
        <div className="teacher-device">
          <div className="teacher-caption">
            <div className="caption">{stage === 2 ? 'Saved lesson' : 'Teacher’s board'}</div>
            <button
              className="play"
              title={userPause ? 'Play teaching demo' : 'Pause teaching demo'}
              aria-label={userPause ? 'Play teaching demo' : 'Pause teaching demo'}
              onClick={() => {
                if (userPause && (clock.current >= 6000 || (reduced && manual === null))) clock.current = 0
                play(!userPause)
              }}
            >
              {userPause ? <Play /> : <Pause />}
            </button>
          </div>
          <div className="monitor">
            <div className="scene" onPointerDownCapture={pause} onFocusCapture={pause}>
              {stage === 2 ? notes : <BoardCanvas key={page} {...{ canvas, page, sheet, tool, commit }} />}
            </div>
            {stage !== 2 && (
              <>
                <BoardSessionDock
                  materialsPicker={
                    <button
                      className="board-nav-button"
                      aria-label="Materials"
                      aria-pressed={!page}
                      onClick={() => go(0, true)}
                    >
                      <FileText />
                      <span>Materials</span>
                    </button>
                  }
                  mode={page ? 'whiteboard' : 'resource'}
                  onWhiteboard={() => go(1, true)}
                  setDockTarget={mount}
                  presentationFocus={full}
                  enterPresentationFocus={() => {
                    pause()
                    expand(true)
                  }}
                  exitPresentationFocus={() => expand(false)}
                  saveIndicator={
                    <small>
                      <FileText /> Sample
                    </small>
                  }
                  canFinish
                  onFinish={finish}
                  finishLabel="Finish"
                />
                {dock &&
                  createPortal(
                    Object.entries({ Pen, Highlighter, Eraser, Undo: Undo2, Redo: Redo2 }).map(([n, Icon]) => (
                      <button
                        key={n}
                        title={n}
                        aria-label={n}
                        disabled={(n === 'Undo' && !sheet.undo.length) || (n === 'Redo' && !sheet.redo.length)}
                        aria-pressed={tool === n}
                        onClick={() => choose(n)}
                      >
                        <Icon />
                      </button>
                    )),
                    dock,
                  )}
              </>
            )}
          </div>
        </div>
        <div className="phone" aria-hidden="true">
          <div className="caption">Student’s notebook</div>
          <div className="glass">
            <div className="status">
              10:24 <span>▴ ▮</span>
            </div>
            <div className="bar">
              <ChevronLeft />
              Class Notebook <span>•••</span>
            </div>
            <div className="scene">
              <div className="mobileSlide">
                <small>Fri, 18 Dec</small>
                {!page && sheet.strokes.length ? (
                  graphic
                ) : (
                  <>
                    <h3>{page ? 'Whiteboard' : 'Binary search'}</h3>
                    {!page && <div>Find 42 in a sorted array.</div>}
                    <svg viewBox={page ? '0 0 800 420' : '0 182 800 238'} overflow="hidden">
                      <Lesson page={page} />
                      <Marks strokes={sheet.strokes} />
                    </svg>
                  </>
                )}
                <div className="saved">
                  {stage === 2 ? <Check /> : <FileText />} {stage === 2 ? 'Sample notes saved' : 'Lesson preview'}
                </div>
              </div>
            </div>
          </div>
        </div>
        {stage === 2 && !reduced && (
          <div className="lesson-handoff" aria-hidden="true">
            <FileText /> <span>Lesson saved</span>
          </div>
        )}

      </section>
    </div>
  )
}
