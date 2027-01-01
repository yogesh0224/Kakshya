import MemoryExpiry from './MemoryExpiry'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, X, Search } from 'lucide-react'
import { memoryMomentCount } from '../lib/studentMemoryIndex'
import { dateLabel, timeLabel, durationLabel } from '../lib/notebookLessons'
import '../styles/StudentNotebook.css'
import {
  classMemoryDayKey as dateKey,
  classMemoryMonthKey,
  classMemoryMonthLabel,
  classMemoryCalendarDays,
  classMemoryCalendarDayLabel,
  stepClassMemoryMonth,
} from '../lib/classNotebookDates'

export default function NotebookLessons({
  memories,
  results,
  lessonQuery,
  setLessonQuery,
  selectedDay,
  setCalendarDayFilter,
  titleFor,
  hrefFor,
  onOpen,
  placeholder = 'Search lesson titles or class dates',
  headingLevel = 2,
  currentLessonId,
}) {
  const Heading = 'h' + headingLevel
  const DayHeading = 'h' + (headingLevel + 1)
  const { grouped, visibleMemories } = results
  const [visibleMonth, setVisibleMonth] = useState('')
  const [calendarOpen, setCalendarOpen] = useState(false)
  const pickerRef = useRef(null)
  const dateButtonRef = useRef(null)

  useEffect(() => {
    if (!calendarOpen) return undefined
    function dismissOutside(event) {
      if (!pickerRef.current?.contains(event.target)) setCalendarOpen(false)
    }
    function dismissEscape(event) {
      if (event.key !== 'Escape') return
      setCalendarOpen(false)
      dateButtonRef.current?.focus()
    }
    document.addEventListener('focusin', dismissOutside)
    document.addEventListener('pointerdown', dismissOutside)
    document.addEventListener('keydown', dismissEscape)
    return () => {
      document.removeEventListener('focusin', dismissOutside)
      document.removeEventListener('pointerdown', dismissOutside)
      document.removeEventListener('keydown', dismissEscape)
    }
  }, [calendarOpen])

  // Only authorized, verified memories populate the calendar. Never infer
  // saved lessons from unverified browser-cache data or class schedule fixtures.
  const dayLessonCounts = new Map()
  memories.forEach((memory) => {
    const day = dateKey(memory.endedAt)
    if (day) dayLessonCounts.set(day, (dayLessonCounts.get(day) || 0) + 1)
  })
  const latestLessonDay = memories.map((memory) => dateKey(memory.endedAt)).find(Boolean) || ''
  const calendarMonth =
    visibleMonth ||
    classMemoryMonthKey(selectedDay) ||
    classMemoryMonthKey(latestLessonDay) ||
    classMemoryMonthKey(dateKey(new Date()))
  const calendarDays = classMemoryCalendarDays(calendarMonth)

  function changeCalendarMonth(nextMonth) {
    if (!classMemoryMonthLabel(nextMonth)) return
    setVisibleMonth(nextMonth)
  }

  function chooseCalendarDay(day) {
    if (!dayLessonCounts.get(day)) return
    setVisibleMonth(classMemoryMonthKey(day))
    setCalendarDayFilter(day)
    setCalendarOpen(false)
    dateButtonRef.current?.focus()
  }
  return (
    <section aria-labelledby="student-notebook-lessons" className="notebook-panel">
      <div className="notebook-tools">
        <div className="notebook-count">
          <Heading id="student-notebook-lessons">Saved lessons</Heading>
          <span aria-live="polite" aria-atomic="true">
            {visibleMemories.length}
            <span className="sr-only"> lessons shown</span>
          </span>
        </div>
        <label className="notebook-search">
          <span className="sr-only">Search saved lesson titles or dates</span>
          <Search size={17} aria-hidden="true" />
          <input
            id="student-lesson-search"
            type="search"
            value={lessonQuery}
            onChange={(event) => setLessonQuery(event.target.value)}
            placeholder={placeholder}
          />
        </label>
        <div className="notebook-dates">
          <div ref={pickerRef} className="relative shrink-0">
            <button
              ref={dateButtonRef}
              type="button"
              aria-label="Find class notes by date"
              aria-haspopup="dialog"
              aria-controls="student-notebook-date-picker"
              aria-expanded={calendarOpen}
              onClick={() => {
                if (!calendarOpen) setVisibleMonth(classMemoryMonthKey(selectedDay || latestLessonDay))
                setCalendarOpen((open) => !open)
              }}
              className={
                'focus-ring inline-flex h-10 items-center gap-2 rounded-[8px] border px-3 text-[12px] font-semibold ' +
                (selectedDay
                  ? 'border-brand bg-brand-soft text-brand'
                  : 'border-line bg-white text-[#42516A] hover:bg-subtle')
              }
            >
              <CalendarDays size={16} aria-hidden="true" />
              {selectedDay
                ? new Date(selectedDay + 'T12:00:00').toLocaleDateString(undefined, {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  })
                : 'Choose date'}
              <ChevronDown size={14} aria-hidden="true" />
            </button>

            {calendarOpen ? (
              <div
                id="student-notebook-date-picker"
                role="dialog"
                aria-label="Choose class note date"
                className="notebook-calendar"
              >
                <div className="notebook-month">
                  <button
                    type="button"
                    onClick={() => changeCalendarMonth(stepClassMemoryMonth(calendarMonth, -1))}
                    aria-label="Previous month"
                  >
                    <ChevronLeft size={17} aria-hidden="true" />
                  </button>
                  <input
                    type="month"
                    value={calendarMonth}
                    onChange={(event) => changeCalendarMonth(event.target.value)}
                    aria-label="Jump to class-note month"
                  />
                  <button
                    type="button"
                    onClick={() => changeCalendarMonth(stepClassMemoryMonth(calendarMonth, 1))}
                    aria-label="Next month"
                  >
                    <ChevronRight size={17} aria-hidden="true" />
                  </button>
                </div>
                <div
                  role="group"
                  aria-label={'Saved class lessons for ' + classMemoryMonthLabel(calendarMonth)}
                  className="mt-2 grid grid-cols-7 gap-1"
                >
                  {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((label, index) => (
                    <span key={index} className="py-1 text-center text-[11px] font-medium text-muted">
                      {label}
                    </span>
                  ))}
                  {calendarDays.map((day, index) => {
                    if (!day) return <span key={'blank-' + index} aria-hidden="true" />
                    const count = dayLessonCounts.get(day) || 0
                    const active = selectedDay === day
                    return (
                      <button
                        key={day}
                        type="button"
                        onClick={() => chooseCalendarDay(day)}
                        disabled={!count}
                        aria-pressed={active}
                        aria-label={
                          classMemoryCalendarDayLabel(day) +
                          ', ' +
                          (count ? count + (count === 1 ? ' saved lesson' : ' saved lessons') : 'no saved lessons')
                        }
                        className={
                          'focus-ring flex h-9 flex-col items-center justify-center gap-0.5 rounded-[6px] text-[12px] font-medium ' +
                          (active
                            ? 'bg-brand text-white'
                            : count
                              ? 'bg-brand-soft text-brand hover:bg-brand-soft/70'
                              : 'cursor-default text-[#98A2B3]')
                        }
                      >
                        <span>{Number(day.slice(-2))}</span>
                        {count ? (
                          <span
                            className={'h-1 w-1 rounded-full ' + (active ? 'bg-white' : 'bg-brand')}
                            aria-hidden="true"
                          />
                        ) : null}
                      </button>
                    )
                  })}
                </div>
              </div>
            ) : null}
          </div>

          {selectedDay ? (
            <button
              type="button"
              aria-label="Clear date"
              title="Clear date"
              onClick={() => {
                setCalendarDayFilter('')
                dateButtonRef.current?.focus()
              }}
            >
              <X size={16} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>

      {visibleMemories.length ? (
        <div role="region" aria-label="Saved lesson results">
          {grouped.map((group) => (
            <div key={group.key} className="notebook-day">
              <DayHeading>{group.key ? dateLabel(group.date) : 'Earlier lessons'}</DayHeading>
              {group.memories.map((memory) => {
                const count = memoryMomentCount(memory)
                const contents = (
                  <>
                    <span className="notebook-title">{titleFor(memory)}<MemoryExpiry expiresAt={memory.expiresAt} /></span>
                    {group.key && <time dateTime={memory.endedAt}>{timeLabel(memory.endedAt)}</time>}
                    <span className="notebook-duration">
                      {!count
                        ? 'Record only'
                        : memory.durationSeconds > 0
                          ? durationLabel(memory.durationSeconds)
                          : null}
                    </span>
                    <ChevronRight size={17} aria-hidden="true" />
                  </>
                )
                return onOpen ? (
                  <button
                    type="button"
                    key={memory.id}
                    className="notebook-lesson"
                    aria-current={currentLessonId != null && currentLessonId === memory.id ? 'true' : undefined}
                    onClick={() => onOpen(memory)}
                  >
                    {contents}
                  </button>
                ) : (
                  <Link key={memory.id} to={hrefFor(memory)} className="notebook-lesson">
                    {contents}
                  </Link>
                )
              })}
            </div>
          ))}
        </div>
      ) : (
        <div role="status" className="notebook-empty">
          <p>No lessons found for this selection.</p>
          <button
            type="button"
            onClick={() => {
              setLessonQuery('')
              setCalendarDayFilter('')
              document.getElementById('student-lesson-search')?.focus()
            }}
          >
            Clear search and date
          </button>
        </div>
      )}
    </section>
  )
}
