import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarDays,
  Clock3,
  NotebookTabs,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import { getStudentClass } from '../data/studentExperience'
import {
  getClassMemories,
  getMemoryDisplayTitle,
  getMemoryTraceItems,
  subscribeToClassMemories,
} from '../lib/localSessions'
import { hydrateClassMemories } from '../lib/teachingApi'
import { memoryFlowPreview } from '../lib/classMemoryPresentation'
import { getTeachingMode } from '../lib/teachingSessionMode'

function dateKey(value) {
  const date = new Date(value || 0)
  if (Number.isNaN(date.getTime())) return 'unknown'
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')
}

function dateLabel(value) {
  const date = new Date(value || 0)
  if (Number.isNaN(date.getTime())) return 'Earlier class'
  return date.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

function shortDate(value) {
  const date = new Date(value || 0)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function timeLabel(value) {
  const date = new Date(value || 0)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  })
}

function durationLabel(seconds) {
  const minutes = Math.max(1, Math.round(Number(seconds || 0) / 60))
  return minutes + ' min'
}

function FlowPreview({ trace, compact = false }) {
  const preview = memoryFlowPreview(trace, compact ? 3 : 4)

  if (!preview.items.length) {
    return <span className="ui-meta text-muted">No replayable moments</span>
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {preview.items.map((item, index) => (
        <span
          key={item.id + ':' + index}
          className={
            'inline-flex items-center gap-1.5 rounded-full border px-2 py-1 ui-meta font-medium ' +
            (item.kind === 'whiteboard'
              ? 'border-secondary/20 bg-secondary-soft text-secondary'
              : 'border-brand/15 bg-brand-soft text-brand')
          }
        >
          <span
            className={
              'h-1.5 w-1.5 rounded-full ' +
              (item.kind === 'whiteboard' ? 'bg-secondary' : 'bg-brand')
            }
            aria-hidden="true"
          />
          {item.label}
        </span>
      ))}
      {preview.remaining ? (
        <span className="ui-meta font-medium text-muted">+{preview.remaining} more</span>
      ) : null}
    </div>
  )
}

