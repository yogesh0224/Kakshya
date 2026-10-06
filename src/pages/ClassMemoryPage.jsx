import {
  ArrowRight,
  Clock3,
  FileText,
  Presentation,
  Sparkles,
} from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import { MemoryWhiteboard } from '../components/ClassMemoryCanvas'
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
        <Link
          to={'/student/classes/' + classItem.id}
          className="focus-ring inline-flex items-center gap-1.5 rounded-[7px] ui-label text-muted hover:text-brand"
        >
          <span aria-hidden="true">←</span>
          {classItem.title}
        </Link>

        <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="ui-label text-brand">Class memory</p>
            <h1 className="mt-1 ui-page-title text-ink">{memory.topic || classItem.subject}</h1>
            <p className="mt-1 ui-body text-muted">
              Revisit the material, annotations, and boards exactly where your teacher used them.
            </p>
          </div>

          <div className="flex flex-wrap gap-2 ui-meta text-muted">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5">
              <Clock3 size={13.5} strokeWidth={1.8} />
              {formatSessionDate(memory.endedAt)}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5">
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
              <Sparkles size={16.5} strokeWidth={1.8} />
            </span>
            <div>
              <p className="ui-label text-ink">This is the teaching layer from one class.</p>
              <p className="mt-1 ui-body-sm text-[#42516A]">
                Your original files stay clean. Open any teaching moment below to see the version used in this session.
              </p>
            </div>
          </div>
        </section>

        <section className="mt-4 overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
          <div className="border-b border-line px-4 py-3.5">
            <h2 className="ui-panel-title text-ink">Teaching moments</h2>
            <p className="mt-0.5 ui-meta text-muted">
              {trace.length} {trace.length === 1 ? 'moment' : 'moments'} preserved from this class
            </p>
          </div>

          {trace.length ? (
            <div className="divide-y divide-line">
              {trace.map((entry, index) => {
                if (entry.kind === 'whiteboard') {
                  const board = (memory.whiteboards || []).find((item) => item.id === entry.boardId)
                  return (
                    <div key={entry.id} className="p-4">
                      <div className="mb-3 flex items-center gap-3">
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[9px] bg-secondary-soft text-secondary">
                          <span className="text-[16px]" aria-hidden="true">✎</span>
                        </span>
                        <div>
                          <p className="ui-label text-ink">{entry.boardName || board?.name || 'Whiteboard'}</p>
                          <p className="mt-0.5 ui-meta text-muted">Teaching moment {index + 1} · Board explanation</p>
                        </div>
                      </div>
                      <MemoryWhiteboard board={board || { id: entry.boardId, name: entry.boardName, strokes: [] }} compact />
                    </div>
                  )
                }

                const Icon = entry.resourceKind === 'slides' ? Presentation : FileText
                const artifact = (memory.resourceArtifacts || []).find(
                  (item) => item.resourceId === entry.resourceId && item.page === entry.page,
                )
                const annotationCount = artifact?.strokes?.length || 0

                return (
                  <Link
                    key={entry.id}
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
                    className="app-row-interactive focus-ring group grid gap-3 px-4 py-4 hover:bg-subtle/60 sm:grid-cols-[auto_minmax(0,1fr)_170px_auto] sm:items-center"
                  >
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-brand-soft text-brand">
                      <Icon size={17.5} strokeWidth={1.8} />
                    </span>

                    <span className="min-w-0">
                      <span className="block truncate text-[13.5px] font-semibold text-ink group-hover:text-brand">
                        {entry.resourceName}
                      </span>
                      <span className="mt-0.5 block ui-meta text-muted">
                        Teaching moment {index + 1} · {resourcePositionLabel(entry)}
                      </span>
                    </span>

                    <span className="ui-meta text-muted">
                      {annotationCount
                        ? annotationCount + ' annotation' + (annotationCount === 1 ? '' : 's')
                        : 'No annotation'}
                    </span>

                    <ArrowRight size={16} strokeWidth={1.8} className="hidden text-muted group-hover:text-brand sm:block" />
                  </Link>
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
