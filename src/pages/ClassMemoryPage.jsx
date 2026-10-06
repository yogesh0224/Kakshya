import {
  ArrowRight,
  Clock3,
  FileText,
  NotebookTabs,
  Presentation,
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
    weekday: 'long',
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

function momentTitle(entry) {
  return entry.kind === 'whiteboard'
    ? entry.boardName || 'Whiteboard'
    : entry.resourceName || 'Class material'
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
          <NotebookTabs size={25} strokeWidth={1.7} className="mx-auto text-muted" />
          <h1 className="mt-3 ui-section-title text-ink">Class memory not available</h1>
          <p className="mx-auto mt-1.5 max-w-[430px] ui-body-sm text-muted">
            This classroom copy may have been removed or may not belong to one of your learning classes.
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
      <main className="app-page-enter ui-container-wide ui-page">
        <div className="flex flex-wrap items-center gap-2 ui-label">
          <Link
            to={'/student/classes/' + classItem.id}
            className="focus-ring rounded-[6px] text-muted hover:text-brand"
          >
            {classItem.title}
          </Link>
          <span className="text-[#C2C8D0]">/</span>
          <Link
            to={'/student/classes/' + classItem.id + '/notebook'}
            className="focus-ring rounded-[6px] text-muted hover:text-brand"
          >
            Class Notebook
          </Link>
          <span className="text-[#C2C8D0]">/</span>
          <span className="text-[#42516A]">{formatSessionDate(memory.endedAt)}</span>
        </div>

        <section className="mt-4 border-b border-line pb-5">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-[760px]">
              <div className="flex items-center gap-2">
                <span className="inline-flex rounded-full bg-brand-soft px-2.5 py-1 ui-meta font-semibold text-brand">
                  Classroom copy
                </span>
                <span className="ui-meta text-muted">{formatSessionDate(memory.endedAt)}</span>
              </div>

              <h1 className="mt-2 text-[30px] font-semibold tracking-[-0.035em] text-ink">
                {memory.topic || classItem.subject}
              </h1>
              <p className="mt-2 max-w-[700px] ui-body text-muted">
                Retrace the lesson in the same order it was taught, with the material context, teacher marks, and boards kept together.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex h-9 items-center gap-1.5 rounded-control border border-line bg-white px-3 ui-meta font-medium text-[#526077]">
                <Clock3 size={14} strokeWidth={1.8} />
                {formatDuration(memory.durationSeconds)}
              </span>
              <span className="inline-flex h-9 items-center rounded-control border border-line bg-white px-3 ui-meta font-medium text-[#526077]">
                {getMemoryArtifactCount(memory)} preserved artifacts
              </span>
              <Link
                to={'/student/classes/' + classItem.id + '/notebook'}
                className="ui-control ui-control-sm ui-button focus-ring bg-white text-brand hover:bg-subtle"
              >
                <NotebookTabs size={14.5} strokeWidth={1.8} />
                All class days
              </Link>
            </div>
          </div>
        </section>

        {trace.length ? (
          <div className="mt-5 grid gap-5 xl:grid-cols-[220px_minmax(0,1fr)] xl:items-start">
            <aside className="hidden xl:block xl:sticky xl:top-[84px]">
              <div className="rounded-panel border border-line bg-surface p-3 shadow-panel">
                <div className="px-1 pb-2">
                  <p className="ui-label text-ink">Lesson map</p>
                  <p className="mt-0.5 ui-meta text-muted">{trace.length} teaching moments</p>
                </div>

                <nav className="mt-1 space-y-1" aria-label="Teaching moments">
                  {trace.map((entry, index) => (
                    <a
                      key={entry.id}
                      href={'#memory-moment-' + index}
                      className="focus-ring group flex items-start gap-2.5 rounded-[8px] px-2 py-2.5 hover:bg-subtle"
                    >
                      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full border border-line bg-white ui-meta font-semibold text-muted group-hover:border-brand/25 group-hover:text-brand">
                        {index + 1}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate ui-label text-[#42516A] group-hover:text-ink">
                          {momentTitle(entry)}
                        </span>
                        <span className="mt-0.5 block ui-meta text-muted">
                          {entry.kind === 'whiteboard' ? 'Whiteboard' : resourcePositionLabel(entry)}
                        </span>
                      </span>
                    </a>
                  ))}
                </nav>

                <div className="mt-3 border-t border-line px-1 pt-3">
                  <p className="ui-meta leading-5 text-muted">
                    Follow the sequence to reconnect the teacher’s explanation with the material.
                  </p>
                </div>
              </div>
            </aside>

            <div className="min-w-0 space-y-4">
              {trace.map((entry, index) => {
                if (entry.kind === 'whiteboard') {
                  const board = (memory.whiteboards || []).find((item) => item.id === entry.boardId)

                  return (
                    <article
                      id={'memory-moment-' + index}
                      key={entry.id}
                      className="scroll-mt-[92px] overflow-hidden rounded-panel border border-line bg-surface shadow-panel"
                    >
                      <div className="flex items-start gap-3 border-b border-line px-4 py-3.5 sm:px-5">
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-secondary-soft ui-label font-semibold text-secondary">
                          {index + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-ink">
                              {entry.boardName || board?.name || 'Whiteboard'}
                            </h2>
                            <span className="rounded-full bg-[#F2F4F7] px-2 py-0.5 ui-meta font-medium text-muted">
                              Board explanation
                            </span>
                          </div>
                          <p className="mt-1 ui-meta text-muted">
                            Preserved exactly as part of this day’s lesson sequence.
                          </p>
                        </div>
                      </div>

                      <div className="bg-[#F4F6F9] p-3 sm:p-5">
                        <MemoryWhiteboard
                          board={board || { id: entry.boardId, name: entry.boardName, strokes: [] }}
                        />
                      </div>
                    </article>
                  )
                }

                const Icon = entry.resourceKind === 'slides' ? Presentation : FileText
                const artifact = (memory.resourceArtifacts || []).find(
                  (item) => item.resourceId === entry.resourceId && item.page === entry.page,
                )
                const marks = artifact?.strokes?.length || 0

                return (
                  <article
                    id={'memory-moment-' + index}
                    key={entry.id}
                    className="scroll-mt-[92px] overflow-hidden rounded-panel border border-line bg-surface shadow-panel"
                  >
                    <div className="flex flex-col gap-3 border-b border-line px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                      <div className="flex min-w-0 items-start gap-3">
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-soft ui-label font-semibold text-brand">
                          {index + 1}
                        </span>
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[9px] bg-[#F7F9FC] text-brand">
                          <Icon size={16.5} strokeWidth={1.8} />
                        </span>
                        <div className="min-w-0">
                          <h2 className="truncate text-[16px] font-semibold tracking-[-0.015em] text-ink">
                            {entry.resourceName}
                          </h2>
                          <p className="mt-0.5 ui-meta text-muted">
                            {resourcePositionLabel(entry)}
                            {marks ? ' · ' + marks + ' teacher mark' + (marks === 1 ? '' : 's') : ''}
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
                        Focus view
                        <ArrowRight size={14} strokeWidth={1.8} />
                      </Link>
                    </div>

                    <div className="bg-[#EEF2F6] p-3 sm:p-5 lg:p-6">
                      {artifact ? (
                        <TeachingContextSurface artifact={artifact} />
                      ) : (
                        <div className="rounded-row border border-dashed border-line bg-white px-4 py-8 text-center">
                          <p className="ui-label text-ink">Class context unavailable</p>
                          <p className="mt-1 ui-meta text-muted">
                            This teaching moment came from an older Class Memory format.
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="flex items-start gap-2.5 border-t border-line bg-[#FBFCFE] px-4 py-3 sm:px-5">
                      <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
                      <p className="ui-meta leading-5 text-[#526077]">
                        Review the teacher’s marks together with this page before switching to the clean source.
                      </p>
                    </div>
                  </article>
                )
              })}
            </div>
          </div>
        ) : (
          <section className="mt-5 rounded-panel border border-dashed border-line bg-surface px-5 py-11 text-center">
            <NotebookTabs size={24} strokeWidth={1.7} className="mx-auto text-muted" />
            <h2 className="mt-3 ui-panel-title text-ink">No replayable teaching moments</h2>
            <p className="mx-auto mt-1.5 max-w-[430px] ui-body-sm text-muted">
              This session was saved before contextual Class Memory recording was available.
            </p>
          </section>
        )}
      </main>
    </WorkspaceShell>
  )
}

export default ClassMemoryPage
