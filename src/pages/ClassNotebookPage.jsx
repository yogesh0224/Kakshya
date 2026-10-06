import {
  ArrowRight,
  CalendarDays,
  FileText,
  NotebookTabs,
  Presentation,
  Sparkles,
} from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import { getStudentClass } from '../data/studentExperience'
import {
  getClassMemories,
  getMemoryArtifactCount,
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

function timeLabel(value) {
  const date = new Date(value || 0)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  })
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

  return (
    <WorkspaceShell>
      <main className="app-page-enter ui-container-standard ui-page">
        <Link
          to={'/student/classes/' + classItem.id}
          className="focus-ring inline-flex items-center gap-1.5 rounded-[7px] ui-label text-muted hover:text-brand"
        >
          <span aria-hidden="true">←</span>
          {classItem.title}
        </Link>

        <div className="mt-4">
          <p className="ui-label text-brand">Learning history</p>
          <h1 className="mt-1 ui-page-title text-ink">Class Notebook</h1>
          <p className="mt-1 max-w-[760px] ui-body text-muted">
            A growing day-by-day record of how this class was actually taught—annotated material, examples, and whiteboards together.
          </p>
        </div>

        <section className="mt-5 rounded-panel border border-brand/20 bg-brand-soft/30 p-4">
          <div className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-white text-brand shadow-sm">
              <NotebookTabs size={18} strokeWidth={1.8} />
            </span>
            <div>
              <p className="ui-label text-ink">The notebook grows; the source files stay clean.</p>
              <p className="mt-1 ui-body-sm text-[#42516A]">
                Every live class adds a dated classroom copy. Kakshya never writes one day’s teaching marks permanently onto the original PDF or slides.
              </p>
            </div>
          </div>
        </section>

        {grouped.length ? (
          <div className="mt-4 space-y-4">
            {grouped.map((group) => (
              <section key={group.key} className="overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
                <div className="flex items-center gap-3 border-b border-line bg-[#FBFCFE] px-4 py-3.5">
                  <span className="grid h-9 w-9 place-items-center rounded-[9px] bg-brand-soft text-brand">
                    <CalendarDays size={16.5} strokeWidth={1.8} />
                  </span>
                  <div>
                    <h2 className="ui-panel-title text-ink">{dateLabel(group.date)}</h2>
                    <p className="mt-0.5 ui-meta text-muted">
                      {group.memories.length} {group.memories.length === 1 ? 'class memory' : 'class memories'}
                    </p>
                  </div>
                </div>

                <div className="divide-y divide-line">
                  {group.memories.map((memory) => {
                    const trace = getMemoryTraceItems(memory)
                    const resourceMoments = trace.filter((entry) => entry.kind === 'resource')
                    const boardMoments = trace.filter((entry) => entry.kind === 'whiteboard')

                    return (
                      <Link
                        key={memory.id}
                        to={'/student/classes/' + classItem.id + '/memory/' + memory.id}
                        className="app-row-interactive focus-ring group block px-4 py-4 hover:bg-subtle/60"
                      >
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <Sparkles size={15} strokeWidth={1.8} className="shrink-0 text-brand" />
                              <p className="truncate text-[15px] font-semibold text-ink group-hover:text-brand">
                                {memory.topic || classItem.subject}
                              </p>
                            </div>
                            <p className="mt-1 ui-meta text-muted">
                              {timeLabel(memory.endedAt)} · {getMemoryArtifactCount(memory)} preserved artifacts
                            </p>

                            <div className="mt-3 flex flex-wrap gap-2">
                              {resourceMoments.length ? (
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-2.5 py-1 ui-meta font-semibold text-brand">
                                  <FileText size={12.5} strokeWidth={1.8} />
                                  {resourceMoments.length} material {resourceMoments.length === 1 ? 'moment' : 'moments'}
                                </span>
                              ) : null}
                              {boardMoments.length ? (
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary-soft px-2.5 py-1 ui-meta font-semibold text-secondary">
                                  <span aria-hidden="true">✎</span>
                                  {boardMoments.length} board {boardMoments.length === 1 ? 'moment' : 'moments'}
                                </span>
                              ) : null}
                              {memory.usedResourceIds?.includes('normalization-slides') ? (
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF0E6] px-2.5 py-1 ui-meta font-semibold text-[#E0561B]">
                                  <Presentation size={12.5} strokeWidth={1.8} />
                                  Slides used
                                </span>
                              ) : null}
                            </div>
                          </div>

                          <span className="ui-control ui-control-sm ui-button shrink-0 bg-white text-brand group-hover:bg-brand-soft">
                            Open day
                            <ArrowRight size={14} strokeWidth={1.8} />
                          </span>
                        </div>
                      </Link>
                    )
                  })}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <section className="mt-5 rounded-panel border border-dashed border-line bg-surface px-5 py-12 text-center">
            <NotebookTabs size={24} strokeWidth={1.8} className="mx-auto text-muted" />
            <h2 className="mt-3 ui-panel-title text-ink">Your class notebook will grow here</h2>
            <p className="mx-auto mt-1.5 max-w-[460px] ui-body-sm text-muted">
              After a live class, its annotated material and boards will be added here as a dated classroom copy.
            </p>
          </section>
        )}
      </main>
    </WorkspaceShell>
  )
}

export default ClassNotebookPage
