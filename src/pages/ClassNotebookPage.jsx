import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Clock3,
  FileText,
  NotebookTabs,
  Presentation,
} from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import { getStudentClass } from '../data/studentExperience'
import {
  getClassMemories,
  getMemoryArtifactCount,
  getMemoryDisplayTitle,
  getMemoryTraceItems,
} from '../lib/localSessions'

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

function ClassNotebookPage() {
  const { classId } = useParams()
  const classItem = getStudentClass(classId)
  const memories = getClassMemories(classId)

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
      <main className="app-page-enter ui-container-wide ui-page">
        <Link
          to={'/student/classes/' + classItem.id}
          className="focus-ring inline-flex items-center gap-1.5 rounded-[7px] ui-label text-muted hover:text-brand"
        >
          <span aria-hidden="true">←</span>
          {classItem.title}
        </Link>

        <div className="mt-4 max-w-[820px]">
          <p className="ui-label text-brand">Learning history</p>
          <h1 className="mt-1 ui-page-title text-ink">Class Notebook</h1>
          <p className="mt-1 ui-body text-muted">
            A day-by-day record of class memories, materials, teacher marks, and whiteboards.
          </p>
          {memories.length ? (
            <p className="mt-2 ui-meta font-medium text-[#526077]">
              {grouped.length} class {grouped.length === 1 ? 'day' : 'days'}
              <span className="mx-2 text-[#C2C8D0]" aria-hidden="true">·</span>
              {memories.length} {memories.length === 1 ? 'memory' : 'memories'}
              <span className="mx-2 text-[#C2C8D0]" aria-hidden="true">·</span>
              {totalMoments} teaching {totalMoments === 1 ? 'moment' : 'moments'}
            </p>
          ) : null}
        </div>

        {latest ? (
          <section className="app-panel-interactive mt-4 rounded-panel border border-brand/20 bg-surface px-4 py-4 shadow-panel sm:flex sm:items-center sm:justify-between sm:gap-5 sm:px-5">
            <div className="min-w-0">
              <p className="ui-meta font-semibold text-brand">
                Latest memory
                <span className="mx-2 font-normal text-[#C2C8D0]" aria-hidden="true">·</span>
                <span className="font-normal text-muted">{shortDate(latest.endedAt)}</span>
              </p>
              <h2 className="mt-1 truncate text-[17px] font-semibold tracking-[-0.02em] text-ink">
                {getMemoryDisplayTitle(latest, classItem.subject)}
              </h2>
              <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 ui-meta text-[#526077]">
                <span className="inline-flex items-center gap-1.5">
                  <Clock3 size={13} strokeWidth={1.8} />
                  {durationLabel(latest.durationSeconds)}
                </span>
                <span>{getMemoryTraceItems(latest).length} teaching {getMemoryTraceItems(latest).length === 1 ? 'moment' : 'moments'}</span>
                <span>{getMemoryArtifactCount(latest)} preserved {getMemoryArtifactCount(latest) === 1 ? 'artifact' : 'artifacts'}</span>
              </p>
            </div>

            <Link
              to={'/student/classes/' + classItem.id + '/memory/' + latest.id}
              className="ui-control ui-control-md ui-button focus-ring mt-3 shrink-0 border-brand bg-brand text-white hover:bg-brand-strong sm:mt-0"
            >
              Resume
              <ArrowRight size={15.5} strokeWidth={1.8} />
            </Link>
          </section>
        ) : null}

        {grouped.length ? (
          <div className="mt-5">
            <div className="mb-4 flex flex-col gap-1 border-b border-line pb-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="ui-panel-title text-ink">Notebook timeline</h2>
                <p className="mt-0.5 ui-meta text-muted">Newest class memories appear first.</p>
              </div>
              <p className="ui-meta text-muted">Open any memory to retrace that lesson.</p>
            </div>

            <div className="relative min-w-0">
              <div className="absolute bottom-0 left-[17px] top-0 hidden w-px bg-[#DDE3EA] sm:block" />

              <div className="space-y-5">
                {grouped.map((group) => (
                  <section key={group.key} className="relative sm:pl-[54px]">
                    <span className="absolute left-0 top-1.5 z-10 hidden h-9 w-9 place-items-center rounded-full border border-brand/20 bg-white text-brand shadow-sm sm:grid">
                      <CalendarDays size={15.5} strokeWidth={1.8} />
                    </span>

                    <div className="mb-2.5 flex items-center justify-between gap-3">
                      <div>
                        <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-ink">
                          {dateLabel(group.date)}
                        </h2>
                        <p className="mt-0.5 ui-meta text-muted">
                          {group.memories.length} class {group.memories.length === 1 ? 'memory' : 'memories'}
                        </p>
                      </div>
                    </div>

                    <div className="overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
                      {group.memories.map((memory, index) => {
                        const trace = getMemoryTraceItems(memory)
                        const resourceMoments = trace.filter((entry) => entry.kind === 'resource')
                        const boardMoments = trace.filter((entry) => entry.kind === 'whiteboard')
                        const slideMoments = resourceMoments.filter((entry) => entry.resourceKind === 'slides')

                        return (
                          <Link
                            key={memory.id}
                            to={'/student/classes/' + classItem.id + '/memory/' + memory.id}
                            className={
                              'app-row-interactive focus-ring group block px-4 py-4 hover:bg-subtle/55 sm:px-5 ' +
                              (index ? 'border-t border-line' : '')
                            }
                          >
                            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                              <div className="min-w-0">
                                <div className="flex items-center gap-2.5">
                                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[9px] bg-brand-soft text-brand">
                                    <BookOpen size={16.5} strokeWidth={1.8} />
                                  </span>
                                  <div className="min-w-0">
                                    <h3 className="truncate text-[15px] font-semibold text-ink group-hover:text-brand">
                                      {getMemoryDisplayTitle(memory, classItem.subject)}
                                    </h3>
                                    <p className="mt-0.5 ui-meta text-muted">
                                      {timeLabel(memory.endedAt)} · {durationLabel(memory.durationSeconds)}
                                    </p>
                                  </div>
                                </div>

                                <div className="ml-[46px] mt-3 flex flex-wrap gap-x-4 gap-y-1.5 ui-meta text-[#526077]">
                                  {resourceMoments.length ? (
                                    <span className="inline-flex items-center gap-1.5">
                                      <FileText size={13} strokeWidth={1.8} className="text-brand" />
                                      {resourceMoments.length} material {resourceMoments.length === 1 ? 'moment' : 'moments'}
                                    </span>
                                  ) : null}
                                  {boardMoments.length ? (
                                    <span className="inline-flex items-center gap-1.5">
                                      <span className="font-semibold text-secondary" aria-hidden="true">✎</span>
                                      {boardMoments.length} board {boardMoments.length === 1 ? 'moment' : 'moments'}
                                    </span>
                                  ) : null}
                                  {slideMoments.length ? (
                                    <span className="inline-flex items-center gap-1.5">
                                      <Presentation size={13} strokeWidth={1.8} className="text-[#D65A2B]" />
                                      Slides used
                                    </span>
                                  ) : null}
                                </div>
                              </div>

                              <span className="inline-flex shrink-0 items-center gap-1.5 ui-label font-semibold text-brand">
                                Open memory
                                <ArrowRight size={14.5} strokeWidth={1.8} className="transition-transform group-hover:translate-x-0.5" />
                              </span>
                            </div>
                          </Link>
                        )
                      })}
                    </div>
                  </section>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <section className="mt-5 rounded-panel border border-dashed border-line bg-surface px-5 py-12 text-center">
            <NotebookTabs size={25} strokeWidth={1.7} className="mx-auto text-muted" />
            <h2 className="mt-3 ui-panel-title text-ink">Your class notebook will grow here</h2>
            <p className="mx-auto mt-1.5 max-w-[470px] ui-body-sm text-muted">
              After a live class, its annotated material and boards will appear here as a dated classroom copy.
            </p>
          </section>
        )}
      </main>
    </WorkspaceShell>
  )
}

export default ClassNotebookPage
