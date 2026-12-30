import { useState, useRef, useEffect, useLayoutEffect } from 'react'
import { Link } from 'react-router-dom'
import '@fontsource/caveat/latin-600.css'
import { temporaryBoardSheet } from '../../lib/sharedBoardInk'
import SampleBoard from './SampleBoard'
import NotebookSheet from './NotebookSheet'
import '../../styles/NotebookPreview.css'
import {
  Play,
  Pause,
  ArrowRight,
  Maximize2,
  Minimize2,
  NotebookTabs,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Presentation,
  PenLine,
} from 'lucide-react'
import { select } from 'd3-selection'
import { timer } from 'd3-timer'
import { easeCubicOut } from 'd3-ease'
import NotebookLessons from '../NotebookLessons'
import { notebookResults, dateLabel } from '../../lib/notebookLessons'

import { useReducedMotion, useDemoVisibility } from './lessonMotion'
const lessons = ['Binary search', 'Linear search', 'Array indexing'].map((topic, id) => ({
  id,
  topic,
  endedAt: '2026-12-' + (18 - id) + 'T10:00:00',
  durationSeconds: (40 - id * 5) * 60,
  summaryOnly: true,
  studentMomentCount: 2,
}))
const title = (l) => l.topic,
  days = ['Friday', 'Thursday', 'Wednesday'],
  clamp = (x) => Math.max(0, Math.min(1, x)),
  duration = 6400

export default function LessonDemo({ selection, studentHref, studentLabel, children }) {
  const [sheets, setSheets] = useState(() => [temporaryBoardSheet(1), temporaryBoardSheet(2)])
  const canvas = useRef(null)
  const reduced = useReducedMotion()
  const [reading, setReading] = useState(false)
  return (
    <>
      <div className="teaching-hero">
        <div className="hero-content" id="lesson" tabIndex={-1}>
          <h1>
            Teach once, <span>revisit anytime.</span>
          </h1>
          <SampleBoard {...{ sheets, setSheets, canvas, reduced, selection, reading }}>
            {children}
          </SampleBoard>
        </div>
      </div>
      <NotebookPreview {...{ sheets, reduced, studentHref, studentLabel, setReading }} />
    </>
  )
}

