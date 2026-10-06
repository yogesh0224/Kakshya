import { useEffect, useMemo, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Database,
  Eraser,
  FileText,
  Highlighter,
  Laptop,
  Mic,
  MousePointer2,
  Pencil,
  Presentation,
  Redo2,
  Trash2,
  Undo2,
  UsersRound,
  Video,
  Wifi,
} from 'lucide-react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { classOverviewData } from '../data/classOverview'
import { libraryData } from '../data/libraryData'
import { getLibraryResources } from '../lib/localLibrary'
import { getLatestClassSession, saveClassSession } from '../lib/localSessions'
import { getPreferences } from '../lib/localSettings'
import { getAuthSession } from '../lib/localAuth'
import { endTeachingSession } from '../lib/localTeachingAccess'
import {
  endLiveRoom,
  getLiveRoomState,
  publishLiveRoomState,
  resolveLiveQuestion,
  subscribeToLiveRoomState,
} from '../lib/localLiveRoom'
import { resolveClassWorkspace } from '../lib/classWorkspace'
import { buildTeachingContextSnapshot } from '../lib/classMemoryContext'

const participantSeed = [
  { id: 'arjun', name: 'Arjun Rai', initials: 'AR', status: 'online' },
  { id: 'pratiksha', name: 'Pratiksha Karki', initials: 'PK', status: 'online' },
  { id: 'roshan', name: 'Roshan Maharjan', initials: 'RM', status: 'online', hand: true },
  { id: 'nisha', name: 'Nisha Shrestha', initials: 'NS', status: 'online' },
  { id: 'kriti', name: 'Kriti Verma', initials: 'KV', status: 'online' },
  { id: 'sabin', name: 'Sabin Thapa', initials: 'ST', status: 'online' },
  { id: 'aayush', name: 'Aayush K.C.', initials: 'AK', status: 'online' },
  { id: 'manisha', name: 'Manisha Gurung', initials: 'MG', status: 'online' },
]

const questionSeed = [
  { id: 'q1', name: 'Roshan Maharjan', question: 'Can you explain why 2NF still allows transitive dependency?', time: '1 min ago' },
  { id: 'q2', name: 'Pratiksha Karki', question: 'Will this example be available in the notes after class?', time: '3 min ago' },
]

function formatDuration(seconds) {
  const minutes = Math.floor(seconds / 60)
  const remaining = seconds % 60
  return String(minutes).padStart(2, '0') + ':' + String(remaining).padStart(2, '0')
}

function buildResources(item) {
  const source = classOverviewData[item.id]?.resources || item.resources || []

  if (!source.length) {
    return [
      { id: 'notes', name: 'Class Notes.pdf', kind: 'pdf', position: 1, total: 24 },
      { id: 'slides', name: 'Teaching Slides.pptx', kind: 'slides', position: 1, total: 18 },
    ]
  }

  return source.map((resource) => {
    if (resource.type === 'slides') {
      return { ...resource, kind: 'slides', position: resource.id === 'normalization-slides' ? 14 : 1, total: 28 }
    }
    if (resource.type === 'image') {
      return { ...resource, kind: 'image', position: 1, total: 1 }
    }
    return { ...resource, kind: 'pdf', position: resource.id === 'dbms-notes' ? 14 : 1, total: 42 }
  })
}

function libraryToLiveResource(resource) {
  const kind =
    resource.type === 'slides'
      ? 'slides'
      : resource.type === 'image'
        ? 'image'
        : resource.type === 'link'
          ? 'link'
          : 'pdf'

  const totalMatch = String(resource.detail || '').match(/(\d+)/)
  const total = kind === 'image' || kind === 'link' ? 1 : Math.max(Number(totalMatch?.[1] || 1), 1)

  return {
    id: resource.id,
    name: resource.name,
    kind,
    position: 1,
    total,
    source: 'library',
  }
}

function annotationKey(mode, resourceId, page, boardId = 'board-1') {
  if (mode === 'whiteboard') return 'whiteboard:' + boardId
  if (mode === 'screen') return 'screen'
  return resourceId + ':' + page
}

function LiveTopBar({
  item,
  elapsed,
  participantCount,
  totalStudents,
  connectionState,
  onEnd,
}) {
  const connection = {
    degraded: { label: 'Weak network', dot: 'text-attention', shell: 'bg-attention/10 text-[#FEC84B]' },
    reconnecting: { label: 'Reconnecting', dot: 'text-attention', shell: 'bg-attention/10 text-[#FEC84B]' },
  }[connectionState]

  return (
    <header className="flex h-[64px] shrink-0 items-center border-b border-white/10 bg-[#0B1220] px-4 text-white sm:px-5">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-danger px-2 py-0.5 text-[12px] font-semibold tracking-[0.04em]">LIVE</span>
          <h1 className="truncate text-[14px] font-semibold">{item.name}</h1>
        </div>
        <p className="mt-0.5 truncate text-[12px] text-[#98A2B3]">{item.subject}</p>
      </div>

      <div className="ml-auto flex items-center gap-2 sm:gap-3">
        {connection ? (
          <span className={'live-status-pop hidden items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[12px] font-medium sm:inline-flex ' + connection.shell}>
            <Wifi size={13} strokeWidth={1.9} className={connection.dot} aria-hidden="true" />
            {connection.label}
          </span>
        ) : null}

        <span className="hidden items-center gap-1.5 rounded-full bg-white/5 px-2.5 py-1.5 text-[12px] font-medium text-[#D0D5DD] sm:inline-flex">
          <UsersRound size={13.5} strokeWidth={1.9} aria-hidden="true" />
          {participantCount} / {Math.max(totalStudents || participantCount, participantCount)}
        </span>

        <span className="min-w-[58px] text-center text-[12px] font-semibold tabular-nums text-white">
          {formatDuration(elapsed)}
        </span>

        <button
          type="button"
          onClick={onEnd}
          className="focus-ring h-9 rounded-control bg-danger px-3 text-[12px] font-semibold text-white transition-colors hover:bg-danger-strong"
        >
          End class
        </button>
      </div>
    </header>
  )
}

