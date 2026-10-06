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

        <div className="mt-4 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-[760px]">
            <p className="ui-label text-brand">Learning history</p>
            <h1 className="mt-1 ui-page-title text-ink">Class Notebook</h1>
            <p className="mt-1 ui-body text-muted">
              The class as it was actually taught, organized day by day—material context, teacher marks, examples, and whiteboards together.
            </p>
          </div>

          {memories.length ? (
            <div className="flex flex-wrap gap-2 ui-meta text-muted">
              <span className="inline-flex h-9 items-center rounded-control border border-line bg-white px-3">
                {grouped.length} class {grouped.length === 1 ? 'day' : 'days'}
              </span>
              <span className="inline-flex h-9 items-center rounded-control border border-line bg-white px-3">
                {totalMoments} teaching moments
              </span>
            </div>
          ) : null}
        </div>

        {latest ? (
          <section className="app-panel-interactive mt-5 overflow-hidden rounded-panel border border-brand/20 bg-surface shadow-panel">
            <div className="grid lg:grid-cols-[minmax(0,1fr)_260px]">
              <div className="p-5 sm:p-6">
                <div className="flex items-center gap-2">
                  <span className="inline-flex rounded-full bg-brand-soft px-2.5 py-1 ui-meta font-semibold text-brand">
                    Continue studying
                  </span>
                  <span className="ui-meta text-muted">{shortDate(latest.endedAt)}</span>
                </div>

                <h2 className="mt-3 text-[21px] font-semibold tracking-[-0.025em] text-ink">
                  {getMemoryDisplayTitle(latest, classItem.subject)}
                </h2>
                <p className="mt-1.5 max-w-[620px] ui-body-sm leading-6 text-muted">
                  Return to the most recent classroom copy while the sequence of the explanation is still familiar.
                </p>

                <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 ui-meta text-[#526077]">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock3 size={13.5} strokeWidth={1.8} />
                    {durationLabel(latest.durationSeconds)}
                  </span>
                  <span>{getMemoryArtifactCount(latest)} preserved artifacts</span>
                  <span>{getMemoryTraceItems(latest).length} teaching moments</span>
                </div>

                <Link
                  to={'/student/classes/' + classItem.id + '/memory/' + latest.id}
                  className="ui-control ui-control-md ui-button focus-ring mt-5 border-brand bg-brand text-white hover:bg-brand-strong"
                >
                  Continue latest class
                  <ArrowRight size={15.5} strokeWidth={1.8} />
                </Link>
              </div>

              <div className="hidden border-l border-line bg-[#F7F9FC] p-5 lg:flex lg:flex-col lg:justify-between">
                <span className="grid h-11 w-11 place-items-center rounded-[11px] border border-brand/15 bg-white text-brand shadow-sm">
                  <NotebookTabs size={20} strokeWidth={1.8} />
                </span>
                <div>
                  <p className="ui-label text-ink">Your cumulative notebook</p>
                  <p className="mt-1 ui-meta leading-5 text-muted">
                    Each class day stays separate, so later lessons never overwrite earlier explanations.
                  </p>
                </div>
              </div>
            </div>
          </section>
        ) : null}

        {grouped.length ? (
          <div className="mt-6 grid gap-5 xl:grid-cols-[180px_minmax(0,1fr)] xl:items-start">
            <aside className="hidden xl:block xl:sticky xl:top-[84px]">
              <div className="px-1">
                <p className="ui-label text-ink">Notebook timeline</p>
                <p className="mt-1 ui-meta leading-5 text-muted">
                  Newest classes appear first. Open any day to retrace that lesson.
                </p>
              </div>
            </aside>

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
                          {group.memories.length} {group.memories.length === 1 ? 'class' : 'classes'} preserved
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
                                Open class day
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
