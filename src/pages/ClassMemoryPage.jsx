import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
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
  getAdjacentClassMemories,
  getClassMemory,
  getMemoryDisplayTitle,
  getMemoryTraceItems,
} from '../lib/localSessions'

function formatDuration(seconds) {
  return Math.max(1, Math.round(Number(seconds || 0) / 60)) + ' min'
}

function formatSessionDate(value) {
  if (!value) return 'Recent class'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Recent class'
  return date.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  })
}

function formatSessionTime(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  })
}

function resourcePositionLabel(entry) {
  if (entry.resourceKind === 'slides') return 'Slide ' + (entry.page || 1)
  if (entry.resourceKind === 'image' || entry.resourceKind === 'link') return 'Presented'
  return 'Page ' + (entry.page || 1)
}

function momentTitle(entry) {
  return entry.kind === 'whiteboard'
    ? entry.boardName || 'Whiteboard'
    : entry.resourceName || 'Class material'
}

function isDefaultBoardName(value) {
  return /^whiteboard(?:\s*\d+)?$/i.test(String(value || '').trim())
}

function contextualBoardLabel(entry, previous) {
  const explicit = String(entry?.boardName || '').trim()

  if (explicit && !isDefaultBoardName(explicit)) return explicit
  if (previous?.kind === 'resource') return 'Board after ' + resourcePositionLabel(previous)
  return explicit || 'Whiteboard'
}

function lessonPathLabel(entry) {
  if (entry.kind === 'whiteboard') return 'Whiteboard'
  return resourcePositionLabel(entry)
}