function NotebookPreview({ sheets, reduced, studentHref, studentLabel, setReading }) {
  const [manual, setManual] = useState(null)
  const running = manual ?? !reduced

  const [step, setStep] = useState(0),
    [search, setSearch] = useState(''),
    [day, setDay] = useState(''),
    [open, setOpen] = useState(false),
    [full, setFull] = useState(false)
  const [revision, restart] = useState(0)
  const root = useRef(),
    canvas = useRef(),
    elapsed = useRef(0),
    dialog = useRef(),
    trigger = useRef(),
    id = Math.floor(step / 2),
    page = step % 2
  const reader = useRef()
  const visible = useDemoVisibility(reader)
  const results = notebookResults(lessons, title, search.trim().toLowerCase(), day)
  const stop = () => setManual(false)
  function choosePage(i) {
    stop()
    elapsed.current = duration
    restart((n) => n + 1)
    setStep(i)
  }
  function openLesson(i) {
    choosePage(i * 2)
    setOpen(false)
    if (open) trigger.current.focus()
  }
  function toggle() {
    if (running) {
      stop()
      return
    }
    setSearch('')
    setDay('')
    setOpen(false)
    if (elapsed.current >= duration) elapsed.current = 0
    setManual(true)
  }
  useEffect(() => {
    if (reduced) setManual(null)
  }, [reduced])
  useEffect(() => {
    if (!open) return
    function escape(event) {
      if (event.key === 'Escape' && !event.defaultPrevented && !full) {
        setOpen(false)
        trigger.current.focus()
      }
    }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [open, full])
  useEffect(() => setReading(full), [full, setReading])
  useLayoutEffect(() => {
    if (full) dialog.current.showModal()
    else dialog.current.close()
  }, [full])
  useLayoutEffect(() => {
    const group = select(canvas.current),
      paths = group.selectAll('[data-line]'),
      words = group.selectAll('[data-write]'),
      progress = select(root.current).select('.progress')
    const paint = () => {
      const t = !running && elapsed.current === 0 ? duration : elapsed.current
      progress.style('transform', 'scaleX(' + clamp(t / duration) + ')')
      paths.attr('stroke-dashoffset', function () {
        return 1 - clamp((t - this.dataset.line) / this.dataset.span)
      })
      words.style('clip-path', function () {
        return 'inset(-50% ' + (100 - 110 * clamp((t - this.dataset.write) / 950)) + '% -50% -10%)'
      })
      const alpha =
        running && !reduced ? easeCubicOut(clamp(t / 390)) * clamp((duration - t) / 260) : 1
      group.style('opacity', alpha).style('transform', 'translateY(' + (1 - alpha) * 7 + 'px)')
    }
    paint()
    if (!running || !visible) return
    let prev = performance.now()
    const loop = timer(() => {
      const now = performance.now()
      if (!document.hidden) elapsed.current += Math.min(180, now - prev)
      prev = now
      paint()
      if (elapsed.current >= duration) {
        loop.stop()
        elapsed.current = 0
        setStep((step + 1) % (lessons.length * 2))
      }
    })
    return () => loop.stop()
  }, [running, visible, step, full, reduced, search, day, open, revision])
  useLayoutEffect(() => {
    const sync = () =>
      root.current.querySelectorAll('.tabs').forEach((t) => {
        const active = t.querySelector('[aria-pressed=true]')
        t.style.setProperty('--line-width', active.offsetWidth + 'px')
        t.style.setProperty('--line-left', active.offsetLeft + 'px')
      })
    sync()
    const observer = new ResizeObserver(sync)
    root.current.querySelectorAll('.tabs button').forEach((b) => observer.observe(b))
    return () => observer.disconnect()
  }, [page, full])
  const tabs = (
    <div className="tabs">
      {['Slides', 'Whiteboard'].map((name, i) => {
        const Icon = i ? PenLine : Presentation
        return (
          <button key={i} aria-pressed={page === i} onClick={() => choosePage(id * 2 + i)}>
            <Icon size={17} />
            {name}
          </button>
        )
      })}
    </div>
  )
  const art = (
    <div className="paper" ref={canvas}>
      <NotebookSheet lesson={lessons[id]} page={page} strokes={sheets[page].strokes} />
    </div>
  )
  return (
    <section
      className="notebook-preview"
      id="notebook"
      tabIndex={-1}
      aria-labelledby="notebook-title"
      ref={root}
    >
      <h2 id="notebook-title">
        What did we do on <span key={id}>{days[id]}?</span>
      </h2>
      <div className="top">
        <div>
          <NotebookTabs />
          <h3>Class Notebook</h3>
          <span>Grade 11 · Computer Science</span>
        </div>
        <button
          className="play"
          aria-label={running ? 'Pause notebook demo' : 'Play notebook demo'}
          title={running ? 'Pause notebook demo' : 'Play notebook demo'}
          onClick={toggle}
        >
          {running ? <Pause /> : <Play />}
        </button>
      </div>
      <div className="workspace">
        <button
          ref={trigger}
          className="mobile"
          aria-expanded={open}
          onClick={() => {
            stop()
            setOpen(!open)
          }}
        >
          Saved lessons <ChevronDown size={18} />
        </button>
        <div
          className={'student-notebook ui-page ' + (open ? 'show' : '')}
          onPointerDownCapture={stop}
          onFocusCapture={stop}
        >
          <NotebookLessons
            currentLessonId={id}
            headingLevel={4}
            memories={lessons}
            titleFor={title}
            results={results}
            lessonQuery={search}
            setLessonQuery={setSearch}
            selectedDay={day}
            setCalendarDayFilter={(d) => {
              setDay(d)
              if (d) {
                const l = notebookResults(lessons, title, search.trim().toLowerCase(), d)
                  .visibleMemories[0]
                if (l) choosePage(l.id * 2)
              }
            }}
            onOpen={(l) => openLesson(l.id)}
            placeholder="Search lessons"
          />
        </div>
        <section ref={reader} className="reader">
          <div className="head">
            <div>
              <strong>{lessons[id].topic}</strong>
              <small>{dateLabel(lessons[id].endedAt)}</small>
            </div>
            <button
              aria-label="Expand lesson"
              onClick={() => {
                choosePage(step)
                setFull(true)
              }}
            >
              <Maximize2 />
            </button>
          </div>
          <div className="desk">{!full && art}</div>
          <div className="foot">
            {tabs}
            <div className="pager">
              <button
                aria-label="Previous page"
                disabled={!page}
                onClick={() => choosePage(step - 1)}
              >
                <ChevronLeft />
              </button>
              {page + 1} / 2
              <button aria-label="Next page" disabled={!!page} onClick={() => choosePage(step + 1)}>
                <ChevronRight />
              </button>
            </div>
          </div>
          <div className="progress" />
        </section>
      </div>
      <Link id="students" to={studentHref}>
        {studentLabel} <ArrowRight size={20} />
      </Link>
      <dialog aria-label={lessons[id].topic} ref={dialog} onClose={() => setFull(false)}>
        {full && (
          <>
            <div className="head">
              <strong>{lessons[id].topic}</strong>
              <button aria-label="Close lesson" onClick={() => setFull(false)}>
                <Minimize2 />
              </button>
            </div>
            {art}
            {tabs}
          </>
        )}
      </dialog>
    </section>
  )
}
