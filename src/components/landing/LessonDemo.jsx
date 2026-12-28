import { useState, useRef, useLayoutEffect } from 'react'
import { Link } from 'react-router-dom'
import '@fontsource/caveat/latin-600.css'
import NotebookLessons from '../NotebookLessons'
import { notebookResults } from '../../lib/notebookLessons'
import { temporaryBoardSheet } from '../../lib/sharedBoardInk'
import SampleBoard from './SampleBoard'
import { readerView } from './lessonGeometry'
import { enterReader, useReducedMotion } from './lessonMotion'
import { Marks, MountainLesson, TriangleLesson, problem } from './LessonArt'

// Fixed local dates keep the Friday lesson on Friday in every time zone.
// The sample has no classroom ID and never subscribes to private lesson data.
const lessons = ['Heights and distances', 'The tangent ratio', 'Right triangles'].map((topic, index) => ({
  topic,
  id: index,
  endedAt: `2026-12-${18 - index}T10:00:00`,
  durationSeconds: 2400,
  summaryOnly: true,
  studentMomentCount: 1,
}))
const titleFor = (lesson) => lesson.topic

function LessonReader({ active, sheets, canvas, reduced, close, allLessons }) {
  const dialog = useRef(null)
  const [page, setPage] = useState(active.page)
  const [narrow, setNarrow] = useState(() => window.innerWidth < 700)
  const isBoard = active.lesson === lessons[0]
  const strokes = sheets[page].strokes
  useLayoutEffect(() => {
    const el = dialog.current
    const query = window.matchMedia('(max-width: 699px)')
    const resize = () => setNarrow(query.matches)
    query.addEventListener('change', resize)
    el.showModal()
    return () => {
      query.removeEventListener('change', resize)
      el.close()
    }
  }, [])
  useLayoutEffect(() => {
    if (!reduced) return enterReader(dialog.current, active.fromBoard ? canvas.current : null)
  }, [active, canvas, reduced])

  return (
    <dialog
      ref={dialog}
      aria-labelledby="sample-title"
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
    >
      <div className="reader-head">
        <h2 id="sample-title">{active.lesson.topic}</h2>
        <button type="button" onClick={close}>
          Close
        </button>
      </div>
      <svg
        className="reader-canvas"
        role="img"
        aria-label={isBoard ? (page ? 'Whiteboard notes' : problem) : active.lesson.topic}
        viewBox={isBoard ? readerView(narrow, strokes).join(' ') : '0 0 900 400'}
      >
        {isBoard ? (
          <>
            {!page && <MountainLesson width={narrow ? 390 : 1280} />}
            <Marks strokes={strokes} />
          </>
        ) : (
          <TriangleLesson tangent={active.lesson.id === 1} />
        )}
      </svg>
      <div className="reader-foot">
        <span>Class Notebook</span>
        {isBoard && sheets[1].strokes.length > 0 && (
          <button type="button" onClick={() => setPage(page ? 0 : 1)}>
            {page ? 'Show example' : 'Show whiteboard'}
          </button>
        )}
        <button type="button" onClick={allLessons}>
          All lessons
        </button>
      </div>
    </dialog>
  )
}

export default function LessonDemo({ children, studentHref, studentLabel }) {
  const [sheets, setSheets] = useState(() => [temporaryBoardSheet(1), temporaryBoardSheet(2)])
  const [active, setActive] = useState(null)
  const [query, setQuery] = useState('')
  const [day, setDay] = useState('')
  const canvas = useRef(null)
  const notebook = useRef(null)
  const returnToList = useRef(false)
  const reduced = useReducedMotion()

  useLayoutEffect(() => {
    if (active || !returnToList.current) return
    returnToList.current = false
    notebook.current.querySelector('.notebook-lesson')?.focus({ preventScroll: true })
    notebook.current.scrollIntoView({ block: 'center', behavior: reduced ? 'instant' : 'smooth' })
  }, [active, reduced])

  function showAll() {
    returnToList.current = true
    setDay('')
    setQuery('')
    setActive(null)
  }

  function finish(page) {
    const hasBoardNotes = page && sheets[1].strokes.length
    setActive({ lesson: lessons[0], page: hasBoardNotes ? 1 : 0, fromBoard: true })
  }

  return (
    <>
      <SampleBoard
        sheets={sheets}
        setSheets={setSheets}
        canvas={canvas}
        reduced={reduced}
        onFinish={finish}
        reading={Boolean(active)}
      >
        {children}
      </SampleBoard>
      <section id="notebook" className="bound notebook-section" ref={notebook}>
        <div id="students" className="copy">
          <h2>What did we do on Friday?</h2>
          <p>Open “Heights and distances” to see Friday’s board with your own marks still in place.</p>
          <Link to={studentHref} className="quiet">
            {studentLabel}
          </Link>
        </div>
        <div className="student-notebook ui-page">
          <div className="notebook-heading">
            <h3>Class Notebook</h3>
          </div>
          <NotebookLessons
            headingLevel={4}
            memories={lessons}
            results={notebookResults(lessons, titleFor, query.trim().toLocaleLowerCase(), day)}
            titleFor={titleFor}
            lessonQuery={query}
            setLessonQuery={setQuery}
            selectedDay={day}
            setCalendarDayFilter={setDay}
            placeholder="Search lessons or dates"
            onOpen={(lesson) => setActive({ lesson, page: 0, fromBoard: false })}
          />
        </div>
      </section>
      {active && (
        <LessonReader
          active={active}
          sheets={sheets}
          canvas={canvas}
          reduced={reduced}
          close={() => setActive(null)}
          allLessons={showAll}
        />
      )}
    </>
  )
}