function DeskRail({
  resources,
  positions,
  activeId,
  onSelect,
  boards,
  activeBoardId,
  onWhiteboard,
  onAddWhiteboard,
  onAddResource,
  mode,
}) {
  return (
    <aside className="hidden h-full min-h-0 flex-col border-r border-white/10 bg-[#101828] p-3 text-white lg:flex">
      <div className="shrink-0 pb-3">
        <p className="text-[12px] font-semibold uppercase tracking-[0.07em] text-[#667085]">Teaching desk</p>
      </div>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
        {resources.map((resource) => {
          const active = mode === 'resource' && activeId === resource.id
          return (
            <button
              key={resource.id}
              type="button"
              onClick={() => onSelect(resource.id)}
              title={resource.name}
              className={
                'focus-ring w-full rounded-[10px] border p-2.5 text-left transition-colors ' +
                (active
                  ? 'border-brand/50 bg-brand/20'
                  : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06]')
              }
            >
              <div className="flex items-center gap-2.5">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[8px] bg-white/5 text-[#84ADFF]">
                  {resource.kind === 'slides' ? (
                    <Presentation size={16} strokeWidth={1.8} aria-hidden="true" />
                  ) : resource.kind === 'image' ? (
                    <span className="text-[15px]" aria-hidden="true">▧</span>
                  ) : (
                    <FileText size={16} strokeWidth={1.8} aria-hidden="true" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12px] font-semibold text-white">{resource.name}</span>
                  <span className="mt-0.5 block text-[12px] text-[#98A2B3]">
                    {resource.kind === 'image' ? 'Image' : resource.kind === 'slides' ? 'Slides' : resource.kind === 'link' ? 'Link' : 'PDF'}
                    {resource.total > 1 ? ' · ' + (positions[resource.id] || resource.position) + '/' + resource.total : ''}
                  </span>
                </span>
              </div>
            </button>
          )
        })}

        <div className="pt-1">
          <div className="mb-1.5 flex items-center justify-between px-1">
            <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[#667085]">Boards</p>
            <button
              type="button"
              onClick={onAddWhiteboard}
              className="focus-ring rounded-[6px] px-1.5 py-1 text-[12px] font-semibold text-[#84ADFF] hover:bg-white/[0.05]"
            >
              + New
            </button>
          </div>

          <div className="space-y-2">
            {boards.map((board) => {
              const active = mode === 'whiteboard' && activeBoardId === board.id
              return (
                <button
                  key={board.id}
                  type="button"
                  onClick={() => onWhiteboard(board.id)}
                  className={
                    'focus-ring w-full rounded-[10px] border p-2.5 text-left transition-colors ' +
                    (active
                      ? 'border-brand/50 bg-brand/20'
                      : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06]')
                  }
                >
                  <div className="flex items-center gap-2.5">
                    <span className="grid h-9 w-9 place-items-center rounded-[8px] bg-white/5 text-[#84ADFF]">
                      <span className="text-[16px]" aria-hidden="true">✎</span>
                    </span>
                    <span>
                      <span className="block text-[12px] font-semibold text-white">{board.name}</span>
                      <span className="mt-0.5 block text-[12px] text-[#98A2B3]">Saved to class memory</span>
                    </span>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={onAddResource}
        className="focus-ring mt-3 h-9 w-full shrink-0 rounded-control border border-dashed border-white/20 text-[12px] font-semibold text-[#84ADFF] hover:bg-white/[0.04]"
      >
        + Add resource
      </button>
    </aside>
  )
}

function PdfStage({ resource, page }) {
  return (
    <div className="mx-auto w-full max-w-[720px] rounded-[6px] bg-white px-8 py-7 shadow-[0_20px_60px_rgba(16,24,40,0.18)] sm:px-12 sm:py-10">
      <p className="text-[12px] font-medium uppercase tracking-[0.08em] text-muted">Database Management Systems</p>
      <h2 className="mt-3 text-[22px] font-semibold tracking-[-0.03em] text-ink">2.3 Normalization</h2>
      <p className="mt-2 text-[12px] leading-[18px] text-[#475467]">
        Normalization organizes attributes and relationships so the database avoids unnecessary duplication while preserving meaningful dependencies.
      </p>

      <div className="mt-6 rounded-[10px] border border-brand/20 bg-brand-soft/40 p-4">
        <p className="text-[12px] font-semibold text-brand">Functional dependency</p>
        <p className="mt-1 text-[12px] leading-[17px] text-[#34415B]">
          If attribute A determines attribute B, we write A → B. Candidate keys and partial dependencies help determine the correct normal form.
        </p>
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        {[
          ['1NF', 'Atomic values'],
          ['2NF', 'No partial dependency'],
          ['3NF', 'No transitive dependency'],
        ].map(([title, detail]) => (
          <div key={title} className="rounded-[9px] border border-line bg-[#FCFDFE] p-3">
            <p className="text-[13px] font-semibold text-ink">{title}</p>
            <p className="mt-1 text-[12px] leading-[15px] text-muted">{detail}</p>
          </div>
        ))}
      </div>

      <div className="mt-8 flex items-center justify-between border-t border-line pt-3 text-[12px] text-muted">
        <span>{resource.name}</span>
        <span>Page {page} of {resource.total}</span>
      </div>
    </div>
  )
}

function SlidesStage({ resource, page }) {
  return (
    <div className="mx-auto aspect-[16/9] w-full max-w-[820px] overflow-hidden rounded-[8px] bg-white shadow-[0_20px_60px_rgba(16,24,40,0.18)]">
      <div className="flex h-full">
        <div className="w-[10px] bg-[#F05B2B]" />
        <div className="flex flex-1 flex-col p-8 sm:p-10">
          <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#E0561B]">Normalization</p>
          <h2 className="mt-3 text-[26px] font-semibold tracking-[-0.03em] text-ink">Second Normal Form (2NF)</h2>
          <p className="mt-2 max-w-[620px] text-[12px] leading-[18px] text-[#475467]">
            A relation is in 2NF when it is already in 1NF and every non-key attribute depends on the whole candidate key.
          </p>

          <div className="mt-6 grid flex-1 grid-cols-[1fr_44px_1fr] items-center gap-3">
            <div className="rounded-[10px] border border-danger/20 bg-danger-soft p-4">
              <p className="text-[12px] font-semibold text-danger">Before</p>
              <p className="mt-2 text-[12px] leading-[16px] text-[#475467]">StudentCourse(StudentID, CourseID, StudentName, CourseName)</p>
            </div>
            <div className="text-center text-[18px] text-muted">→</div>
            <div className="rounded-[10px] border border-success/20 bg-success-soft p-4">
              <p className="text-[12px] font-semibold text-success-strong">After</p>
              <p className="mt-2 text-[12px] leading-[16px] text-[#475467]">Student(StudentID, StudentName)<br/>Course(CourseID, CourseName)</p>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between text-[12px] text-muted">
            <span>{resource.name}</span>
            <span>Slide {page} of {resource.total}</span>
          </div>
        </div>
      </div>
    </div>
  )
}

function ImageStage({ resource }) {
  return (
    <div className="mx-auto w-full max-w-[760px] rounded-[8px] bg-white p-7 shadow-[0_20px_60px_rgba(16,24,40,0.18)]">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[12px] font-medium uppercase tracking-[0.08em] text-muted">Entity relationship model</p>
          <h2 className="mt-1 text-[20px] font-semibold tracking-[-0.03em] text-ink">ER Diagram</h2>
        </div>
        <span className="text-[12px] text-muted">{resource.name}</span>
      </div>

      <div className="relative mx-auto mt-7 h-[330px] max-w-[620px]">
        <div className="absolute left-[4%] top-[8%] w-[29%] rounded-[8px] border-2 border-brand/30 bg-brand-soft p-3 text-center">
          <p className="text-[12px] font-semibold text-ink">STUDENT</p>
          <p className="mt-1 text-[12px] text-muted">StudentID · Name · Email</p>
        </div>
        <div className="absolute right-[4%] top-[8%] w-[29%] rounded-[8px] border-2 border-brand/30 bg-brand-soft p-3 text-center">
          <p className="text-[12px] font-semibold text-ink">COURSE</p>
          <p className="mt-1 text-[12px] text-muted">CourseID · Title · Credit</p>
        </div>
        <div className="absolute bottom-[8%] left-1/2 w-[32%] -translate-x-1/2 rounded-[8px] border-2 border-secondary/30 bg-secondary-soft p-3 text-center">
          <p className="text-[12px] font-semibold text-ink">ENROLLMENT</p>
          <p className="mt-1 text-[12px] text-muted">StudentID · CourseID · Grade</p>
        </div>
        <div className="absolute left-[33%] top-[22%] h-px w-[34%] bg-brand/30" />
        <div className="absolute left-1/2 top-[22%] h-[54%] w-px -translate-x-1/2 bg-brand/30" />
        <div className="absolute left-[28%] top-[58%] h-px w-[22%] rotate-[34deg] bg-secondary/30" />
        <div className="absolute right-[28%] top-[58%] h-px w-[22%] -rotate-[34deg] bg-secondary/30" />
      </div>
    </div>
  )
}

function WhiteboardStage({ name }) {
  return (
    <div
      className="relative mx-auto h-full min-h-[520px] w-full max-w-[900px] overflow-hidden rounded-[8px] bg-white shadow-[0_20px_60px_rgba(16,24,40,0.18)]"
      style={{
        backgroundImage:
          'linear-gradient(#eef2f7 1px, transparent 1px), linear-gradient(90deg, #eef2f7 1px, transparent 1px)',
        backgroundSize: '24px 24px',
      }}
    >
      <span className="absolute left-4 top-3 rounded-full bg-white/90 px-2.5 py-1 text-[12px] font-semibold text-muted shadow-sm">
        {name}
      </span>
    </div>
  )
}

function LinkStage({ resource }) {
  return (
    <div className="mx-auto flex min-h-[460px] w-full max-w-[760px] items-center justify-center rounded-[8px] bg-white p-8 shadow-[0_20px_60px_rgba(16,24,40,0.18)]">
      <div className="max-w-[460px] text-center">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-brand-soft text-[24px] text-brand" aria-hidden="true">↗</span>
        <p className="mt-5 text-[12px] font-semibold uppercase tracking-[0.06em] text-muted">External teaching resource</p>
        <h2 className="mt-2 text-[22px] font-semibold tracking-[-0.03em] text-ink">{resource.name}</h2>
        <p className="mt-2 text-[12px] leading-[17px] text-[#475467]">
          This reference was added from your Library. Kakshya keeps the class stage stable while the external source is opened separately.
        </p>
        <button
          type="button"
          className="focus-ring mt-5 h-10 rounded-control bg-brand px-5 text-[12px] font-semibold text-white hover:bg-brand-strong"
        >
          Open reference
        </button>
      </div>
    </div>
  )
}

function ScreenShareStage() {
  return (
    <div className="mx-auto flex h-full min-h-[520px] w-full max-w-[900px] items-center justify-center rounded-[8px] bg-[#101828] shadow-[0_20px_60px_rgba(16,24,40,0.22)]">
      <div className="text-center">
        <Laptop size={46} strokeWidth={1.5} className="mx-auto text-[#84ADFF]" aria-hidden="true" />
        <p className="mt-4 text-[16px] font-semibold text-white">Screen share preview</p>
        <p className="mt-1 text-[12px] text-[#98A2B3]">The selected application or screen appears here for students.</p>
      </div>
    </div>
  )
}

function AnnotationLayer({
  tool,
  strokes,
  onAddStroke,
  onUpdateStroke,
  onEraseAt,
}) {
  const [drawingId, setDrawingId] = useState('')
  const [pointer, setPointer] = useState(null)

  function pointFromEvent(event) {
    const rect = event.currentTarget.getBoundingClientRect()
    return {
      x: ((event.clientX - rect.left) / rect.width) * 1000,
      y: ((event.clientY - rect.top) / rect.height) * 1000,
    }
  }

  function handlePointerDown(event) {
    const point = pointFromEvent(event)

    if (tool === 'eraser') {
      onEraseAt(point)
      return
    }

    if (tool !== 'pen' && tool !== 'highlight') return

    event.currentTarget.setPointerCapture?.(event.pointerId)
    const id = 'stroke-' + Date.now() + '-' + Math.round(point.x) + '-' + Math.round(point.y)
    setDrawingId(id)
    onAddStroke({ id, tool, points: [point] })
  }

  function handlePointerMove(event) {
    const point = pointFromEvent(event)

    if (tool === 'pointer') {
      setPointer(point)
      return
    }

    if (tool === 'eraser' && event.buttons === 1) {
      onEraseAt(point)
      return
    }

    if (drawingId) onUpdateStroke(drawingId, point)
  }

  function stopDrawing(event) {
    if (drawingId) {
      event.currentTarget.releasePointerCapture?.(event.pointerId)
      setDrawingId('')
    }
  }

  return (
    <svg
      viewBox="0 0 1000 1000"
      preserveAspectRatio="none"
      className={
        'absolute inset-0 z-20 h-full w-full touch-none ' +
        (tool === 'pointer' ? 'cursor-default' : tool === 'eraser' ? 'cursor-cell' : 'cursor-crosshair')
      }
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={stopDrawing}
      onPointerCancel={stopDrawing}
      onPointerLeave={() => {
        if (tool === 'pointer') setPointer(null)
      }}
      aria-label="Presentation annotation layer"
    >
      {strokes.map((stroke) => (
        <polyline
          key={stroke.id}
          points={stroke.points.map((point) => point.x + ',' + point.y).join(' ')}
          fill="none"
          stroke={stroke.tool === 'highlight' ? '#F79009' : '#155EEF'}
          strokeWidth={stroke.tool === 'highlight' ? 18 : 4}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={stroke.tool === 'highlight' ? 0.32 : 0.95}
          vectorEffect="non-scaling-stroke"
        />
      ))}
      {tool === 'pointer' && pointer ? (
        <>
          <circle cx={pointer.x} cy={pointer.y} r="17" fill="#F04438" opacity="0.16" />
          <circle cx={pointer.x} cy={pointer.y} r="7" fill="#F04438" />
        </>
      ) : null}
    </svg>
  )
}

function AddResourceModal({ open, available, onClose, onAdd }) {
  if (!open) return null

  return (
    <div className="live-overlay-enter fixed inset-0 z-[75] grid place-items-center bg-black/60 px-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="live-add-resource-title"
        className="live-sheet-enter w-full max-w-[520px] rounded-[14px] border border-white/10 bg-[#101828] p-4 text-white shadow-[0_24px_70px_rgba(0,0,0,0.35)]"
      >
        <p className="text-[12px] font-semibold uppercase tracking-[0.07em] text-[#667085]">Today’s Desk</p>
        <h2 id="live-add-resource-title" className="mt-1 text-[18px] font-semibold">Add from Library</h2>
        <p className="mt-1 text-[12px] leading-4 text-[#98A2B3]">
          Add material without leaving the live class. Existing desk resources are hidden here.
        </p>

        <div className="mt-4 max-h-[340px] space-y-2 overflow-y-auto pr-1">
          {available.length ? (
            available.map((resource) => (
              <div key={resource.id} className="flex items-center gap-3 rounded-[10px] border border-white/10 bg-white/[0.03] p-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[8px] bg-white/5 text-[#84ADFF]">
                  {resource.type === 'slides' ? (
                    <Presentation size={16} strokeWidth={1.8} aria-hidden="true" />
                  ) : (
                    <FileText size={16} strokeWidth={1.8} aria-hidden="true" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12px] font-semibold text-white">{resource.name}</p>
                  <p className="mt-0.5 truncate text-[12px] text-[#98A2B3]">
                    {resource.typeLabel || resource.type} · {resource.subject || 'Unassigned'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onAdd(resource)}
                  className="focus-ring h-8 shrink-0 rounded-[7px] bg-brand px-3 text-[12px] font-semibold text-white hover:bg-brand-strong"
                >
                  Add
                </button>
              </div>
            ))
          ) : (
            <div className="rounded-[10px] border border-dashed border-white/15 px-4 py-8 text-center text-[12px] text-[#98A2B3]">
              Every Library resource is already on Today’s Desk.
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="focus-ring mt-4 h-9 w-full rounded-control border border-white/10 text-[12px] font-semibold text-[#D0D5DD] hover:bg-white/[0.05]"
        >
          Close
        </button>
      </div>
    </div>
  )
}

function PresenterToolbar({
  mode,
  resource,
  page,
  onPrevious,
  onNext,
  activeTool,
  onToolChange,
  onUndo,
  onRedo,
  onClear,
  canUndo,
  canRedo,
}) {
  const paged = mode === 'resource' && resource && resource.total > 1
  const annotationEnabled = mode !== 'screen'
  const tools = [
    ['pointer', MousePointer2, 'Pointer'],
    ['pen', Pencil, 'Pen'],
    ['highlight', Highlighter, 'Highlighter'],
    ['eraser', Eraser, 'Eraser'],
  ]

  const stageLabel =
    mode === 'whiteboard'
      ? 'Whiteboard'
      : mode === 'screen'
        ? 'Screen share'
        : resource?.kind === 'slides'
          ? 'Slide ' + page + ' of ' + resource.total
          : resource?.kind === 'pdf'
            ? 'Page ' + page + ' of ' + resource.total
            : resource?.kind === 'link'
              ? 'External reference'
              : 'Image'

  return (
    <div className="flex min-h-[54px] items-center justify-between gap-3 border-b border-[#DDE4EE] bg-white px-3 py-2">
      <div className="min-w-0">
        <p className="truncate text-[13px] font-semibold text-ink">
          {mode === 'whiteboard' ? 'Whiteboard' : mode === 'screen' ? 'Screen share' : resource?.name}
        </p>
        <p className="mt-0.5 truncate text-[12px] text-muted">{stageLabel}</p>
      </div>

      <div className="ml-auto hidden items-center gap-1 rounded-[9px] border border-line bg-[#FBFCFE] p-1 sm:flex">
        {tools.map(([id, Icon, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => onToolChange(id)}
            disabled={!annotationEnabled}
            aria-label={label}
            aria-pressed={activeTool === id}
            title={label}
            className={
              'focus-ring grid h-8 w-8 place-items-center rounded-[7px] transition-colors ' +
              (activeTool === id && annotationEnabled
                ? 'bg-brand-soft text-brand'
                : 'text-[#42516A] hover:bg-white disabled:cursor-not-allowed disabled:opacity-30')
            }
          >
            <Icon size={15} strokeWidth={1.9} />
          </button>
        ))}
        <span className="mx-0.5 h-5 w-px bg-line" />
        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo || !annotationEnabled}
          aria-label="Undo annotation"
          title="Undo"
          className="focus-ring grid h-8 w-8 place-items-center rounded-[7px] text-[#42516A] hover:bg-white disabled:cursor-not-allowed disabled:opacity-30"
        >
          <Undo2 size={15} strokeWidth={1.9} />
        </button>
        <button
          type="button"
          onClick={onRedo}
          disabled={!canRedo || !annotationEnabled}
          aria-label="Redo annotation"
          title="Redo"
          className="focus-ring grid h-8 w-8 place-items-center rounded-[7px] text-[#42516A] hover:bg-white disabled:cursor-not-allowed disabled:opacity-30"
        >
          <Redo2 size={15} strokeWidth={1.9} />
        </button>
        <button
          type="button"
          onClick={onClear}
          disabled={!canUndo || !annotationEnabled}
          aria-label="Clear annotations"
          title="Clear annotations"
          className="focus-ring grid h-8 w-8 place-items-center rounded-[7px] text-[#42516A] hover:bg-white disabled:cursor-not-allowed disabled:opacity-30"
        >
          <Trash2 size={15} strokeWidth={1.9} />
        </button>
      </div>

      {paged ? (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onPrevious}
            disabled={page <= 1}
            className="focus-ring grid h-9 w-9 place-items-center rounded-[8px] border border-line text-[#42516A] hover:bg-subtle disabled:opacity-40"
            aria-label="Previous page"
          >
            <ChevronLeft size={15} strokeWidth={1.9} />
          </button>
          <span className="min-w-[50px] text-center text-[12px] font-semibold tabular-nums text-[#42516A]">
            {page}/{resource.total}
          </span>
          <button
            type="button"
            onClick={onNext}
            disabled={page >= resource.total}
            className="focus-ring grid h-9 w-9 place-items-center rounded-[8px] border border-line text-[#42516A] hover:bg-subtle disabled:opacity-40"
            aria-label="Next page"
          >
            <ChevronRight size={15} strokeWidth={1.9} />
          </button>
        </div>
      ) : null}
    </div>
  )
}

function ParticipantRail({
  tab,
  setTab,
  participants,
  questions,
  answeredCount,
  onLowerHand,
  onAnswerQuestion,
}) {
  return (
    <aside className="hidden h-full min-h-0 flex-col overflow-hidden border-l border-white/10 bg-[#101828] text-white xl:flex">
      <div className="shrink-0 border-b border-white/10 p-3">
        <div className="grid grid-cols-2 rounded-[9px] bg-white/[0.04] p-1">
          <button
            type="button"
            onClick={() => setTab('participants')}
            className={
              'focus-ring h-9 rounded-[7px] text-[12px] font-semibold ' +
              (tab === 'participants' ? 'bg-white/10 text-white' : 'text-[#98A2B3] hover:text-white')
            }
          >
            Students · {participants.length}
          </button>
          <button
            type="button"
            onClick={() => setTab('qa')}
            className={
              'focus-ring relative h-9 rounded-[7px] text-[12px] font-semibold ' +
              (tab === 'qa' ? 'bg-white/10 text-white' : 'text-[#98A2B3] hover:text-white')
            }
          >
            Q&A
            {questions.length ? (
              <span className="ml-1.5 rounded-full bg-brand/25 px-1.5 py-0.5 text-[12px] text-[#84ADFF]">
                {questions.length}
              </span>
            ) : null}
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {tab === 'participants' ? (
          <div className="space-y-1">
            {participants.map((person, index) => (
              <div key={person.id} className="flex min-h-[48px] items-center gap-2.5 rounded-[8px] px-2 hover:bg-white/[0.04]">
                <span className={
                  'grid h-8 w-8 shrink-0 place-items-center rounded-full text-[12px] font-semibold ' +
                  (index % 3 === 0 ? 'bg-brand/20 text-[#84ADFF]' : index % 3 === 1 ? 'bg-success/20 text-[#6CE9A6]' : 'bg-secondary/20 text-[#BDB4FE]')
                }>
                  {person.initials}
                </span>
                <p className="min-w-0 flex-1 truncate text-[12px] font-medium text-white">{person.name}</p>
                {person.hand ? (
                  <button
                    type="button"
                    onClick={() => onLowerHand(person.id)}
                    className="focus-ring rounded-full bg-attention/20 px-2.5 py-1.5 text-[12px] font-semibold text-[#FEC84B] hover:bg-attention/30"
                  >
                    Hand raised
                  </button>
                ) : (
                  <span className="h-2 w-2 rounded-full bg-success" aria-label="Online" />
                )}
              </div>
            ))}
          </div>
        ) : (
          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[12px] font-semibold uppercase tracking-[0.07em] text-[#667085]">Open questions</p>
              <span className="text-[12px] text-[#98A2B3]">{answeredCount} answered</span>
            </div>

            <div className="space-y-2">
              {questions.length ? questions.map((question) => (
                <div key={question.id} className="rounded-[9px] border border-white/10 bg-white/[0.03] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-[12px] font-semibold text-white">{question.name}</p>
                    <span className="shrink-0 text-[12px] text-[#667085]">{question.time}</span>
                  </div>
                  <p className="mt-1.5 text-[12px] leading-4 text-[#D0D5DD]">{question.question}</p>
                  <button
                    type="button"
                    onClick={() => onAnswerQuestion(question.id)}
                    className="focus-ring mt-2 rounded-[6px] px-1 py-1 text-[12px] font-semibold text-[#84ADFF] hover:bg-white/[0.05]"
                  >
                    Mark answered
                  </button>
                </div>
              )) : (
                <div className="rounded-[9px] border border-dashed border-white/10 px-3 py-7 text-center">
                  <p className="text-[12px] font-medium text-[#D0D5DD]">No open questions</p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  )
}

function ControlDock({
  micOn,
  camOn,
  mode,
  onMic,
  onCam,
  onPresent,
  onWhiteboard,
  onScreen,
}) {
  const modes = [
    { id: 'present', label: 'Present', icon: Presentation, active: mode === 'resource', onClick: onPresent },
    { id: 'whiteboard', label: 'Board', icon: FileText, active: mode === 'whiteboard', onClick: onWhiteboard },
    { id: 'screen', label: 'Screen', icon: Laptop, active: mode === 'screen', onClick: onScreen },
  ]

  return (
    <div className="live-dock-enter pointer-events-none fixed inset-x-0 bottom-4 z-40 flex justify-center px-4">
      <div className="pointer-events-auto flex items-center gap-1 rounded-[14px] border border-white/10 bg-[#0B1220]/95 p-1.5 shadow-[0_16px_48px_rgba(0,0,0,0.34)] backdrop-blur">
        <button
          type="button"
          onClick={onMic}
          aria-pressed={micOn}
          aria-label={micOn ? 'Mute microphone' : 'Unmute microphone'}
          className={'focus-ring grid h-11 w-11 place-items-center rounded-[9px] transition-colors ' + (micOn ? 'bg-white/10 text-white' : 'text-[#667085] hover:bg-white/[0.05]')}
        >
          <Mic size={17} strokeWidth={1.9} />
        </button>
        <button
          type="button"
          onClick={onCam}
          aria-pressed={camOn}
          aria-label={camOn ? 'Turn camera off' : 'Turn camera on'}
          className={'focus-ring grid h-11 w-11 place-items-center rounded-[9px] transition-colors ' + (camOn ? 'bg-white/10 text-white' : 'text-[#667085] hover:bg-white/[0.05]')}
        >
          <Video size={17} strokeWidth={1.9} />
        </button>

        <span className="mx-1 h-7 w-px bg-white/10" />

        {modes.map(({ id, label, icon: Icon, active, onClick }) => (
          <button
            key={id}
            type="button"
            onClick={onClick}
            aria-pressed={active}
            className={
              'focus-ring flex h-11 min-w-[58px] flex-col items-center justify-center rounded-[9px] px-2 text-[12px] font-medium transition-all ' +
              (active ? 'bg-brand/25 text-[#A9C7FF]' : 'text-[#98A2B3] hover:-translate-y-0.5 hover:bg-white/[0.05] hover:text-white')
            }
          >
            <Icon size={16.5} strokeWidth={1.9} aria-hidden="true" />
            <span className="mt-0.5 hidden sm:block">{label}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

function EndClassModal({ open, elapsed, resourcesUsed, participantCount, onCancel, onEnd }) {
  if (!open) return null

  return (
    <div className="live-overlay-enter fixed inset-0 z-[80] grid place-items-center bg-black/60 px-4">
      <div role="dialog" aria-modal="true" aria-labelledby="end-class-title" className="live-sheet-enter w-full max-w-[430px] rounded-[14px] border border-line bg-white p-4 shadow-[0_24px_70px_rgba(0,0,0,0.3)]">
        <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-danger">End live class</p>
        <h2 id="end-class-title" className="mt-1 text-[20px] font-semibold tracking-[-0.02em] text-ink">Finish this teaching session?</h2>
        <p className="mt-1 text-[12px] leading-4 text-muted">Students will leave the live room. Annotations and whiteboards will be saved to this class memory.</p>

        <div className="mt-4 grid grid-cols-3 gap-2">
          <div className="rounded-control bg-subtle px-3 py-2.5 text-center">
            <p className="text-[13px] font-semibold text-ink tabular-nums">{formatDuration(elapsed)}</p>
            <p className="mt-0.5 text-[12px] text-muted">Duration</p>
          </div>
          <div className="rounded-control bg-subtle px-3 py-2.5 text-center">
            <p className="text-[13px] font-semibold text-ink">{participantCount}</p>
            <p className="mt-0.5 text-[12px] text-muted">Students</p>
          </div>
          <div className="rounded-control bg-subtle px-3 py-2.5 text-center">
            <p className="text-[13px] font-semibold text-ink">{resourcesUsed}</p>
            <p className="mt-0.5 text-[12px] text-muted">Resources</p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-[1fr_130px] gap-2">
          <button type="button" onClick={onEnd} className="focus-ring h-10 rounded-control bg-danger text-[12px] font-semibold text-white hover:bg-danger-strong">
            End & review
          </button>
          <button type="button" onClick={onCancel} className="focus-ring h-10 rounded-control border border-line text-[12px] font-semibold text-[#42516A] hover:bg-subtle">
            Keep teaching
          </button>
        </div>
      </div>
    </div>
  )
}

function LiveTeachingPage() {
  const { classId } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const session = getAuthSession()
  const item = resolveClassWorkspace(classId)
  const lowBandwidthAuto = useMemo(() => getPreferences('account').live.lowBandwidthAuto, [])
  const latestSession = useMemo(() => getLatestClassSession(classId), [classId])
  const baseResources = useMemo(() => buildResources(item), [item])
  const libraryResources = useMemo(
    () => getLibraryResources(libraryData.resources, session?.userId),
    [session?.userId],
  )

  const preparedIds = location.state?.resources?.length ? location.state.resources : baseResources.map((resource) => resource.id)
  const preparedResources = baseResources.filter((resource) => preparedIds.includes(resource.id))
  const initialResource =
    preparedResources.find((resource) => resource.id === latestSession?.lastResourceId) ||
    preparedResources[0] ||
    baseResources[0]

  const [resources, setResources] = useState(preparedResources.length ? preparedResources : baseResources)
  const [activeId, setActiveId] = useState(initialResource?.id || '')
  const [positions, setPositions] = useState(() =>
    Object.fromEntries(
      baseResources.map((resource) => [
        resource.id,
        latestSession?.resourcePositions?.[resource.id] || resource.position,
      ]),
    ),
  )
  const [mode, setMode] = useState('resource')
  const [micOn, setMicOn] = useState(location.state?.microphone ?? true)
  const [camOn, setCamOn] = useState(location.state?.camera ?? true)
  const [railTab, setRailTab] = useState('participants')
  const [elapsed, setElapsed] = useState(0)
  const [endOpen, setEndOpen] = useState(false)
  const [usedIds, setUsedIds] = useState(() => new Set(initialResource ? [initialResource.id] : []))
  const [activeTool, setActiveTool] = useState('pointer')
  const [boards, setBoards] = useState([{ id: 'board-1', name: 'Whiteboard 1' }])
  const [activeBoardId, setActiveBoardId] = useState('board-1')
  const [annotations, setAnnotations] = useState({})
  const [redoAnnotations, setRedoAnnotations] = useState({})
  const [teachingTrace, setTeachingTrace] = useState([])
  const [resourceModalOpen, setResourceModalOpen] = useState(false)
  const [participants, setParticipants] = useState(participantSeed)
  const [questions, setQuestions] = useState(questionSeed)
  const [answeredCount, setAnsweredCount] = useState(0)
  const [connectionState, setConnectionState] = useState('stable')

  useEffect(() => {
    const timer = window.setInterval(() => setElapsed((value) => value + 1), 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    function handleOffline() {
      setConnectionState('reconnecting')
    }

    function handleOnline() {
      setConnectionState('reconnecting')
      window.setTimeout(() => setConnectionState('stable'), 1200)
    }

    window.addEventListener('offline', handleOffline)
    window.addEventListener('online', handleOnline)

    const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection
    if (lowBandwidthAuto && connection && ['slow-2g', '2g'].includes(connection.effectiveType)) {
      setConnectionState('degraded')
    }

    return () => {
      window.removeEventListener('offline', handleOffline)
      window.removeEventListener('online', handleOnline)
    }
  }, [lowBandwidthAuto])

  useEffect(() => {
    return subscribeToLiveRoomState(item.id, (state) => {
      const signals = Object.values(state?.participantSignals || {})
      if (signals.length) {
        setParticipants((current) => {
          const byId = new Map(current.map((participant) => [participant.id, participant]))

          signals.forEach((signal) => {
            const existing = byId.get(signal.id)
            byId.set(signal.id, {
              id: signal.id,
              name: signal.name || existing?.name || 'Student',
              initials: signal.initials || existing?.initials || 'ST',
              status: 'online',
              hand: Boolean(signal.handRaised),
            })
          })

          const next = [...byId.values()]
          return JSON.stringify(next) === JSON.stringify(current) ? current : next
        })
      }

      if (Array.isArray(state?.questions)) {
        setQuestions((current) => {
          const seeded = current.filter((question) => !question.userId)
          const openLive = state.questions
            .filter((question) => !question.answered)
            .map((question) => ({
              id: question.id,
              name: question.name || 'Student',
              question: question.text,
              time: question.time || 'just now',
              userId: question.userId,
            }))
          const next = [...seeded, ...openLive]
          return JSON.stringify(next) === JSON.stringify(current) ? current : next
        })
      }
    })
  }, [item.id])

  const activeResource = resources.find((resource) => resource.id === activeId) || initialResource
  const page = activeResource ? positions[activeResource.id] || 1 : 1

  const activeBoard = boards.find((board) => board.id === activeBoardId) || boards[0]
  const currentAnnotationKey = annotationKey(mode, activeResource?.id || 'none', page, activeBoardId)
  const currentStrokes = annotations[currentAnnotationKey] || []
  const availableLibraryResources = libraryResources.filter(
    (resource) => !resources.some((deskResource) => deskResource.id === resource.id),
  )

  useEffect(() => {
    if (mode === 'resource' && !activeResource) return

    const entry =
      mode === 'whiteboard'
        ? {
            id: 'trace-' + Date.now(),
            kind: 'whiteboard',
            boardId: activeBoardId,
            boardName: activeBoard?.name || 'Whiteboard',
            atSeconds: elapsed,
          }
        : mode === 'resource'
          ? {
              id: 'trace-' + Date.now(),
              kind: 'resource',
              resourceId: activeResource.id,
              resourceName: activeResource.name,
              resourceKind: activeResource.kind,
              page,
              atSeconds: elapsed,
            }
          : {
              id: 'trace-' + Date.now(),
              kind: 'screen',
              atSeconds: elapsed,
            }

    setTeachingTrace((current) => {
      const previous = current[current.length - 1]
      const same =
        previous &&
        previous.kind === entry.kind &&
        (entry.kind === 'whiteboard'
          ? previous.boardId === entry.boardId
          : entry.kind === 'resource'
            ? previous.resourceId === entry.resourceId && previous.page === entry.page
            : true)

      return same ? current : [...current, entry]
    })
  }, [mode, activeResource?.id, activeResource?.name, activeResource?.kind, page, activeBoardId, activeBoard?.name])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      publishLiveRoomState(item.id, {
        status: 'live',
        mode,
        resource: activeResource
          ? {
              id: activeResource.id,
              name: activeResource.name,
              kind: activeResource.kind,
              total: activeResource.total,
            }
          : null,
        page,
        board: mode === 'whiteboard'
          ? { id: activeBoardId, name: activeBoard?.name || 'Whiteboard' }
          : null,
        annotations: currentStrokes,
      })
    }, 45)

    return () => window.clearTimeout(timer)
  }, [item.id, mode, activeResource?.id, activeResource?.name, activeResource?.kind, activeResource?.total, page, activeBoardId, activeBoard?.name, currentStrokes])

  function addStroke(stroke) {
    setAnnotations((current) => ({
      ...current,
      [currentAnnotationKey]: [...(current[currentAnnotationKey] || []), stroke],
    }))
    setRedoAnnotations((current) => ({ ...current, [currentAnnotationKey]: [] }))
  }

  function updateStroke(strokeId, point) {
    setAnnotations((current) => ({
      ...current,
      [currentAnnotationKey]: (current[currentAnnotationKey] || []).map((stroke) =>
        stroke.id === strokeId ? { ...stroke, points: [...stroke.points, point] } : stroke,
      ),
    }))
  }

  function eraseAt(point) {
    const threshold = 42
    setAnnotations((current) => {
      const strokes = current[currentAnnotationKey] || []
      let closestId = ''
      let closestDistance = Infinity

      strokes.forEach((stroke) => {
        stroke.points.forEach((strokePoint) => {
          const distance = Math.hypot(strokePoint.x - point.x, strokePoint.y - point.y)
          if (distance < closestDistance) {
            closestDistance = distance
            closestId = stroke.id
          }
        })
      })

      if (!closestId || closestDistance > threshold) return current

      return {
        ...current,
        [currentAnnotationKey]: strokes.filter((stroke) => stroke.id !== closestId),
      }
    })
  }

  function undoCurrentAnnotation() {
    const strokes = annotations[currentAnnotationKey] || []
    if (!strokes.length) return
    const removed = strokes[strokes.length - 1]
    setAnnotations((current) => ({
      ...current,
      [currentAnnotationKey]: (current[currentAnnotationKey] || []).slice(0, -1),
    }))
    setRedoAnnotations((current) => ({
      ...current,
      [currentAnnotationKey]: [...(current[currentAnnotationKey] || []), removed],
    }))
  }

  function redoCurrentAnnotation() {
    const redo = redoAnnotations[currentAnnotationKey] || []
    if (!redo.length) return
    const restored = redo[redo.length - 1]
    setRedoAnnotations((current) => ({
      ...current,
      [currentAnnotationKey]: (current[currentAnnotationKey] || []).slice(0, -1),
    }))
    setAnnotations((current) => ({
      ...current,
      [currentAnnotationKey]: [...(current[currentAnnotationKey] || []), restored],
    }))
  }

  function clearCurrentAnnotations() {
    const strokes = annotations[currentAnnotationKey] || []
    if (!strokes.length) return
    setRedoAnnotations((current) => ({ ...current, [currentAnnotationKey]: [...strokes] }))
    setAnnotations((current) => ({ ...current, [currentAnnotationKey]: [] }))
  }

  function addLibraryResource(resource) {
    const liveResource = libraryToLiveResource(resource)
    setResources((current) => [...current, liveResource])
    setPositions((current) => ({ ...current, [liveResource.id]: liveResource.position }))
    setResourceModalOpen(false)
    selectResource(liveResource.id)
  }

  function selectResource(resourceId) {
    setActiveId(resourceId)
    setMode('resource')
    setUsedIds((current) => new Set([...current, resourceId]))
  }

  function openWhiteboard(boardId = activeBoardId) {
    setActiveBoardId(boardId)
    setMode('whiteboard')
  }

  function addWhiteboard() {
    const number = boards.length + 1
    const board = {
      id: 'board-' + Date.now(),
      name: 'Whiteboard ' + number,
    }
    setBoards((current) => [...current, board])
    setActiveBoardId(board.id)
    setMode('whiteboard')
  }

  function changePage(delta) {
    if (!activeResource) return
    setPositions((current) => {
      const next = Math.min(Math.max((current[activeResource.id] || 1) + delta, 1), activeResource.total)
      return { ...current, [activeResource.id]: next }
    })
  }

  function lowerHand(participantId) {
    setParticipants((current) =>
      current.map((participant) =>
        participant.id === participantId ? { ...participant, hand: false } : participant,
      ),
    )
    const room = getLiveRoomState?.(item.id)
    if (room?.participantSignals?.[participantId]) {
      publishLiveRoomState(item.id, {
        participantSignals: {
          ...room.participantSignals,
          [participantId]: {
            ...room.participantSignals[participantId],
            handRaised: false,
          },
        },
      })
    }
  }

  function answerQuestion(questionId) {
    const question = questions.find((item) => item.id === questionId)
    setQuestions((current) => current.filter((item) => item.id !== questionId))
    setAnsweredCount((count) => count + 1)
    if (question?.userId) resolveLiveQuestion(item.id, questionId)
  }

  function endSession() {
    const resourceArtifacts = []
    const seenResourcePages = new Set()

    teachingTrace.forEach((entry) => {
      if (entry.kind !== 'resource') return
      const key = entry.resourceId + ':' + (entry.page || 1)
      if (seenResourcePages.has(key)) return
      seenResourcePages.add(key)
      resourceArtifacts.push({
        resourceId: entry.resourceId,
        resourceName: entry.resourceName,
        resourceKind: entry.resourceKind,
        page: entry.page || 1,
        contextSnapshot: buildTeachingContextSnapshot(
          resources.find((resource) => resource.id === entry.resourceId) || {
            id: entry.resourceId,
            name: entry.resourceName,
            kind: entry.resourceKind,
          },
          entry.page || 1,
        ),
        strokes: annotations[key] || [],
      })
    })

    const usedBoardIds = new Set(
      teachingTrace.filter((entry) => entry.kind === 'whiteboard').map((entry) => entry.boardId),
    )
    const whiteboards = boards
      .map((board) => ({
        ...board,
        strokes: annotations['whiteboard:' + board.id] || [],
      }))
      .filter((board) => usedBoardIds.has(board.id) || board.strokes.length)

    const completedSession = {
      id: 'session-' + Date.now(),
      classId: item.id,
      memoryVersion: 2,
      topic: item.nextClass?.topic || item.nextTopic || item.subject || 'Class session',
      teacherName: session?.name || 'Teacher',
      endedAt: new Date().toISOString(),
      durationSeconds: elapsed,
      participantCount: participants.length,
      totalStudents: item.students,
      resourcesUsed: usedIds.size,
      usedResourceIds: [...usedIds],
      lastResourceId: mode === 'resource' ? activeResource?.id || null : mode,
      lastResourceName:
        mode === 'whiteboard'
          ? activeBoard?.name || 'Whiteboard'
          : mode === 'screen'
            ? 'Screen Share'
            : activeResource?.name || 'Class resource',
      lastPosition: mode === 'resource' && activeResource?.total > 1 ? page : null,
      resourcePositions: positions,
      annotationCount: Object.values(annotations).reduce((total, strokes) => total + strokes.length, 0),
      teachingTrace,
      resourceArtifacts,
      whiteboards,
    }

    saveClassSession(completedSession)
    endLiveRoom(item.id)
    endTeachingSession(getAuthSession()?.userId, item.id)

    navigate('/classes/' + item.id + '/live/summary', {
      replace: true,
      state: completedSession,
    })
  }

  return (
    <div className="live-room-enter flex h-screen overflow-hidden bg-[#0B1220]">
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <LiveTopBar
          item={item}
          elapsed={elapsed}
          participantCount={participants.length}
          totalStudents={item.students}
          connectionState={connectionState}
          onEnd={() => setEndOpen(true)}
        />

        <div className="grid min-h-0 flex-1 overflow-hidden grid-cols-1 lg:grid-cols-[220px_minmax(0,1fr)] xl:grid-cols-[220px_minmax(0,1fr)_276px]">
        <DeskRail
          resources={resources}
          positions={positions}
          activeId={activeId}
          onSelect={selectResource}
          boards={boards}
          activeBoardId={activeBoardId}
          onWhiteboard={openWhiteboard}
          onAddWhiteboard={addWhiteboard}
          onAddResource={() => setResourceModalOpen(true)}
          mode={mode}
        />

        <main className="flex min-h-0 min-w-0 flex-col overflow-hidden bg-[#E9EEF5] pb-[74px]">
          <PresenterToolbar
            mode={mode}
            resource={activeResource}
            page={page}
            onPrevious={() => changePage(-1)}
            onNext={() => changePage(1)}
            activeTool={activeTool}
            onToolChange={setActiveTool}
            onUndo={undoCurrentAnnotation}
            onRedo={redoCurrentAnnotation}
            onClear={clearCurrentAnnotations}
            canUndo={currentStrokes.length > 0}
            canRedo={(redoAnnotations[currentAnnotationKey] || []).length > 0}
          />

          {connectionState !== 'stable' ? (
            <div
              role="status"
              className="live-status-pop mx-3 mt-3 flex shrink-0 items-center gap-2.5 rounded-[9px] border border-attention/25 bg-attention-soft px-3 py-2.5 text-[12px] font-medium text-[#7A4A05]"
            >
              <Wifi size={15} strokeWidth={1.8} className="shrink-0 text-attention" aria-hidden="true" />
              <span>
                {connectionState === 'reconnecting'
                  ? 'Reconnecting · your stage and annotations are preserved'
                  : 'Weak network · prioritizing audio and the teaching stage'}
              </span>
            </div>
          ) : null}

          <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-auto p-4 sm:p-6">
            {mode !== 'screen' ? (
              <AnnotationLayer
                tool={activeTool}
                strokes={currentStrokes}
                onAddStroke={addStroke}
                onUpdateStroke={updateStroke}
                onEraseAt={eraseAt}
              />
            ) : null}

            <div
              key={mode + ':' + (activeResource?.id || 'none') + ':' + page}
              className="live-stage-swap flex min-h-full w-full items-center justify-center"
            >
              {mode === 'whiteboard' ? (
                <WhiteboardStage name={activeBoard?.name || 'Whiteboard'} />
              ) : mode === 'screen' ? (
                <ScreenShareStage />
              ) : activeResource?.kind === 'slides' ? (
                <SlidesStage resource={activeResource} page={page} />
              ) : activeResource?.kind === 'image' ? (
                <ImageStage resource={activeResource} />
              ) : activeResource?.kind === 'link' ? (
                <LinkStage resource={activeResource} />
              ) : (
                <PdfStage resource={activeResource} page={page} />
              )}
            </div>
          </div>
        </main>

        <ParticipantRail
          tab={railTab}
          setTab={setRailTab}
          participants={participants}
          questions={questions}
          answeredCount={answeredCount}
          onLowerHand={lowerHand}
          onAnswerQuestion={answerQuestion}
        />
        </div>
      </div>

      <ControlDock
        micOn={micOn}
        camOn={camOn}
        mode={mode}
        onMic={() => setMicOn((value) => !value)}
        onCam={() => setCamOn((value) => !value)}
        onPresent={() => setMode('resource')}
        onWhiteboard={() => openWhiteboard()}
        onScreen={() => setMode('screen')}
      />

      <AddResourceModal
        open={resourceModalOpen}
        available={availableLibraryResources}
        onClose={() => setResourceModalOpen(false)}
        onAdd={addLibraryResource}
      />

      <EndClassModal
        open={endOpen}
        elapsed={elapsed}
        resourcesUsed={usedIds.size}
        participantCount={participants.length}
        onCancel={() => setEndOpen(false)}
        onEnd={endSession}
      />
    </div>
  )
}

export default LiveTeachingPage
