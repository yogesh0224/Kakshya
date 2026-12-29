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
  CheckCircle2,
  Presentation,
  FileText,
  Check,
} from 'lucide-react'
import { select } from 'd3-selection'
import { timer } from 'd3-timer'
import { easeCubicOut as ease } from 'd3-ease'
import { Lesson } from './BinarySearch'
import { touchesStroke } from './lessonGeometry'
import BoardSessionDock from '../BoardSessionDock'
import { Marks } from './LessonArt'

import {
  commitTemporaryStrokes,
  undoTemporaryStrokes,
  redoTemporaryStrokes,
} from '../../lib/sharedBoardInk'
const titles = ['Slides', 'Whiteboard', 'Class Notebook'],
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
      clock.current = reduced ? 6000 : 0
      set(selection.index)
      view(0)
      bump((v) => v + 1)
      play(null)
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
      progress = root.select('.selected i'),
      screens = root.selectAll('.scene'),
      phone = root.select('.mobileSlide')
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
      const a = userPause ? 1 : ease(clamp(t / 380)) * clamp((6000 - t) / 265)
      screens.style('opacity', a).style('transform', 'translateY(' + (1 - a) * 8 + 'px)')
      phone.style('opacity', stage === 2 || userPause ? 1 : clamp((time - 90) / 425))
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
    <div ref={panel} className="demo">
      <aside>
        <div className="choices">
          {titles.map((v, i) => {
            let Icon = icons[i]
            return (
              <button
                key={v}
                className={stage === i ? 'selected' : ''}
                aria-pressed={stage === i}
                onClick={() => go(i)}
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
        <div className="caption">
          {stage === 2 ? 'Saved lesson' : 'Teacher’s board'}
          <svg viewBox="0 0 40 35">
            <path d="M1 2Q34 5 35 32M28 25L35 32L39 22" />
          </svg>
        </div>
        <div className="monitor">
          <div className="scene" onPointerDownCapture={pause} onFocusCapture={pause}>
            {stage === 2 ? (
              notes
            ) : (
              <BoardCanvas key={page} {...{ canvas, page, sheet, tool, commit }} />
            )}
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
                    <CheckCircle2 /> Saved
                  </small>
                }
                canFinish
                onFinish={finish}
                finishLabel="Finish"
              />
              {dock &&
                createPortal(
                  Object.entries({ Pen, Highlighter, Eraser, Undo: Undo2, Redo: Redo2 }).map(
                    ([n, Icon]) => (
                      <button
                        key={n}
                        title={n}
                        aria-label={n}
                        disabled={
                          (n === 'Undo' && !sheet.undo.length) ||
                          (n === 'Redo' && !sheet.redo.length)
                        }
                        aria-pressed={tool === n}
                        onClick={() => choose(n)}
                      >
                        <Icon />
                      </button>
                    ),
                  ),
                  dock,
                )}
            </>
          )}
        </div>
        <div className="phone" aria-hidden="true">
          <div className="caption">
            Student’s notebook
            <svg viewBox="0 0 40 35">
              <path d="M39 2Q6 5 5 32M1 23L5 32L12 25" />
            </svg>
          </div>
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
                  <Check /> {page ? 'Whiteboard' : 'Slides'} · Saved
                </div>
              </div>
            </div>
          </div>
        </div>
        <button
          className="play"
          title={userPause ? 'Play teaching demo' : 'Pause teaching demo'}
          aria-label={userPause ? 'Play teaching demo' : 'Pause teaching demo'}
          onClick={() => {
            if (userPause && (clock.current >= 6000 || (reduced && manual === null)))
              clock.current = 0
            play(!userPause)
          }}
        >
          {userPause ? <Play /> : <Pause />}
        </button>
      </section>
    </div>
  )
}
