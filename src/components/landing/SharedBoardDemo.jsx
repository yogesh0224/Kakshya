import { useReducedMotion, useDemoVisibility, useBoardFocus } from './lessonMotion'
import { useRef, useState, useEffect, useLayoutEffect } from 'react'
import '../../pages/EntryForms.css'
import '../../styles/SharedBoardDemo.css'
import { createPortal } from 'react-dom'
import { select } from 'd3-selection'
import { timer } from 'd3-timer'
import { easeCubicOut as ease } from 'd3-ease'
import {
  Pen,
  Highlighter,
  Eraser,
  Undo2,
  Redo2,
  FileText,
  Pause,
  Play,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
} from 'lucide-react'
import { BoardCanvas as Canvas } from './SampleBoard'
import { Users, LockKeyhole } from 'lucide-react'
import BrandMark from '../BrandMark'
import BoardSessionDock from '../BoardSessionDock'
import {
  temporaryBoardSheet,
  undoTemporaryStrokes,
  redoTemporaryStrokes,
} from '../../lib/sharedBoardInk'
const scenes = [
  'Daily PIN',
  'Choose a class',
  'Teaching board',
  'Select teacher',
  'Teacher PIN',
  'Teaching board',
]
const times = [4250, 3650, 6400, 4600, 3400, 6750]
const courses = [
  { name: 'Computer Science', institution: 'Grade 11', id: 0 },
  { name: 'Programming', institution: 'Grade 12', id: 1 },
]
const teachers = ['Anita Rai', 'Suman Shah']
export function SamplePin({ name, onContinue, back }) {
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        onContinue()
      }}
    >
      <label className="block text-[15px] font-semibold" htmlFor="sample-board-pin">
        {name || 'Daily PIN · Sample'}
      </label>
      <div className="grid gap-3">
        <input
          id="sample-board-pin"
          readOnly
          tabIndex={-1}
          autoComplete="off"
          className="w-full rounded-lg border border-line px-3 py-3 text-center"
        />
        <button className="entry-primary flex items-center justify-center gap-2 rounded-lg bg-brand p-3 font-semibold text-white disabled:opacity-50">
          {name ? (
            <>
              <LockKeyhole size={18} />
              Start teaching
            </>
          ) : (
            'Continue'
          )}
        </button>
      </div>
      {name ? (
        <button
          type="button"
          onClick={back}
          className="mt-3 w-full rounded-xl border border-line p-3"
        >
          Cancel PIN entry
        </button>
      ) : (
        <p className="mt-3 text-xs leading-5 text-muted">
          On a real board, starting class signs out personal accounts.
        </p>
      )}
    </form>
  )
}
function Personal({ stage, go, pick }) {
  return (
    <div className="entry-page">
      <div className="entry-wrap">
        <section className="entry-card border border-line bg-surface">
          <h3 className="font-bold">{stage ? 'Choose a class' : 'Personal board'}</h3>
          {stage ? (
            <>
              <div className="grid gap-2">
                {courses.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => {
                      pick(item.id)
                      go(2)
                    }}
                    className="flex items-center justify-between gap-4 rounded-lg border border-line text-left hover:border-brand hover:bg-brand-soft"
                  >
                    <span>
                      <strong className="block">{item.name}</strong>
                      <span className="text-sm text-muted">{item.institution}</span>
                    </span>
                    <span className="text-sm font-semibold text-brand">Open →</span>
                  </button>
                ))}
              </div>
              <button className="mt-5 text-sm font-semibold text-brand" onClick={() => go(0)}>
                Back to PIN
              </button>
            </>
          ) : (
            <SamplePin onContinue={() => go(1)} />
          )}
        </section>
      </div>
    </div>
  )
}
function Room({ stage, go, who, teacher }) {
  return (
    <section className="mx-auto rounded-2xl border border-line bg-surface">
      <div>
        <p className="text-[12px] text-muted">Room 204 · 10:00 – 10:45</p>
        <h3 className="mt-1 font-bold">Grade 11</h3>
      </div>
      <div className="mt-5 flex items-center gap-3 border-t border-line pt-5">
        <Users size={21} className="text-brand" />
        <h3 className="font-bold">{stage === 4 ? 'Daily PIN · Sample' : 'Select teacher'}</h3>
      </div>
      {stage === 4 ? (
        <SamplePin name={teachers[who]} onContinue={() => go(5)} back={() => go(3)} />
      ) : (
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {teachers.map((name, i) => (
            <button
              key={name}
              onClick={() => {
                teacher(i)
                go(4)
              }}
              className="min-h-[72px] rounded-xl border border-line bg-white p-4 text-left hover:border-brand"
            >
              <strong className="block text-[17px]">{name}</strong>
              <span className="mt-1 block text-[13px] text-muted">Computer Science</span>
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
const clamp = (t) => Math.max(0, Math.min(1, t))

export function Desk({ room, finish, stop, full, expand }) {
  const [page, flip] = useState(room ? 1 : 0),
    [tool, pick] = useState('Pen'),
    [dock, mount] = useState(),
    canvas = useRef()
  const [sheets, save] = useState(() => [temporaryBoardSheet(1), temporaryBoardSheet(2)])
  const sheet = sheets[page]
  function commit(v) {
    save((old) => old.map((s, i) => (i === page ? v : s)))
  }
  function choose(name) {
    stop()
    if (name === 'Undo') commit(undoTemporaryStrokes(sheet))
    else if (name === 'Redo') commit(redoTemporaryStrokes(sheet))
    else pick(name)
  }
  return (
    <div
      className="desk"
      onPointerDownCapture={stop}
      onKeyDownCapture={(event) => {
        stop()
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
          event.preventDefault()
          choose(event.shiftKey ? 'Redo' : 'Undo')
        }
      }}
    >
      <Canvas key={page} {...{ page, sheet, commit, canvas, tool }} />
      <BoardSessionDock
        materialsPicker={
          <button aria-label="Materials" aria-pressed={!page} onClick={() => flip(0)}>
            <FileText />
            <span>Materials</span>
          </button>
        }
        mode={page ? 'whiteboard' : 'resource'}
        onWhiteboard={() => flip(1)}
        setDockTarget={mount}
        presentationFocus={full}
        enterPresentationFocus={() => expand(true)}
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
            ([name, Icon]) => (
              <button
                key={name}
                aria-label={name}
                title={name}
                disabled={
                  (name === 'Undo' && !sheet.undo.length) || (name === 'Redo' && !sheet.redo.length)
                }
                aria-pressed={tool === name}
                onClick={() => choose(name)}
              >
                <Icon />
              </button>
            ),
          ),
          dock,
        )}
    </div>
  )
}
export default function SharedBoardDemo({ children, selection }) {
  const reduced = useReducedMotion()
  const preview = useRef()
  const visible = useDemoVisibility(preview)
  const [stage, setStage] = useState(0),
    [manual, run] = useState(null),
    play = manual ?? !reduced,
    [who, teacher] = useState(0),
    [course, pick] = useState(0),
    [full, expand] = useState(false),
    [rev, reset] = useState(0)
  const root = useRef(),
    time = useRef(0),
    room = stage >= 3,
    live = stage % 3 === 2

  function go(index, manual = true) {
    if (manual) run(false)
    expand(false)
    time.current = 0
    setStage((index + 6) % 6)
    reset((i) => i + 1)
  }
  const stop = () => run(false)
  useBoardFocus(preview, full, expand)
  useEffect(() => {
    if (reduced) run(null)
  }, [reduced])
  useLayoutEffect(() => {
    if (selection?.index === 3) go(3, false)
  }, [selection])
  useLayoutEffect(() => {
    const area = select(root.current),
      scene = area.select('.scene'),
      paths = scene.selectAll('[data-line]'),
      writes = scene.selectAll('[data-write]'),
      field = scene.select('input'),
      bar = area.select('.progress'),
      target = scene.select('button')
    const length = times[stage],
      digits = room ? 4 : 12
    function paint() {
      const t = time.current,
        ink = !play && t === 0 ? 6000 : t
      const alpha = play && !reduced ? ease(clamp(t / 320)) * clamp((length - t) / 240) : 1
      scene.style('opacity', alpha).style('transform', 'translateY(' + (1 - alpha) * 6 + 'px)')
      bar.style('transform', 'scaleX(' + ((stage % 3) + t / length) / 3 + ')')
      if (!field.empty())
        field.property(
          'value',
          '•'.repeat(
            play
              ? Math.min(digits, Math.floor(clamp((t - 500) / (room ? 1260 : 1950)) * digits))
              : digits,
          ),
        )
      paths.attr('stroke-dashoffset', function () {
        return 1 - clamp((ink - this.dataset.line) / this.dataset.span)
      })
      writes.style('clip-path', function () {
        return (
          'inset(-40% ' + (100 - 110 * clamp((ink - this.dataset.write) / 950)) + '% -40% -10%)'
        )
      })
      if (!live) {
        const active = play && t > length - 1130
        target
          .classed('next', active)
          .style('transform', active && t > length - 630 && t < length - 380 ? 'scale(.976)' : null)
        if (!field.empty()) target.property('disabled', field.property('value').length !== digits)
      }
    }
    paint()
    if (!play || !visible) return
    let prev = performance.now()
    const anim = timer(() => {
      const now = performance.now()
      if (!document.hidden) time.current += Math.min(220, now - prev)
      prev = now
      paint()
      if (time.current >= length) {
        anim.stop()
        if (stage === 3) teacher(0)
        if (stage === 1) pick(0)
        go(stage + 1, false)
      }
    })
    return () => anim.stop()
  }, [stage, play, rev, visible, reduced])
  function finish() {
    go(room ? 3 : 0)
  }

  return (
    <div className="shared-demo" ref={root}>
      <h2>
        Teaching on a <span>shared screen?</span>
      </h2>
      <div className="layout">
        <div className="routes">
          {['Personal board', 'Institution board'].map((title, i) => (
            <button
              className="path"
              key={title}
              aria-pressed={Number(room) === i}
              aria-label={title}
              onClick={() => go(i * 3, false)}
            >
              <strong>{title}</strong>
              <span>
                {i
                  ? 'Each teacher uses their own PIN on the classroom board.'
                  : 'Open your class with your daily PIN.'}
              </span>
            </button>
          ))}
        </div>
        <div className="actions">{children}</div>
        <section
          ref={preview}
          aria-label="Shared board demo"
          className={'preview ' + (full ? 'full' : '')}
        >
          <div className="display">
            <div className="statusline">
              <BrandMark compact />
              <strong>
                {room
                  ? 'Everest Academy · Room 204'
                  : live
                    ? courses[course].name
                    : 'Personal board'}
              </strong>
              <small>Demo</small>
            </div>
            <div onFocusCapture={stop} key={stage} className={'scene s' + stage}>
              {live ? (
                <Desk {...{ room, finish, stop, full, expand }} />
              ) : room ? (
                <Room {...{ stage, go, who, teacher }} />
              ) : (
                <Personal {...{ stage, go, pick }} />
              )}
            </div>
          </div>
          <div className="strip">
            <div className="progress" />
          </div>
          <div className="transport">
            <button
              aria-label={play ? 'Pause shared board demo' : 'Play shared board demo'}
              onClick={() => run(!play)}
            >
              {play ? <Pause /> : <Play />}
            </button>
            <span>{scenes[stage]}</span>
            <button aria-label="Previous step" onClick={() => go(stage - 1)}>
              <ChevronLeft />
            </button>
            <small>{(stage % 3) + 1} / 3</small>
            <button aria-label="Next step" onClick={() => go(stage + 1)}>
              <ChevronRight />
            </button>
          </div>
        </section>
      </div>
    </div>
  )
}