function ClassMemoryPage() {
  const { classId, sessionId } = useParams()
  const classItem = getStudentClass(classId)
  const memory = getClassMemory(classId, sessionId)
  const trace = getMemoryTraceItems(memory)
  const [activeMoment, setActiveMoment] = useState(0)

  const lessonTitle = getMemoryDisplayTitle(memory, classItem?.subject || 'Class memory')
  const adjacent = memory ? getAdjacentClassMemories(classId, memory.id) : { newer: null, older: null }

  useEffect(() => {
    if (!trace.length || typeof IntersectionObserver === 'undefined') return undefined

    const nodes = trace
      .map((_, index) => document.getElementById('memory-moment-' + index))
      .filter(Boolean)

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => Math.abs(a.boundingClientRect.top - 170) - Math.abs(b.boundingClientRect.top - 170))

        if (!visible.length) return
        setActiveMoment(Number(visible[0].target.dataset.memoryIndex || 0))
      },
      {
        rootMargin: '-145px 0px -58% 0px',
        threshold: [0, 0.15, 0.4],
      },
    )

    nodes.forEach((node) => observer.observe(node))
    return () => observer.disconnect()
  }, [trace.length])

  if (!classItem || !memory) {
    return (
      <WorkspaceShell mode="study" label="Class memory">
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
    <WorkspaceShell mode="study" label="Class memory">
      <main className="app-page-enter ui-container-wide ui-page">
        <div className="flex flex-wrap items-center gap-2 ui-meta text-muted">
          <Link to={'/student/classes/' + classItem.id} className="focus-ring rounded-[6px] font-medium hover:text-brand">
            {classItem.title}
          </Link>
          <span className="text-[#C2C8D0]">/</span>
          <Link to={'/student/classes/' + classItem.id + '/notebook'} className="focus-ring rounded-[6px] font-medium hover:text-brand">
            Class Notebook
          </Link>
          <span className="text-[#C2C8D0]">/</span>
          <span className="font-medium text-[#42516A]">Class memory</span>
        </div>

        <header className="mt-3 pb-4">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-[760px]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex rounded-full bg-brand-soft px-2.5 py-1 ui-meta font-semibold text-brand">
                  From class
                </span>
                <span className="ui-meta text-muted">{formatSessionDate(memory.endedAt)}</span>
              </div>

              <h1 className="mt-2 text-[29px] font-semibold tracking-[-0.04em] text-ink">
                {lessonTitle}
              </h1>
              <p className="mt-1.5 max-w-[700px] ui-body-sm leading-6 text-muted">
                Retrace the captured classroom sequence, with resource positions, teacher marks, and board work kept together.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex h-9 items-center gap-1.5 rounded-control border border-line bg-white px-3 ui-meta font-medium text-[#526077]">
                <Clock3 size={14} strokeWidth={1.8} />
                {formatDuration(memory.durationSeconds)}
              </span>
              <Link
                to={'/student/classes/' + classItem.id + '/notebook'}
                className="ui-control ui-control-sm ui-button focus-ring bg-white text-brand hover:bg-subtle"
              >
                <CalendarDays size={14.5} strokeWidth={1.8} />
                All class days
              </Link>
            </div>
          </div>
        </header>

        {trace.length ? (
          <>
            <div className="sticky top-[64px] z-30 -mx-1 border-y border-line bg-[#F8FAFD]/95 px-1 py-2.5 backdrop-blur-md xl:top-[76px]">
              <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                <span className="hidden shrink-0 pr-1 ui-meta font-semibold text-muted sm:inline">
                  Lesson path
                </span>
                {trace.map((entry, index) => {
                  const active = activeMoment === index
                  return (
                    <a
                      key={entry.id}
                      href={'#memory-moment-' + index}
                      aria-current={active ? 'step' : undefined}
                      className={
                        'focus-ring flex min-w-fit items-center gap-2 rounded-full border px-2.5 py-1.5 transition-all ' +
                        (active
                          ? 'border-brand/20 bg-brand-soft text-brand shadow-sm'
                          : 'border-line bg-white text-[#526077] hover:border-brand/20 hover:text-brand')
                      }
                    >
                      <span className={
                        'grid h-5 w-5 place-items-center rounded-full ui-meta font-bold ' +
                        (active ? 'bg-brand text-white' : 'bg-[#F2F4F7] text-muted')
                      }>
                        {index + 1}
                      </span>
                      <span className="ui-label font-semibold">
                        {lessonPathLabel(entry)}
                      </span>
                    </a>
                  )
                })}
              </div>
            </div>

            <div className="mx-auto mt-5 max-w-[1080px]">
              {trace.map((entry, index) => {
                const previous = trace[index - 1]

                if (entry.kind === 'whiteboard') {
                  const board = (memory.whiteboards || []).find((item) => item.id === entry.boardId)

                  return (
                    <section
                      id={'memory-moment-' + index}
                      data-memory-index={index}
                      key={entry.id}
                      className={(index ? 'mt-9 border-t border-line pt-8 ' : '') + 'scroll-mt-[145px]'}
                    >
                      <div className="mb-3 flex items-start gap-3">
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-secondary-soft ui-label font-semibold text-secondary">
                          {index + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-ink">
                              {contextualBoardLabel(entry, previous)}
                            </h2>
                            <span className="rounded-full bg-[#F1EFFD] px-2 py-0.5 ui-meta font-semibold text-secondary">
                              Board explanation
                            </span>
                          </div>
                          <p className="mt-0.5 ui-meta text-muted">
                            {previous?.kind === 'resource'
                              ? resourcePositionLabel(previous) + ' → board example · worked through the idea from ' + momentTitle(previous) + '.'
                              : previous
                                ? 'Continued from ' + momentTitle(previous) + ' with a worked example.'
                                : 'Worked example from this point in the lesson.'}
                          </p>
                        </div>
                      </div>

                      <MemoryWhiteboard
                        board={{
                          ...(board || { id: entry.boardId, strokes: [] }),
                          strokes: entry.strokes || board?.strokes || [],
                          name: contextualBoardLabel(entry, previous),
                        }}
                      />
                    </section>
                  )
                }

                const Icon = entry.resourceKind === 'slides' ? Presentation : FileText
                const artifact = (memory.resourceArtifacts || []).find(
                  (item) =>
                    item.momentId === entry.id ||
                    (!item.momentId && item.resourceId === entry.resourceId && item.page === entry.page),
                )
                const marks = artifact?.strokes?.length || 0

                return (
                  <section
                    id={'memory-moment-' + index}
                    data-memory-index={index}
                    key={entry.id}
                    className={(index ? 'mt-9 border-t border-line pt-8 ' : '') + 'scroll-mt-[145px]'}
                  >
                    <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="flex min-w-0 items-start gap-3">
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-soft ui-label font-semibold text-brand">
                          {index + 1}
                        </span>
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[9px] border border-line bg-white text-brand">
                          <Icon size={16.5} strokeWidth={1.8} />
                        </span>
                        <div className="min-w-0">
                          <h2 className="truncate text-[17px] font-semibold tracking-[-0.02em] text-ink">
                            {entry.resourceName}
                          </h2>
                          <p className="mt-0.5 ui-meta text-muted">
                            {resourcePositionLabel(entry)}
                            {marks ? ' · ' + marks + ' teacher mark' + (marks === 1 ? '' : 's') : ' · shown in class'}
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
                        className="focus-ring inline-flex shrink-0 items-center gap-1.5 rounded-[6px] ui-label font-semibold text-brand hover:underline"
                      >
                        Open focused view
                        <ArrowRight size={14} strokeWidth={1.8} />
                      </Link>
                    </div>

                    <div className="rounded-[14px] bg-[#EEF2F6] p-3 sm:p-5 lg:p-6">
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

                    <div className="mt-2 flex items-start gap-2 px-1">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
                      <p className="ui-meta leading-5 text-[#526077]">
                        {marks
                          ? 'Teacher marks remain attached to the captured resource position from this teaching moment.'
                          : 'This content is preserved because it formed part of the teacher’s explanation.'}
                      </p>
                    </div>
                  </section>
                )
              })}
            </div>
          </>
        ) : (
          <section className="mt-5 rounded-panel border border-dashed border-line bg-surface px-5 py-11 text-center">
            <NotebookTabs size={24} strokeWidth={1.7} className="mx-auto text-muted" />
            <h2 className="mt-3 ui-panel-title text-ink">No replayable teaching moments</h2>
            <p className="mx-auto mt-1.5 max-w-[430px] ui-body-sm text-muted">
              This session was saved before contextual Class Memory recording was available.
            </p>
          </section>
        )}

        {(adjacent.newer || adjacent.older) ? (
          <nav
            className="mx-auto mt-8 flex max-w-[1080px] items-center justify-between gap-4 border-t border-line pt-4"
            aria-label="Class days"
          >
            {adjacent.older ? (
              <Link
                to={'/student/classes/' + classItem.id + '/memory/' + adjacent.older.id}
                className="focus-ring group min-w-0 rounded-[7px] py-1 text-left"
              >
                <span className="flex items-center gap-1.5 ui-meta font-semibold text-muted group-hover:text-brand">
                  <ArrowLeft size={13.5} strokeWidth={1.8} />
                  Previous class
                </span>
                <span className="mt-0.5 block max-w-[320px] truncate ui-label font-semibold text-ink group-hover:text-brand">
                  {getMemoryDisplayTitle(adjacent.older, classItem.subject)}
                </span>
                <span className="mt-0.5 block ui-meta text-muted">
                  {formatSessionDate(adjacent.older.endedAt)}
                </span>
              </Link>
            ) : <span />}

            {adjacent.newer ? (
              <Link
                to={'/student/classes/' + classItem.id + '/memory/' + adjacent.newer.id}
                className="focus-ring group min-w-0 rounded-[7px] py-1 text-right"
              >
                <span className="flex items-center justify-end gap-1.5 ui-meta font-semibold text-muted group-hover:text-brand">
                  Next class
                  <ArrowRight size={13.5} strokeWidth={1.8} />
                </span>
                <span className="mt-0.5 block max-w-[320px] truncate ui-label font-semibold text-ink group-hover:text-brand">
                  {getMemoryDisplayTitle(adjacent.newer, classItem.subject)}
                </span>
                <span className="mt-0.5 block ui-meta text-muted">
                  {formatSessionDate(adjacent.newer.endedAt)}
                </span>
              </Link>
            ) : <span />}
          </nav>
        ) : null}
      </main>
    </WorkspaceShell>
  )
}

export default ClassMemoryPage