function ClassNotebookPage() {
  const { classId } = useParams()
  const classItem = getStudentClass(classId)
  const [, setMemoryRevision] = useState(0)

  useEffect(() => {
    if (!classItem?.serverBacked) return undefined
    let active = true
    const unsubscribe = subscribeToClassMemories(() => {
      if (active) setMemoryRevision((value) => value + 1)
    })
    hydrateClassMemories(classId)
    return () => {
      active = false
      unsubscribe()
    }
  }, [classId, classItem?.serverBacked])

  const allMemories = getClassMemories(classId)
  const memories = allMemories.filter((memory) => getMemoryTraceItems(memory).length > 0)
  const incompleteMemoryCount = allMemories.length - memories.length

  const grouped = memories.reduce((groups, memory) => {
    const key = dateKey(memory.endedAt)
    const current = groups.find((group) => group.key === key)
    if (current) current.memories.push(memory)
    else groups.push({ key, date: memory.endedAt, memories: [memory] })
    return groups
  }, [])

  if (!classItem) return null

  const latest = memories[0] || null
  const totalMoments = memories.reduce(
    (sum, memory) => sum + getMemoryTraceItems(memory).length,
    0,
  )

  return (
    <WorkspaceShell mode="study" label="Class notebook">
      <main className="app-page-enter ui-container-standard ui-page">
        <Link
          to={'/student/classes/' + classItem.id}
          className="focus-ring inline-flex items-center gap-1.5 rounded-[7px] ui-label text-muted hover:text-brand"
        >
          <ArrowLeft size={16} strokeWidth={1.8} aria-hidden="true" />
          <span>{classItem.title}</span>
        </Link>

        <header className="mt-4 max-w-[860px]">
          <p className="ui-label font-semibold text-brand">Learning history</p>
          <h1 className="mt-1 ui-page-title text-ink">Class Notebook</h1>
          <p className="mt-1.5 max-w-[760px] ui-body text-muted">
            Revisit each class in the order it was taught—materials, teacher marks, and board work together.
          </p>

          {memories.length ? (
            <p className="mt-2.5 ui-meta font-medium text-[#526077]">
              {grouped.length} class {grouped.length === 1 ? 'day' : 'days'}
              <span className="mx-2 text-[#C2C8D0]" aria-hidden="true">·</span>
              {memories.length} {memories.length === 1 ? 'memory' : 'memories'}
              <span className="mx-2 text-[#C2C8D0]" aria-hidden="true">·</span>
              {totalMoments} teaching {totalMoments === 1 ? 'moment' : 'moments'}
            </p>
          ) : null}
        </header>

        {latest ? (
          <section className="mt-5 overflow-hidden rounded-[16px] border border-brand/20 bg-white shadow-[0_12px_34px_rgba(16,24,40,0.07)]">
            <div className="grid gap-4 px-5 py-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-6">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 ui-meta">
                  <span className="rounded-full bg-brand-soft px-2.5 py-1 font-semibold text-brand">
                    Continue latest class
                  </span>
                  <span className="text-muted">{shortDate(latest.endedAt)}</span>
                </div>

                <h2 className="mt-2 text-[20px] font-semibold tracking-[-0.025em] text-ink">
                  {getMemoryDisplayTitle(latest, classItem.subject)}
                </h2>

                <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 ui-meta text-[#526077]">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock3 size={13} strokeWidth={1.8} />
                    {durationLabel(latest.durationSeconds)}
                  </span>
                  <span>
                    {getMemoryTraceItems(latest).length} teaching{' '}
                    {getMemoryTraceItems(latest).length === 1 ? 'moment' : 'moments'}
                  </span>
                  {latest.teachingMode ? (
                    <span>{getTeachingMode(latest.teachingMode).shortLabel}</span>
                  ) : null}
                </p>

                <div className="mt-3">
                  <FlowPreview trace={getMemoryTraceItems(latest)} />
                </div>
              </div>

              <Link
                to={'/student/classes/' + classItem.id + '/memory/' + latest.id}
                className="ui-control ui-control-md ui-button focus-ring w-fit shrink-0 border-brand bg-brand text-white hover:bg-brand-strong"
              >
                Open latest memory
                <ArrowRight size={15.5} strokeWidth={1.8} />
              </Link>
            </div>
          </section>
        ) : null}

        {grouped.length ? (
          <section className="mt-7">
            <div className="flex flex-col gap-1 border-b border-line pb-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="ui-section-title text-ink">Class history</h2>
                <p className="mt-0.5 ui-meta text-muted">Newest class memories appear first.</p>
              </div>
              <p className="ui-meta text-muted">Open any memory to retrace the lesson.</p>
            </div>

            <div className="mt-5 space-y-6">
              {grouped.map((group) => (
                <section key={group.key}>
                  <div className="mb-2.5 flex items-center gap-2.5">
                    <span className="grid h-8 w-8 place-items-center rounded-full border border-brand/15 bg-brand-soft text-brand">
                      <CalendarDays size={14.5} strokeWidth={1.8} />
                    </span>
                    <div>
                      <h3 className="text-[15px] font-semibold text-ink">{dateLabel(group.date)}</h3>
                      <p className="ui-meta text-muted">
                        {group.memories.length} class {group.memories.length === 1 ? 'memory' : 'memories'}
                      </p>
                    </div>
                  </div>

                  <div className="overflow-hidden rounded-[14px] border border-line bg-white shadow-panel">
                    {group.memories.map((memory, index) => {
                      const trace = getMemoryTraceItems(memory)

                      return (
                        <Link
                          key={memory.id}
                          to={'/student/classes/' + classItem.id + '/memory/' + memory.id}
                          className={
                            'app-row-interactive focus-ring group block px-4 py-4 hover:bg-subtle/55 sm:px-5 ' +
                            (index ? 'border-t border-line' : '')
                          }
                        >
                          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                            <div className="min-w-0">
                              <div className="flex items-start gap-3">
                                <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-[9px] bg-[#F2F5F9] text-[#42516A]">
                                  <BookOpen size={16.5} strokeWidth={1.8} />
                                </span>
                                <div className="min-w-0">
                                  <h4 className="truncate text-[15px] font-semibold text-ink group-hover:text-brand">
                                    {getMemoryDisplayTitle(memory, classItem.subject)}
                                  </h4>
                                  <p className="mt-0.5 ui-meta text-muted">
                                    {timeLabel(memory.endedAt)}
                                    <span className="mx-1.5 text-[#C2C8D0]" aria-hidden="true">·</span>
                                    {durationLabel(memory.durationSeconds)}
                                    <span className="mx-1.5 text-[#C2C8D0]" aria-hidden="true">·</span>
                                    {trace.length} {trace.length === 1 ? 'moment' : 'moments'}
                                    {memory.teachingMode ? (
                                      <>
                                        <span className="mx-1.5 text-[#C2C8D0]" aria-hidden="true">·</span>
                                        {getTeachingMode(memory.teachingMode).shortLabel}
                                      </>
                                    ) : null}
                                  </p>
                                </div>
                              </div>

                              <div className="ml-12 mt-3">
                                <FlowPreview trace={trace} compact />
                              </div>
                            </div>

                            <span className="inline-flex shrink-0 items-center gap-1.5 ui-label font-semibold text-brand">
                              Open memory
                              <ArrowRight
                                size={14.5}
                                strokeWidth={1.8}
                                className="transition-transform group-hover:translate-x-0.5"
                              />
                            </span>
                          </div>
                        </Link>
                      )
                    })}
                  </div>
                </section>
              ))}
            </div>
          </section>
        ) : (
          <section className="mt-6 rounded-[16px] border border-dashed border-line bg-white px-5 py-12 text-center">
            <NotebookTabs size={25} strokeWidth={1.7} className="mx-auto text-muted" />
            <h2 className="mt-3 ui-panel-title text-ink">Your class notebook will grow here</h2>
            <p className="mx-auto mt-1.5 max-w-[470px] ui-body-sm text-muted">
              After class, its materials, teacher marks, and board sheets will appear here in teaching order.
            </p>
          </section>
        )}

        {incompleteMemoryCount ? (
          <p className="mt-5 border-t border-line pt-4 ui-meta leading-5 text-muted">
            {incompleteMemoryCount} older class {incompleteMemoryCount === 1 ? 'record has' : 'records have'} no preserved teaching moments and {incompleteMemoryCount === 1 ? 'is' : 'are'} hidden from this learning history.
          </p>
        ) : null}
      </main>
    </WorkspaceShell>
  )
}

export default ClassNotebookPage
