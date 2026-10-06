import {
  ArrowRight,
  Clock3,
  FileText,
  NotebookTabs,
  Presentation,
  Sparkles,
} from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import { MemoryWhiteboard } from '../components/ClassMemoryCanvas'
import { TeachingContextSurface } from '../components/TeachingContextSurface'
import { getStudentClass } from '../data/studentExperience'
import {
  getClassMemory,
  getMemoryArtifactCount,
  getMemoryTraceItems,
} from '../lib/localSessions'

function formatDuration(seconds) {
  const minutes = Math.max(1, Math.round(Number(seconds || 0) / 60))
  return minutes + ' min'
}

function formatSessionDate(value) {
  if (!value) return 'Recent class'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Recent class'
  return date.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
  })
}

function resourcePositionLabel(entry) {
  if (entry.resourceKind === 'slides') return 'Slide ' + (entry.page || 1)
  if (entry.resourceKind === 'image' || entry.resourceKind === 'link') return 'Presented in class'
  return 'Page ' + (entry.page || 1)
}

function ClassMemoryPage() {
  const { classId, sessionId } = useParams()
  const classItem = getStudentClass(classId)
  const memory = getClassMemory(classId, sessionId)
  const trace = getMemoryTraceItems(memory)

  if (!classItem || !memory) {
    return (
      <WorkspaceShell>
        <main className="app-page-enter ui-container-reading ui-page text-center">
          <Sparkles size={24} strokeWidth={1.8} className="mx-auto text-muted" />
          <h1 className="mt-3 ui-section-title text-ink">Class memory not available</h1>
          <p className="mx-auto mt-1.5 max-w-[420px] ui-body-sm text-muted">
            This session may have been removed, or it may not belong to one of your learning classes.
          </p>
          <Link
            to={classItem ? '/student/classes/' + classItem.id : '/app'}
            className="ui-control ui-control-md ui-button focus-ring mt-4 border-brand bg-brand text-white hover:bg-brand-strong"
          >
            Return to class
          </Link>
        </main>
      </WorkspaceShell>
    )
  }

  return (
    <WorkspaceShell>
      <main className="app-page-enter ui-container-standard ui-page">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to={'/student/classes/' + classItem.id}
            className="focus-ring inline-flex items-center gap-1.5 rounded-[7px] ui-label text-muted hover:text-brand"
          >
            <span aria-hidden="true">←</span>
            {classItem.title}
          </Link>
          <span className="text-muted">·</span>
          <Link
            to={'/student/classes/' + classItem.id + '/notebook'}
            className="focus-ring rounded-[7px] ui-label text-brand hover:underline"
          >
            Class notebook
          </Link>
        </div>

        <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="ui-label text-brand">Daily class memory · {formatSessionDate(memory.endedAt)}</p>
            <h1 className="mt-1 ui-page-title text-ink">{memory.topic || classItem.subject}</h1>
            <p className="mt-1 max-w-[720px] ui-body text-muted">
              This is the classroom copy from that day: the material context your teacher showed, the marks made on it, and the boards used to explain the concept.
            </p>
          </div>

          <div className="flex flex-wrap gap-2 ui-meta text-muted">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5">
              <Clock3 size={13.5} strokeWidth={1.8} />
              {formatDuration(memory.durationSeconds)}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5">
              {getMemoryArtifactCount(memory)} artifacts
            </span>
          </div>
        </div>

        <section className="mt-5 rounded-panel border border-brand/20 bg-brand-soft/35 p-4">
          <div className="flex items-start gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[9px] bg-white text-brand shadow-sm">
              <NotebookTabs size={16.5} strokeWidth={1.8} />
            </span>
            <div>
              <p className="ui-label text-ink">The context and the writing stay together.</p>
              <p className="mt-1 ui-body-sm text-[#42516A]">
                Kakshya keeps each day as its own classroom copy. The clean source file is unchanged, while this dated copy preserves what was actually taught.
              </p>
            </div>
          </div>
        </section>

        <section className="mt-4 overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
          <div className="border-b border-line px-4 py-3.5">
            <h2 className="ui-panel-title text-ink">What happened in this class</h2>
            <p className="mt-0.5 ui-meta text-muted">
              {trace.length} {trace.length === 1 ? 'teaching moment' : 'teaching moments'} in classroom order
            </p>
          </div>

          {trace.length ? (
            <div className="divide-y divide-line">
              {trace.map((entry, index) => {
                if (entry.kind === 'whiteboard') {
                  const board = (memory.whiteboards || []).find((item) => item.id === entry.boardId)

                  return (
                    <article key={entry.id} className="p-4 sm:p-5">
                      <div className="mb-3 flex items-center gap-3">
                        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-secondary-soft text-secondary">
                          <span className="text-[17px]" aria-hidden="true">✎</span>
                        </span>
                        <div>
                          <p className="ui-label text-ink">{entry.boardName || board?.name || 'Whiteboard'}</p>
                          <p className="mt-0.5 ui-meta text-muted">
                            Teaching moment {index + 1} · explanation built on the board
                          </p>
                        </div>
                      </div>

                      <MemoryWhiteboard
                        board={board || { id: entry.boardId, name: entry.boardName, strokes: [] }}
                      />
                    </article>
                  )
                }

                const Icon = entry.resourceKind === 'slides' ? Presentation : FileText
                const artifact = (memory.resourceArtifacts || []).find(
                  (item) => item.resourceId === entry.resourceId && item.page === entry.page,
                )

                return (
                  <article key={entry.id} className="p-4 sm:p-5">
                    <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-brand-soft text-brand">
                          <Icon size={17.5} strokeWidth={1.8} />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate ui-label text-ink">{entry.resourceName}</p>
                          <p className="mt-0.5 ui-meta text-muted">
                            Teaching moment {index + 1} · {resourcePositionLabel(entry)}
                            {artifact?.strokes?.length
                              ? ' · ' + artifact.strokes.length + ' teacher mark' + (artifact.strokes.length === 1 ? '' : 's')
                              : ''}
                          </p>
                        </div>
                      </div>

                      <Link
                        to={
                          '/student/resources/' +
                          entry.resourceId +
                          '?session=' +
                          memory.id +
                          '&class=' +
                          classItem.id +
                          '&page=' +
                          (entry.page || 1)
                        }
                        className="ui-control ui-control-sm ui-button focus-ring shrink-0 bg-white text-brand hover:bg-subtle"
                      >
                        Open class version
                        <ArrowRight size={14} strokeWidth={1.8} />
                      </Link>
                    </div>

                    {artifact ? (
                      <div className="rounded-row bg-[#E8EDF4] p-3 sm:p-4">
                        <TeachingContextSurface artifact={artifact} />
                      </div>
                    ) : (
                      <div className="rounded-row border border-dashed border-line px-4 py-7 text-center">
                        <p className="ui-label text-ink">Context snapshot unavailable</p>
                        <p className="mt-1 ui-meta text-muted">This teaching moment came from an older Class Memory format.</p>
                      </div>
                    )}
                  </article>
                )
              })}
            </div>
          ) : (
            <div className="px-5 py-10 text-center">
              <p className="ui-label text-ink">No replayable teaching moments</p>
              <p className="mt-1 ui-meta text-muted">
                This session was saved before Class Memory recording was available.
              </p>
            </div>
          )}
        </section>
      </main>
    </WorkspaceShell>
  )
}

export default ClassMemoryPage
