import BoardSessionDock from '../components/BoardSessionDock'
import { BOARD_MAX_ZOOM, fitBoardDocumentViewport } from '../lib/presentationViewport'
import '../styles/LiveTeaching.css'
import { createPortal } from 'react-dom'
import { boardContactTool, boardPalmEraserRadius, smoothBoardInkPoints } from '../lib/inkStroke'
import { memo, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { appendViewportSnapshot, buildViewportUpdates, currentMaterialVisit } from '../lib/viewportHistory'
import {
  BookOpen,
  PanelLeft,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eraser,
  FileText,
  Hand,
  Highlighter,
  Image as ImageIcon,
  Keyboard,
  Link2,
  Laptop,
  Maximize2,
  Mic,
  MicOff,
  Minus,
  MousePointer2,
  MoreHorizontal,
  Pencil,
  Plus,
  Presentation,
  Redo2,
  Trash2,
  Undo2,
  UsersRound,
  Video,
  VideoOff,
  Wifi,
} from 'lucide-react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { classOverviewData } from '../data/classOverview'
import { libraryData } from '../data/libraryData'
import { getLibraryResources } from '../lib/localLibrary'
import {
  clearClassMemoryDraft,
  getClassMemoryDraft,
  getLatestClassSession,
  saveClassMemoryDraft,
  saveClassSession,
} from '../lib/localSessions'
import { getPreferences } from '../lib/localSettings'
import { getAuthSession } from '../lib/localAuth'
import { endTeachingSession, getTeachingAccess, recordTeachingSessionStarted } from '../lib/localTeachingAccess'
import {
  endLiveRoom,
  getLiveRoomState,
  publishLiveRoomState,
  resolveLiveQuestion,
  subscribeToLiveRoomState,
} from '../lib/localLiveRoom'
import { resolveClassWorkspace } from '../lib/classWorkspace'
import { hydrateClassResources } from '../lib/classResourcesApi'
import { mergeLiveResourceMetadata } from '../lib/liveResourceMetadata'
import { createAsyncWriteQueue } from '../lib/asyncWriteQueue'
import { retryTeachingSaves } from '../lib/teachingSaveRetry'
import { createTeachingStageRevisionGuard } from '../lib/teachingStageRevision'
import { createAnnotationRevisionGuard } from '../lib/annotationRevision'
import {
  WHITEBOARD_BACKGROUNDS,
  normalizeWhiteboardBackground,
  whiteboardBackgroundStyle,
  isDarkWhiteboardBackground,
} from '../lib/whiteboardBackground'
import {
  downloadTeachingRecoveryCopy,
  listTeachingRecoveryCopies,
  saveTeachingRecoveryCopy,
} from '../lib/teachingConflictRecovery'
import { TeachingConflictRecoveryPanel } from '../components/TeachingConflictRecoveryPanel'
import EndTeachingSessionDialog from '../components/EndTeachingSessionDialog'
import TeachingSaveIndicator from '../components/TeachingSaveIndicator'
import { buildTeachingContextSnapshot, isResourceEligibleForClassMemory, resolveTeachingMomentStrokes } from '../lib/classMemoryContext'
import { TeachingContextSurface } from '../components/TeachingContextSurface'
import TeachingSurfaceSwitcher from '../components/TeachingSurfaceSwitcher'
import WhiteboardBackgroundPicker from '../components/WhiteboardBackgroundPicker'
import { TeachingPopoverPanel, useTeachingPopover } from '../components/TeachingPopover'
import { ResourceDocumentSurface } from '../components/ResourceDocumentSurface'
import { PresentationWorkspace, PresentationInkFrameContext, fitPresentationViewportToWidth, normalizePresentationViewport, presentationContentWidth, presentationFitPageWidth } from '../components/PresentationWorkspace'
import { presentationWritingPoint } from '../lib/presentationViewport'
import { getOrCreateLiveAudioMesh, destroyLiveAudioMesh } from '../lib/liveAudioMesh'
import { getTeachingMode, isClassroomTeaching, normalizeTeachingMode } from '../lib/teachingSessionMode'
import { resolveTeachingShortcut, TEACHING_SHORTCUT_GUIDE } from '../lib/teachingKeyboardShortcuts'
import { matchingTeachingCheckpoint, mergeRecoveredAnnotations, checkpointAnnotationTargets } from '../lib/teachingRecovery'
import { HIGHLIGHT_COLORS, PEN_COLORS, BOARD_PEN_COLORS, STROKE_SIZES, annotationStrokeStyle } from '../lib/annotationStyles'
import { appendInkDraftSamples, snapshotInkDraft, inkStrokePath, sanitizeInkPoints, canStartInkPointer, shouldCommitInkStroke, isPalmContactNearPen } from '../lib/inkStroke'
import { editableAnnotationStrokes, retainedAnnotationStrokes } from '../lib/annotationEditing'
import { PRECISE_ERASER_RADIUS, MIN_ERASER_RADIUS, MAX_ERASER_RADIUS, BOARD_MAX_ERASER_RADIUS, normalizeEraserRadius, createInkEraserGesture } from '../lib/annotationEraser'
import {
  appendServerTeachingMoment,
  createServerWhiteboard,
  endServerTeachingSession,
  fetchActiveTeachingSession,
  fetchServerAnnotations,
  fetchServerTeachingMoments,
  fetchSessionWhiteboards,
  patchTeachingStage,
  teachingMomentSeconds,
  saveServerAnnotations,
  updateServerWhiteboardBackground,
} from '../lib/teachingApi'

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
  const safeSeconds = Math.max(0, Math.floor(seconds || 0))
  const hours = Math.floor(safeSeconds / 3600)
  const minutes = Math.floor((safeSeconds % 3600) / 60)
  const remaining = safeSeconds % 60
  if (hours > 0) {
    return (
      String(hours).padStart(2, '0') +
      ':' +
      String(minutes).padStart(2, '0') +
      ':' +
      String(remaining).padStart(2, '0')
    )
  }
  return String(minutes).padStart(2, '0') + ':' + String(remaining).padStart(2, '0')
}

export function buildResourceList(source, serverBacked = false) {
  if (!source.length) {
    if (serverBacked) return []
    return [
      { id: 'notes', name: 'Class Notes.pdf', kind: 'pdf', position: 1, total: 24 },
      { id: 'slides', name: 'Teaching Slides.pptx', kind: 'slides', position: 1, total: 18 },
    ]
  }

  return source.map((resource) => {
    const kind =
      resource.type === 'slides'
        ? 'slides'
        : resource.type === 'image'
          ? 'image'
          : resource.type === 'link'
            ? 'link'
            : 'pdf'
    const demoPosition =
      resource.id === 'normalization-slides' || resource.id === 'dbms-notes' ? 14 : 1
    const demoTotal =
      resource.id === 'normalization-slides'
        ? 28
        : resource.id === 'dbms-notes'
          ? 42
          : 1
    const knownTotal = Math.max(Number(resource.total || resource.pageCount || 0), 0)

    return {
      ...resource,
      kind,
      position: Number(resource.position || (resource.serverBacked || serverBacked ? 1 : demoPosition)),
      total: knownTotal || (resource.serverBacked || serverBacked ? 1 : demoTotal),
    }
  })
}

function buildResources(item) {
  const source = item.resources?.length ? item.resources : classOverviewData[item.id]?.resources || []
  return buildResourceList(source, Boolean(item.serverBacked))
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
    visibility: resource.visibility || 'present-only',
    access: resource.access || 'present-only',
    version: resource.version || null,
    updatedAt: resource.updatedAt || null,
    downloadUrl: resource.downloadUrl || null,
    versionUrls: resource.versionUrls || null,
  }
}

function isServerUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    String(value || ''),
  )
}

// Keep the idle annotation dependency stable across timer renders. A fresh
// [] on every second used to trigger unnecessary stage PATCH requests.
const EMPTY_STROKES = Object.freeze([])

function annotationKey(mode, resourceId, page, boardId = 'board-1') {
  if (mode === 'whiteboard') return 'whiteboard:' + boardId
  if (mode === 'screen') return 'screen'
  return resourceId + ':' + page
}

// This group must not repaint when the class timer or save status ticks.
// Avoid motion/transitions here: stable controls should remain visually still.
const InPersonStageControls = memo(function InPersonStageControls({
  materialsOpen,
  materialsCount = 0,
  onToggleMaterials,
  onPresent,
  onWhiteboard,
  onShowShortcuts,
  stageMode,
  navigationDisabled = false,
}) {
  return (
    <div className="teaching-switches hidden lg:flex" role="group" aria-label="Teaching workspace">
      <button
        type="button"
        onClick={onToggleMaterials}
        aria-pressed={materialsOpen}
        aria-expanded={materialsOpen}
        aria-controls="teaching-materials-sidebar"
        title={materialsOpen ? 'Hide lesson materials' : 'Browse lesson materials and whiteboards'}
        className={'focus-ring inline-flex h-8 items-center gap-1.5 rounded-[7px] px-2.5 text-[12px] font-semibold ' +
          (materialsOpen ? 'border border-[#D2DFFF] bg-white text-brand shadow-[0_1px_3px_rgba(16,24,40,0.06)]' : 'text-[#475467] hover:bg-white')}
      >
        <PanelLeft size={15} aria-hidden="true" /> Materials
        {materialsCount > 0 ? <span className="rounded-full bg-white px-1.5 text-[11px] text-brand">{materialsCount}</span> : null}
      </button>
      <button
        type="button"
        onClick={onPresent}
        disabled={navigationDisabled || !materialsCount}
        aria-pressed={stageMode === 'resource'}
        className={'focus-ring inline-flex h-8 items-center gap-1.5 rounded-[7px] px-2.5 text-[12px] font-semibold ' +
          (stageMode === 'resource' ? 'bg-brand text-white' : 'text-[#475467] hover:bg-white')}
      >
        <Presentation size={15} aria-hidden="true" /> Present
      </button>
      <button
        type="button"
        onClick={onWhiteboard}
        disabled={navigationDisabled}
        aria-pressed={stageMode === 'whiteboard'}
        className={'focus-ring inline-flex h-8 items-center gap-1.5 rounded-[7px] px-2.5 text-[12px] font-semibold ' +
          (stageMode === 'whiteboard' ? 'bg-brand text-white' : 'text-[#475467] hover:bg-white')}
      >
        <FileText size={15} aria-hidden="true" /> Board
      </button>
      <button
        type="button"
        onClick={onShowShortcuts}
        title="Keyboard shortcuts (press ?)"
        aria-label="Show keyboard shortcuts"
        className="focus-ring inline-flex h-8 items-center gap-1.5 rounded-[7px] px-2.5 text-[12px] font-semibold text-[#475467] hover:bg-white"
      >
        <Keyboard size={15} aria-hidden="true" />
        <span className="hidden 2xl:inline">Shortcuts</span>
      </button>
    </div>
  )
})

export function ShortcutsHelpModal({ open, onClose }) {
  const closeButtonRef = useRef(null)
  const previousFocusRef = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    // The modal is opened both from the toolbar and with '?'. Restore the
    // initiating control when help closes, rather than leaving focus on the stage.
    previousFocusRef.current = document.activeElement
    closeButtonRef.current?.focus()
    return () => {
      if (previousFocusRef.current?.isConnected) previousFocusRef.current.focus()
      previousFocusRef.current = null
    }
  }, [open])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-[85] grid place-items-center bg-black/60 px-4">
      <div role="dialog" aria-modal="true" aria-labelledby="classroom-shortcuts-title"
        onKeyDown={(event) => {
          // Close is deliberately the sole focusable control in this help dialog.
          // Tab and Shift+Tab must not reach live stage actions underneath.
          if (event.key === 'Tab') {
            event.preventDefault()
            closeButtonRef.current?.focus()
          }
        }}
        className="teaching-help max-h-[90dvh] w-full max-w-[500px] overflow-y-auto rounded-[14px] bg-white p-5 shadow-panel">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 id="classroom-shortcuts-title" className="text-[18px] font-semibold text-ink">Classroom shortcuts</h2>
          </div>
          <button type="button" ref={closeButtonRef} onClick={onClose}
            className="focus-ring rounded-[8px] border border-line px-3 py-2 text-[12px] font-semibold text-[#42516A] hover:bg-subtle"
            aria-label="Close keyboard shortcuts">Close</button>
        </div>
        <dl className="mt-4 divide-y divide-line">
          {TEACHING_SHORTCUT_GUIDE.map(({ keys, label }) => (
            <div key={keys} className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-[12px] text-[#34415B]">{label}</dt>
              <dd className="shrink-0 rounded-[6px] border border-line bg-[#F8FAFC] px-2 py-1 font-mono text-[11px] font-semibold text-[#34415B]">{keys}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-[11px] leading-5 text-muted">
          Shortcuts pause while typing, reading an image or using a dialog.
        </p>
      </div>
    </div>
  )
}

export function LiveTopBar({
  item,
  elapsed,
  participantCount,
  followEnabled,
  onToggleFollow,
  totalStudents,
  connectionState,
  teachingMode,
  memorySaveState,
  onEnd,
  canEnd = true,
  materialsOpen = true,
  materialsCount = 0,
  onToggleMaterials,
  onFocus,
  focusButtonRef,
  onPresent,
  onWhiteboard,
  onShowShortcuts,
  stageMode,
  navigationDisabled = false,
  endLabel = 'End class',
}) {
  const classroom = isClassroomTeaching(teachingMode)
  const modeMeta = getTeachingMode(teachingMode)
  const connection = classroom
    ? null
    : {
        degraded: { label: 'Weak network', dot: 'text-attention', shell: 'bg-attention-soft text-attention-strong' },
        reconnecting: { label: 'Reconnecting', dot: 'text-attention', shell: 'bg-attention-soft text-attention-strong' },
      }[connectionState]

  return (
    <header className="teaching-bar border-b border-[#E4E9F1] bg-white px-4 text-ink">
      <div className="min-w-0">
        <h1 className="truncate" title={item.name}>{item.name}</h1>
        <p className="teaching-subject truncate">
          {classroom ? 'In class' : modeMeta.shortLabel}
          {item.subject && item.subject !== 'No subject selected' ? ' · ' + item.subject : ''}
        </p>
      </div>

      <div className="teaching-actions">
        {classroom ? (
          <>
            <InPersonStageControls
              materialsOpen={materialsOpen}
              materialsCount={materialsCount}
              onToggleMaterials={onToggleMaterials}
              onPresent={onPresent}
              onWhiteboard={onWhiteboard}
              onShowShortcuts={onShowShortcuts}
              stageMode={stageMode}
              navigationDisabled={navigationDisabled}
            />
            <button type="button" ref={focusButtonRef} onClick={onFocus}
              aria-label="Enter presentation focus"
              className="teaching-full"
              title="Full screen (Esc to return)">
              <Maximize2 size={16} aria-hidden="true" /> <span className="hidden xl:inline">Full screen</span>
            </button>
          </>
        ) : null}
        <button type="button" role="switch" aria-label="Allow students to follow this lesson"
          title="Allow students to follow this lesson" aria-checked={followEnabled}
          disabled={!canEnd} onClick={onToggleFollow}
          className={'focus-ring inline-flex items-center gap-1.5 rounded-lg px-2 text-xs font-semibold ' +
            (followEnabled ? 'bg-brand-soft text-brand' : 'text-muted hover:bg-subtle')}>
          <UsersRound size={16} aria-hidden="true" />
          <span className="hidden lg:inline">Student following</span>
          <span>{followEnabled ? 'On' : 'Off'}</span>
        </button>
        {connection ? (
          <span className={'live-status-pop hidden items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[12px] font-medium sm:inline-flex ' + connection.shell}>
            <Wifi size={13} strokeWidth={1.9} className={connection.dot} aria-hidden="true" />
            {connection.label}
          </span>
        ) : null}

        {memorySaveState === 'board-ephemeral'
          ? <span role="status" aria-label="Board ink not saved"
              className="inline-flex shrink-0 rounded-full bg-attention-soft px-2 py-1 text-[11px] font-semibold text-attention-strong">
              Not saved
            </span>
          : <TeachingSaveIndicator state={memorySaveState} />}

        {!classroom ? (
          <span className="hidden items-center gap-1.5 rounded-full bg-subtle px-2.5 py-1.5 text-[12px] font-medium text-muted sm:inline-flex">
            <UsersRound size={13.5} strokeWidth={1.9} aria-hidden="true" />
            {participantCount + ' / ' + Math.max(totalStudents || participantCount, participantCount)}
          </span>
        ) : null}

        <span className="teaching-time" role="timer" aria-label="Elapsed time">
          {formatDuration(elapsed)}
        </span>

        <button
          type="button"
          onClick={onEnd}
          disabled={!canEnd}
          title={canEnd ? 'End class' : 'Wait until the classroom recovery finishes'}
          className="teaching-end bg-danger-strong text-white hover:bg-[#b42318] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {endLabel}
        </button>
      </div>
    </header>
  )
}

export function DeskRail({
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
  navigationDisabled = false,
  allowAddResources = true,
  emptyResourceMessage = 'No materials in this lesson.',
}) {
  const resourceCount = resources.length
  const boardCount = boards.length

  return (
    <aside
      id="teaching-materials-sidebar"
      aria-label="Lesson materials and whiteboards"
      className="hidden h-full min-h-0 flex-col border-r border-[#E3E9F3] bg-[#F8FAFD] text-ink lg:flex"
    >
      <h2 className="sr-only">Lesson content</h2>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-5 pt-3">
        <section aria-labelledby="teaching-desk-material-heading">
          <div className="mb-2 flex min-w-0 items-center gap-2 px-2">
            <h3 id="teaching-desk-material-heading"
              className="min-w-0 text-[11px] font-semibold uppercase tracking-[0.075em] text-[#66758C]">
              Materials
            </h3>
            <span className="rounded-[6px] bg-[#E9EDF5] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-[#526077]">
              {resourceCount}
            </span>
            {allowAddResources && <button
              type="button"
              onClick={onAddResource}
              disabled={navigationDisabled}
              title="Add lesson material"
              aria-label="Add lesson material"
              className="focus-ring ml-auto inline-flex min-h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-[7px] px-2 text-[11px] font-semibold text-brand hover:bg-brand-soft disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Plus size={13} strokeWidth={2} aria-hidden="true" />
              Add
            </button>}
          </div>

          {resourceCount === 0 ? (
            <div className="px-2 pb-3">
              <p className="text-[12px] font-medium leading-5 text-muted">
                {emptyResourceMessage}
              </p>
            </div>
          ) : (
            <div className="space-y-0.5" role="group" aria-label="Lesson materials">
              {resources.map((resource) => {
                const active = mode === 'resource' && activeId === resource.id
                const fullName = String(resource.name || 'Untitled material')
                const displayName = fullName
                  .replace(/_/g, ' ')
                  .replace(/\.(pdf|pptx?|jpe?g|png|webp)$/i, '')
                  .trim() || fullName
                const kindLabel = resource.kind === 'slides' ? 'Slides'
                  : resource.kind === 'image' ? 'Image'
                    : resource.kind === 'link' ? 'Link' : 'PDF'
                const position = positions[resource.id] || resource.position || 1
                return (
                  <button
                    key={resource.id}
                    type="button"
                    onClick={() => onSelect(resource.id)}
                    disabled={navigationDisabled}
                    aria-pressed={active}
                    title={fullName}
                    className={'focus-ring group relative flex min-h-[58px] w-full items-center gap-2.5 rounded-[9px] px-2.5 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 ' +
                      (active ? 'bg-[#E8F0FF]' : 'hover:bg-[#EFF3F9]')}
                  >
                    {active ? (
                      <span className="absolute bottom-2 left-0 top-2 w-[3px] rounded-full bg-brand" aria-hidden="true" />
                    ) : null}
                    <span className={'grid h-8 w-8 shrink-0 place-items-center rounded-[8px] ' +
                      (active ? 'bg-white text-brand' : 'bg-[#EEF2F8] text-[#4C678F]')}>
                      {resource.kind === 'slides' ? (
                        <Presentation size={16} strokeWidth={1.8} aria-hidden="true" />
                      ) : resource.kind === 'image' ? (
                        <ImageIcon size={16} strokeWidth={1.8} aria-hidden="true" />
                      ) : resource.kind === 'link' ? (
                        <Link2 size={16} strokeWidth={1.8} aria-hidden="true" />
                      ) : (
                        <FileText size={16} strokeWidth={1.8} aria-hidden="true" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={'block line-clamp-2 break-words text-[13px] font-semibold leading-[1.4] ' +
                        (active ? 'text-[#174AB5]' : 'text-[#25344C]')}>
                        {displayName}
                      </span>
                      <span className="mt-0.5 block text-[12px] leading-4 text-muted">
                        {kindLabel}
                        {resource.visibility === 'present-only' ? ' · Present only' : resource.visibility === 'class-visible' ? ' · Shared with class' : ''}
                        {resource.total > 1 ? ' · ' + position + '/' + resource.total : ''}
                      </span>
                      {!isResourceEligibleForClassMemory(resource) ? (
                        <span className="mt-0.5 block text-[10px] font-semibold text-attention-strong">
                          Not saved to Class Memory
                        </span>
                      ) : null}
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </section>

        <div className="mx-2 my-4 border-t border-[#E6EBF3]" role="separator" />

        <section aria-labelledby="teaching-desk-board-heading">
          <div className="mb-2 flex min-w-0 items-center gap-2 px-2">
            <h3 id="teaching-desk-board-heading"
              className="min-w-0 text-[11px] font-semibold uppercase tracking-[0.075em] text-[#66758C]">
              Whiteboards
            </h3>
            <span className="rounded-[6px] bg-[#E9EDF5] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-[#526077]">
              {boardCount}
            </span>
            <button
              type="button"
              onClick={onAddWhiteboard}
              disabled={navigationDisabled}
              title="Create a whiteboard sheet"
              aria-label="Create a whiteboard sheet"
              className="focus-ring ml-auto inline-flex min-h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-[7px] px-2 text-[11px] font-semibold text-brand hover:bg-brand-soft disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Plus size={13} strokeWidth={2} aria-hidden="true" />
              New
            </button>
          </div>

          {boardCount === 0 ? (
            <p className="mx-1 rounded-[9px] bg-white px-3 py-3 text-[12px] text-muted">
              No whiteboards yet.
            </p>
          ) : (
            <div className="space-y-0.5" role="group" aria-label="Whiteboard sheets">
              {boards.map((board, boardIndex) => {
                const active = mode === 'whiteboard' && activeBoardId === board.id
                const name = board.name || 'Whiteboard ' + (boardIndex + 1)
                const dark = isDarkWhiteboardBackground(board.backgroundStyle || 'grid')
                return (
                  <button
                    key={board.id}
                    type="button"
                    onClick={() => onWhiteboard(board.id)}
                    disabled={navigationDisabled}
                    aria-pressed={active}
                    title={name}
                    className={'focus-ring group relative flex min-h-[54px] w-full items-center gap-2.5 rounded-[9px] px-2.5 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 ' +
                      (active ? 'bg-[#E8F0FF]' : 'hover:bg-[#EFF3F9]')}
                  >
                    {active ? (
                      <span className="absolute bottom-2 left-0 top-2 w-[3px] rounded-full bg-brand" aria-hidden="true" />
                    ) : null}
                    <span
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-[8px] border border-black/10"
                      style={whiteboardBackgroundStyle(board.backgroundStyle || 'grid')}
                      aria-hidden="true"
                    >
                      <Pencil size={15} strokeWidth={1.8} className={dark ? 'text-white' : 'text-[#42516A]'} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={'block truncate text-[13px] font-semibold ' +
                        (active ? 'text-[#174AB5]' : 'text-[#25344C]')}>
                        {name}
                      </span>
                      <span className="mt-0.5 block text-[12px] leading-4 text-muted">
                        Sheet {boardIndex + 1}
                      </span>
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </section>
      </div>
    </aside>
  )
}

function ResourceStage({
  resource,
  page,
  focusMode = false,
  workspaceOverlay,
  boardPresentation = false, onStageBounds,
  legacyStrokes,
  onDocumentInfo,
  viewport,
  panEnabled,
  onViewportChange,
  onZoomChange,
  captureTargetKey = '', captureStrokes = null, onSettledCapture = null,
}) {
  // A resource switch must not reuse the previous PDF/image aspect ratio.
  // The same PDF can even contain pages of different dimensions.
  const [documentDimensions, setDocumentDimensions] = useState(null)
  const documentKey = String(resource?.id || '') + ':' + String(page || 1)
  const aspectRatio = documentDimensions?.key === documentKey
    ? documentDimensions.ratio
    : null

  const handleInfo = useCallback((info) => {
    const ratio = Number(info?.aspectRatio)
    if (String(info?.resourceId || '') === String(resource?.id || '') && ratio > 0) {
      setDocumentDimensions((current) => current?.key === documentKey && current.ratio === ratio
        ? current
        : { key: documentKey, ratio })
    }
    onDocumentInfo?.({ ...info, documentPage: page })
  }, [resource?.id, documentKey, page, onDocumentInfo])

  return (
    <PresentationWorkspace
      focusMode={focusMode}
      boardPresentation={boardPresentation} onStageBounds={onStageBounds}
      viewport={viewport}
      panEnabled={panEnabled}
      onViewportChange={onViewportChange}
      onZoomChange={onZoomChange}
      overlay={workspaceOverlay}
      contentWidth={presentationContentWidth(aspectRatio, resource?.kind)}
      pageWidth={presentationFitPageWidth(aspectRatio, resource?.kind)}
      capturePageAspect={resource?.kind === 'link' ? null : aspectRatio}
      captureTargetKey={captureTargetKey} captureStrokes={captureStrokes} onSettledCapture={onSettledCapture}
      ariaLabel={(resource?.name || 'Class material') + ' presentation workspace'}
    >
      <TeachingContextSurface
        resource={resource}
        page={page}
        strokes={legacyStrokes}
        boardPresentation={boardPresentation} rasterZoom={viewport?.zoom}
        onDocumentInfo={handleInfo}
      />
    </PresentationWorkspace>
  )
}

function PdfStage(props) {
  return <ResourceStage {...props} />
}

function SlidesStage(props) {
  return <ResourceStage {...props} />
}

function ImageStage(props) {
  return <ResourceStage {...props} page={1} />
}

export function WhiteboardStage({ name, overlay, backgroundStyle = 'grid' }) {
  return (
    <div
      className="relative h-full min-h-0 w-full flex-1 overflow-hidden"
      style={whiteboardBackgroundStyle(backgroundStyle)}
      aria-label={name + ' drawing surface'}
    >
      <span className={'pointer-events-none absolute left-4 top-3 z-10 rounded-full px-2.5 py-1 text-[12px] font-semibold shadow-sm ' +
        (isDarkWhiteboardBackground(backgroundStyle)
          ? 'bg-white/15 text-white'
          : 'bg-white/90 text-[#475467]')}>
        {name}
      </span>
      {overlay}
    </div>
  )
}

function LinkStage(props) {
  return <ResourceStage {...props} page={1} />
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

export function AnnotationLayer({
  tool,
  color,
  width,
  opacity,
  strokes,
  space = null,
  targetKey = '',
  onAddStroke,
  onEraseCommit,
  eraserRadius = PRECISE_ERASER_RADIUS,
  boardTouch = false,
  stageActive = true,
  palmErase = false,
}) {
  const [pointer, setPointer] = useState(null)
  // Keep pointer sampling out of the parent classroom render loop. Redrawing
  // every stroke point previously stalled pointer events and produced jagged
  // straight-line handwriting, especially on quick pen gestures.
  const [preview, setPreview] = useState(null)
  const [eraserPreview, setEraserPreview] = useState(null)
  const eraserRef = useRef(null)
  const draftRef = useRef(null)
  const surfaceRef = useRef(null)
  const frameRef = useRef(null)
  const penActivityRef = useRef({ activePointerId: null, lastSeen: 0 })
  const writingFrame = useContext(PresentationInkFrameContext)

  function observePen(event, down = false) {
    if (event.pointerType !== 'pen') return
    penActivityRef.current.lastSeen = Date.now()
    if (down) penActivityRef.current.activePointerId = event.pointerId
    // Some Windows digitizers deliver the palm before the pen hover event.
    // Cancel its unfinished touch preview as soon as the pen is detected,
    // even if the pen never makes contact with the screen.
    const erasingTouch = eraserRef.current
    if (erasingTouch?.pointerType === 'touch') {
      eraserRef.current = null
      if (event.currentTarget?.hasPointerCapture?.(erasingTouch.pointerId)) {
        try { event.currentTarget.releasePointerCapture(erasingTouch.pointerId) } catch {
          // Pen input takes priority over accidental palm contact.
        }
      }
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current)
        frameRef.current = null
      }
      setEraserPreview(null)
    }
    const touch = draftRef.current
    if (touch?.pointerType === 'touch') {
      draftRef.current = null
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current)
      frameRef.current = null
      if (event.currentTarget?.hasPointerCapture?.(touch.pointerId)) {
        try {
          event.currentTarget.releasePointerCapture(touch.pointerId)
        } catch {
          // The operating system may already have dropped touch capture.
        }
      }
      setPreview(null)
    }
  }

  useEffect(() => () => {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current)
  }, [])

  useLayoutEffect(() => {
    // A tool, page, or slide frame resize discards unfinished pen/eraser
    // gestures before paint, rather than saving screen points that cross
    // from normal into fullscreen coordinates.
    // A tool or page switch discards *both* kinds of unfinished gesture.
    // Until pointerup, the eraser is preview-only: no Django write can slip
    // through during a canceled touch/palm or digitizer capture loss.
    const draft = draftRef.current
    const eraser = eraserRef.current
    draftRef.current = null
    eraserRef.current = null
    penActivityRef.current.activePointerId = null
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current)
      frameRef.current = null
    }
    const surface = surfaceRef.current
    for (const gesture of [draft, eraser]) {
      if (gesture && surface?.hasPointerCapture?.(gesture.pointerId)) {
        try { surface.releasePointerCapture(gesture.pointerId) } catch {
          // The digitizer may have released capture already.
        }
      }
    }
    if (draft) setPreview(null)
    if (eraser) setEraserPreview(null)
    setPointer(null)
  }, [tool, space, targetKey, eraserRadius, writingFrame?.viewBox, palmErase, stageActive])

  function pointFromEvent(event, rect) {
    if (!event || !rect || rect.width <= 0 || rect.height <= 0) return null
    const clientX = typeof event.clientX === 'number' ? event.clientX : null
    const clientY = typeof event.clientY === 'number' ? event.clientY : null
    if (clientX === null || clientY === null) return null

    // Reject degenerate zero coordinates dispatched on stylus release / cancel / hover loss
    if (clientX === 0 && clientY === 0 && (rect.left > 10 || rect.top > 10)) {
      return null
    }

    // Within a resource, coordinates stay anchored to the centred slide:
    // its original strokes remain at 0..1000, with negative or >1000 x
    // available for notes in the real workspace gutters.
    if (space === 'workspace-v2' && writingFrame) {
      const screenX = (clientX - rect.left) / rect.width
      const screenY = (clientY - rect.top) / rect.height
      if (screenX < -0.08 || screenX > 1.08 || screenY < -0.08 || screenY > 1.08) return null
      return presentationWritingPoint(clientX, clientY, rect, writingFrame)
    }
    const x = ((clientX - rect.left) / rect.width) * 1000
    const y = ((clientY - rect.top) / rect.height) * 1000
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null
    if (x < -80 || x > 1080 || y < -80 || y > 1080) return null

    return {
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
    }
  }

  function collectPoints(event, targetRect) {
    const rect = targetRect || event.currentTarget?.getBoundingClientRect?.() || draftRef.current?.rect
    if (!rect || rect.width <= 0 || rect.height <= 0) return []
    // Browser-provided coalesced PointerEvents retain stylus movements that
    // occurred between render frames; fall back to normal pointer events.
    const native = event.nativeEvent || event
    const coalesced = typeof native.getCoalescedEvents === 'function'
      ? native.getCoalescedEvents()
      : []
    const samples = coalesced?.length ? [...coalesced, event] : [event]
    const valid = []
    for (const sample of samples) {
      const pt = pointFromEvent(sample, rect)
      if (pt) valid.push(pt)
    }
    return valid
  }

  function schedulePreview() {
    if (frameRef.current !== null) return
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null
      const draft = draftRef.current
      setPreview(draft ? snapshotInkDraft(boardTouch ? { ...draft.stroke, points: smoothBoardInkPoints(draft.stroke.points, draft.rect, writingFrame?.viewBox) } : draft.stroke) : null)
    })
  }

  function scheduleEraserPreview() {
    if (frameRef.current !== null) return
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null
      const draft = eraserRef.current
      setEraserPreview(draft?.changed ? draft.edited : null)
      // Move the visible eraser tip with the real pointer, even while
      // crossing blank space; updates are capped to one per animation frame.
      if (draft) setPointer(draft.last)
    })
  }

  function advanceErasure(draft, points) {
    for (const point of points) {
      const result = draft.erase(draft.edited, draft.last, point, {
        radius: draft.radius, mode: space ? 'resource' : 'whiteboard',
        maxRadius: boardTouch ? BOARD_MAX_ERASER_RADIUS : MAX_ERASER_RADIUS,
      })
      if (result.changed) {
        draft.edited = result.strokes
        draft.changed = true
      }
      draft.last = point
    }
    if (points.length) scheduleEraserPreview()
  }

  function handlePointerDown(event) {
    if (!stageActive) return
    observePen(event, event.button === 0 && event.isPrimary !== false)
    // Active-pen hover/contact and an incidental palm may both be primary.
    // A physical pen gets priority over a finger contact that began first.
    if (isPalmContactNearPen(event, penActivityRef.current)) return
    // Reject secondary pointers and pen barrel/right-click actions.
    if (!canStartInkPointer(event)) return
    const contactRect = event.currentTarget.getBoundingClientRect()
    const palmRadius = boardTouch && ['pen', 'highlight', 'eraser'].includes(tool)
      ? boardPalmEraserRadius(event, contactRect, space === 'workspace-v2' ? writingFrame?.viewBox : '0 0 1000 1000')
      : null
    if (!boardContactTool(tool, palmRadius, palmErase)) return
    if (tool === 'eraser') {
      if (eraserRef.current || draftRef.current) return
      const rect = contactRect
      const pt = pointFromEvent(event, rect)
      if (!pt) return
      event.preventDefault()
      event.currentTarget.setPointerCapture?.(event.pointerId)
      const draft = {
        pointerId: event.pointerId, pointerType: event.pointerType, rect,
        last: pt, edited: strokes, changed: false, radius: palmRadius ?? eraserRadius,
        palm: palmRadius !== null,
        erase: createInkEraserGesture(),
      }
      eraserRef.current = draft
      advanceErasure(draft, [pt])
      setPointer(pt)
      return
    }
    if (tool !== 'pen' && tool !== 'highlight') return
    if (draftRef.current) return

    const rect = event.currentTarget.getBoundingClientRect()
    const firstPoint = pointFromEvent(event, rect)
    if (!firstPoint) return

    const id = 'stroke-' + Date.now() + '-' + event.pointerId
    event.preventDefault()
    event.currentTarget.setPointerCapture?.(event.pointerId)
    const captureGeometry = space === 'workspace-v2' ? writingFrame?.captureGeometry?.() : null
    const stroke = {
      id, tool, color, width, opacity,
      ...(captureGeometry ? { captureGeometry } : {}),
      ...(space ? { space } : {}),
      ...(space === 'workspace-v2' && writingFrame
        ? { workspaceAspectRatio: writingFrame.width / writingFrame.height } : {}),
      points: [firstPoint],
    }
    draftRef.current = { pointerId: event.pointerId, pointerType: event.pointerType, stroke, rect }
    setPreview(snapshotInkDraft(stroke))
  }

  function handlePointerMove(event) {
    observePen(event)
    if (isPalmContactNearPen(event, penActivityRef.current)) return
    if (tool === 'pointer') {
      const rect = event.currentTarget?.getBoundingClientRect?.()
      const pt = pointFromEvent(event, rect)
      if (pt) setPointer(pt)
      return
    }
    if (tool === 'eraser') {
      const draft = eraserRef.current
      if (draft && draft.pointerId === event.pointerId) {
        // Pointer capture can outlive physical contact on some digitizers.
        // Hover, lost button contact and non-primary events must not erase ink.
        if (event.isPrimary !== false && (event.buttons & 1) === 1) {
          advanceErasure(draft, collectPoints(event, draft.rect))
        }
      } else if (!draft) {
        const pt = pointFromEvent(event, event.currentTarget?.getBoundingClientRect?.())
        if (pt) setPointer(pt)
      }
      return
    }

    const draft = draftRef.current
    if (!draft || draft.pointerId !== event.pointerId) return
    const newPoints = collectPoints(event, draft.rect)
    if (!newPoints.length) return
    if (appendInkDraftSamples(draft.stroke.points, newPoints)) {
      schedulePreview()
    }
  }

  function stopDrawing(event) {
    if (event.pointerType === 'pen') {
      observePen(event)
      if (penActivityRef.current.activePointerId === event.pointerId) {
        penActivityRef.current.activePointerId = null
      }
    }
    const eraser = eraserRef.current
    if (eraser?.pointerId === event.pointerId) {
      if (tool === 'eraser' && stageActive && shouldCommitInkStroke(event)) {
        advanceErasure(eraser, collectPoints(event, eraser.rect))
        if (eraser.changed) onEraseCommit(eraser.edited)
      }
      eraserRef.current = null
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current)
        frameRef.current = null
      }
      setEraserPreview(null)
      if (eraser.palm) setPointer(null)
      if (event.currentTarget?.hasPointerCapture?.(event.pointerId)) {
        try { event.currentTarget.releasePointerCapture(event.pointerId) } catch {
          // Capture may already be gone.
        }
      }
      return
    }
    const draft = draftRef.current
    if (!draft || draft.pointerId !== event.pointerId) return

    const committed = shouldCommitInkStroke(event)
    const finalPoints = draft.stroke.points
    if (committed && !(event.clientX === 0 && event.clientY === 0)) {
      const endPoints = collectPoints(event, draft.rect)
      if (endPoints.length) {
        appendInkDraftSamples(finalPoints, endPoints)
      }
    }

    const stroke = {
      ...draft.stroke,
      points: sanitizeInkPoints(boardTouch ? smoothBoardInkPoints(finalPoints, draft.rect, writingFrame?.viewBox) : finalPoints, draft.stroke.space),
    }
    draftRef.current = null
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current)
      frameRef.current = null
    }
    if (event.currentTarget?.hasPointerCapture?.(event.pointerId)) {
      try {
        event.currentTarget.releasePointerCapture(event.pointerId)
      } catch {
        // Pointer capture might already be released
      }
    }
    // A pointercancel/lost capture discards the preview, never sending a
    // ghost mark to Django autosave or the next Class Memory snapshot.
    if (committed && stroke.points.length > 0) {
      onAddStroke(stroke)
    }
    setPreview(null)
  }

  // Saved and eraser-preview stroke lists are immutable. Reuse the completed
  // path elements while only the pen preview or pointer changes. A real edit,
  // undo/redo, hydration or target change supplies a different visible list.
  const visibleStrokes = tool === 'eraser' && eraserPreview ? eraserPreview : strokes
  const completedPaths = useMemo(() => visibleStrokes.map((stroke) => {
    const style = annotationStrokeStyle(stroke)
    return (
      <path
        key={stroke.id}
        d={inkStrokePath(stroke.points, stroke.space)}
        fill="none"
        stroke={style.color}
        strokeWidth={style.width}
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={style.opacity}
        vectorEffect="non-scaling-stroke"
        pointerEvents="none"
      />
    )
  }), [visibleStrokes])

  return (
    <svg
      ref={surfaceRef}
      viewBox={space === 'workspace-v2' && writingFrame ? writingFrame.viewBox : '0 0 1000 1000'}
      preserveAspectRatio="none"
      className={
        'absolute inset-0 z-20 h-full w-full touch-none select-none ' +
        (tool === 'pointer'
          ? 'cursor-default'
          : tool === 'pan'
            ? 'cursor-grab'
            : tool === 'eraser'
              ? 'cursor-cell'
              : 'cursor-crosshair')
      }
      onDragStart={event => event.preventDefault()}
      onPointerDown={handlePointerDown}
      onPointerEnter={observePen}
      onPointerMove={handlePointerMove}
      onPointerUp={stopDrawing}
      onPointerCancel={stopDrawing}
      onLostPointerCapture={stopDrawing}
      onPointerLeave={() => {
        if (tool === 'pointer' || (tool === 'eraser' && !eraserRef.current)) setPointer(null)
      }}
      aria-label="Presentation annotation layer"
    >
      {completedPaths}
      {preview ? (
        <path
          d={inkStrokePath(preview.points, preview.space)}
          fill="none"
          stroke={preview.color}
          strokeWidth={preview.width}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={preview.opacity}
          vectorEffect="non-scaling-stroke"
          pointerEvents="none"
        />
      ) : null}
      {tool === 'eraser' && pointer ? (
        <circle cx={pointer.x} cy={pointer.y} r={eraserRef.current?.radius ?? eraserRadius} fill="none"
          stroke="#667085" strokeWidth="1.5" strokeDasharray="3 3"
          vectorEffect="non-scaling-stroke" pointerEvents="none" />
      ) : null}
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
  const dialogRef = useRef(null)
  useEffect(() => {
    if (!open) return
    const dialog = dialogRef.current
    dialog.showModal()
    return () => dialog.close()
  }, [open])

  if (!open) return null
  return (
    <dialog ref={dialogRef} aria-labelledby="live-add-resource-title"
      onCancel={onClose} className="teaching-library">
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
        <h2 id="live-add-resource-title" className="text-lg font-semibold">Add from Library</h2>
        <button type="button" onClick={onClose} className="min-h-10 text-sm font-semibold text-muted">Close</button>
      </div>
      {available.length ? (
        <ul className="divide-y divide-line overflow-y-auto">
          {available.map(resource => (
            <li key={resource.id} className="flex items-center gap-3 px-5 py-3">
              <div className="min-w-0 flex-1">
                <p className="break-words text-sm font-semibold">{resource.name}</p>
                <p className="mt-0.5 text-xs text-muted">
                  {[resource.typeLabel || resource.type, resource.subject].filter(Boolean).join(' · ')}
                </p>
              </div>
              <button type="button" aria-label={'Add ' + resource.name} onClick={() => onAdd(resource)}
                className="min-h-10 rounded-control px-3 text-sm font-semibold text-brand hover:bg-brand-soft">
                Add
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="p-5 text-sm text-muted">No other materials available</p>}
    </dialog>
  )
}

export function PresenterToolbar({
  mode,
  classroom = false,
  boardDock = false,
  boardActive = true,
  dockTarget = null,
  boardOptions = null,
  palmErase = false,
  onPalmEraseChange,
  focusMode = false,
  focusSurfaceControls = null,
  focusPinnedControls = null,
  imageReadingAvailable = false,
  imageReading = false,
  onToggleImageReading,
  resource,
  resources = [],
  boards = [],
  activeId,
  activeBoardId,
  onSelectResource,
  onSelectBoard,
  navigationDisabled = false,
  page,
  onPrevious,
  onGoToPage,
  onNext,
  boardName,
  boardIndex,
  boardCount,
  onPreviousBoard,
  onNextBoard,
  onNewBoard,
  boardBackground = 'grid',
  onBoardBackgroundChange,
  backgroundUpdating = false,
  activeTool,
  onToolChange,
  penColor,
  highlightColor,
  penSize,
  highlightSize,
  eraserRadius,
  onEraserRadiusChange,
  onPenColorChange,
  onHighlightColorChange,
  onPenSizeChange,
  onHighlightSizeChange,
  onUndo,
  onRedo,
  onClear,
  canUndo,
  canRedo,
  viewZoom = 1,
  maxViewZoom = 2.5,
  boardFit = null,
  onZoomIn,
  onZoomOut,
  onFitView,
  onFitWidthView,
}) {
  const paged = mode === 'resource' && resource && resource.total > 1
  const boardPaged = mode === 'whiteboard'
  const annotationEnabled = mode !== 'screen'
  const tools = [
    ['pointer', MousePointer2, 'Pointer'],
    ...(mode === 'resource' ? [['pan', Hand, 'Move canvas']] : []),
    ['pen', Pencil, 'Pen'],
    ['highlight', Highlighter, 'Highlighter'],
    ['eraser', Eraser, 'Eraser'],
  ]
  const drawingTool = activeTool === 'pen' || activeTool === 'highlight'
  const resizableTool = drawingTool || activeTool === 'eraser'
  const stylePopover = useTeachingPopover({ width: boardDock ? 348 : 306, align: 'end' })
  const styleOpen = stylePopover.open
  const setStyleOpen = stylePopover.setOpen
  const styleButtonRef = stylePopover.triggerRef
  const optionsPopover = useTeachingPopover({ width: 352, align: 'end' })
  // Tool changes also arrive via keyboard shortcuts and stage controls,
  // not only this toolbar's buttons. Never leave a stale style panel open.
  useEffect(() => {
    setStyleOpen(false)
  }, [activeTool, mode, boardActive])
  useEffect(() => { optionsPopover.setOpen(false) }, [mode, boardActive])
  const palette = activeTool === 'highlight' ? HIGHLIGHT_COLORS : boardDock ? BOARD_PEN_COLORS : PEN_COLORS
  const selectedColor = activeTool === 'highlight' ? highlightColor : penColor
  const sizes = drawingTool ? boardDock && activeTool === 'pen'
    ? [1, 2, 4, 8, 16].map(width => ({ id: String(width), label: width + ' px', width }))
    : STROKE_SIZES[activeTool] : []
  const selectedSize = activeTool === 'highlight' ? highlightSize : penSize
  const memoryEligible = mode !== 'resource' || isResourceEligibleForClassMemory(resource)

  const stageLabel =
    mode === 'whiteboard'
      ? 'Sheet ' + (boardIndex + 1) + ' of ' + boardCount
      : mode === 'screen'
        ? 'Screen share'
        : resource?.kind === 'slides'
          ? 'Slide ' + page + ' of ' + resource.total
          : resource?.kind === 'pdf'
            ? 'Page ' + page + ' of ' + resource.total
            : resource?.kind === 'link'
              ? 'External reference'
              : 'Image'

  function chooseColor(value) {
    if (activeTool === 'highlight') onHighlightColorChange(value)
    else onPenColorChange(value)
  }

  function chooseSize(value) {
    if (activeTool === 'highlight') onHighlightSizeChange(value)
    else onPenSizeChange(value)
  }

  const styleTrigger = resizableTool && annotationEnabled ? (
          <button
            type="button"
            ref={styleButtonRef}
            onClick={() => setStyleOpen((open) => !open)}
            aria-expanded={styleOpen}
            aria-controls="live-ink-style-controls"
            aria-label={activeTool === 'eraser' ? 'Eraser size' : (activeTool === 'highlight' ? 'Highlighter' : 'Pen') + ' color and size'}
            className={(boardDock ? 'board-style-trigger ' : '') + 'focus-ring inline-flex min-h-9 shrink-0 items-center gap-2 rounded-[8px] border px-2.5 text-[12px] font-semibold ' +
              (styleOpen ? 'border-brand bg-brand-soft text-brand' : 'border-line bg-white text-[#42516A] hover:bg-subtle')}
          >
            {activeTool === 'eraser'
              ? <span className="grid h-4 w-4 place-items-center rounded-full border border-current text-[10px]" aria-hidden="true">{eraserRadius}</span>
              : <span className="h-4 w-4 rounded-full border border-black/15" style={{ backgroundColor: selectedColor }} aria-hidden="true" />}
            <span className={boardDock ? "board-size-label" : "lesson-style-label"}>{boardDock ? (activeTool === 'eraser' ? String(eraserRadius) : String(selectedSize)) : activeTool === 'eraser' ? 'Eraser size' : activeTool === 'highlight' ? 'Highlighter style' : 'Pen style'}</span>
            <ChevronDown size={14} className={'transition-transform ' + (styleOpen ? 'rotate-180' : '')} aria-hidden="true" />
          </button>
        ) : null
  const boardToolButton = ([id, Icon, label]) => <button key={id} type="button"
    aria-label={label} aria-pressed={activeTool === id} title={label}
    className={'board-tool-button focus-ring ' + (id === 'pan' || id === 'highlight' ? 'board-secondary-direct ' : '')}
    onClick={() => onToolChange(id)}><Icon size={21}/></button>
  const boardMenuAction = (label, action, disabled = false, pressed = undefined, opensDialog = false) => <button type="button"
    disabled={disabled} aria-pressed={pressed}
    className="focus-ring min-h-11 rounded-lg border border-line px-2 py-1 text-sm font-medium text-ink hover:bg-subtle disabled:opacity-40"
    onClick={() => {
      if (opensDialog) {
        optionsPopover.triggerRef.current?.focus()
        optionsPopover.close(false)
      } else {
        optionsPopover.close(true)
      }
      action?.()
    }}>{label}</button>
  const boardPageControls = (compact = false) => <div className={compact ? "board-page-controls" : "flex items-center justify-between gap-2"}>
    <button type="button" className="board-tool-button focus-ring" aria-label={paged ? 'Previous page' : 'Previous whiteboard sheet'}
      onClick={paged ? onPrevious : onPreviousBoard} disabled={paged ? page <= 1 : boardIndex <= 0}><ChevronLeft size={20}/></button>
    <span className="board-page-count" aria-label={paged ? 'Current material page' : 'Current whiteboard sheet'}>{paged ? page + '/' + resource.total : (boardIndex + 1) + '/' + boardCount}</span>
    <button type="button" className="board-tool-button focus-ring" aria-label={paged ? 'Next page' : 'Next whiteboard sheet'}
      onClick={paged ? onNext : onNextBoard} disabled={paged ? page >= resource.total : boardIndex >= boardCount - 1}><ChevronRight size={20}/></button>
  </div>
  const physicalBoardControls = <div className="board-compact-controls">
    <div className="board-primary-tools">
      {tools.filter(([id]) => ['pen', 'eraser', 'pan', 'highlight'].includes(id)).map(boardToolButton)}
      {styleTrigger}
      <button type="button" className="board-tool-button board-secondary-direct focus-ring" onClick={onUndo}
        disabled={!canUndo} aria-label="Undo annotation" title="Undo"><Undo2 size={20}/></button>
      {mode === 'resource' && <button type="button" className="board-fit-direct board-tool-button focus-ring" onClick={onFitView}
        aria-label="Reset zoom and fit presentation" aria-pressed={boardFit === 'page'} title="Fit entire page">Fit page</button>}
      {boardPaged && <div className="board-theme-direct"><WhiteboardBackgroundPicker
        value={boardBackground} onChange={onBoardBackgroundChange}
        disabled={backgroundUpdating || navigationDisabled || !boardActive} active={boardActive}/></div>}
      {boardPaged && <button type="button" className="board-new-direct board-tool-button focus-ring" aria-label="New sheet" title="New sheet" onClick={onNewBoard}><Plus size={20}/><span>Sheet</span></button>}
    </div>
    {(paged || boardPaged) && boardPageControls(true)}
    <button ref={optionsPopover.triggerRef} type="button" className="board-more-trigger board-tool-button focus-ring"
      aria-label="More board tools" title="More board tools" aria-expanded={optionsPopover.open} aria-haspopup="dialog"
      onClick={() => optionsPopover.setOpen(open => !open)}><MoreHorizontal size={22}/><span>More</span></button>
    <TeachingPopoverPanel popover={optionsPopover} label="Board tools and view" id="board-more-tools">
      <div className="space-y-3">
        <div className="flex items-center justify-between"><h2 className="text-sm font-semibold text-ink">Board tools</h2><button type="button" className="focus-ring rounded-md px-2 py-2 text-sm text-brand" onClick={() => optionsPopover.close(true)}>Done</button></div>
        <div className="grid grid-cols-2 gap-1.5">
          {tools.map(([id, , label]) => <button key={id} type="button" aria-pressed={activeTool === id} className={'focus-ring min-h-11 rounded-lg border px-2 text-sm font-medium ' + (activeTool === id ? 'border-brand bg-brand-soft text-brand' : 'border-line text-ink')} onClick={() => { optionsPopover.close(true); onToolChange(id) }}>{label}</button>)}
          {boardMenuAction('Undo', onUndo, !canUndo)}
          {boardMenuAction('Redo', onRedo, !canRedo)}
          {boardMenuAction('Clear annotations', onClear, !canUndo)}
        </div>
        {mode === 'resource' && <div className="border-t border-line pt-3 space-y-2"><h3 className="text-xs font-semibold text-muted">Presentation</h3>
          <div className="grid grid-cols-2 gap-1.5">
            {boardMenuAction('Fit entire page', onFitView, false, boardFit === 'page')}
            {boardMenuAction('Fit width', onFitWidthView, false, boardFit === 'width')}
            {boardMenuAction('Zoom out', onZoomOut, viewZoom <= 0.75)}
            {boardMenuAction('Zoom in', onZoomIn, viewZoom >= maxViewZoom)}
          </div>
          {paged && <form className="flex items-end gap-2" onSubmit={event => {
            event.preventDefault()
            const value = Number(new FormData(event.currentTarget).get('page'))
            if (Number.isInteger(value) && value >= 1 && value <= resource.total) { onGoToPage?.(value); optionsPopover.close(true) }
          }}><label className="min-w-0 flex-1 text-xs font-medium text-muted">Go to page (1–{resource.total})<input key={page} name="page" type="number" min={1} max={resource.total} step={1} defaultValue={page} required className="focus-ring mt-1 h-11 w-full rounded-lg border border-line px-3 text-sm text-ink"/></label><button type="submit" className="focus-ring h-11 rounded-lg bg-brand px-4 text-sm font-semibold text-white">Go</button></form>}
        </div>}
        {boardPaged && <div className="border-t border-line pt-3 space-y-2">
          <label className="block text-xs font-semibold text-muted">Whiteboard background<select aria-label="Board theme" value={normalizeWhiteboardBackground(boardBackground)} disabled={backgroundUpdating || navigationDisabled} onChange={event => onBoardBackgroundChange?.(event.target.value)} className="focus-ring mt-1 h-11 w-full rounded-lg border border-line bg-white px-2 text-sm text-ink">{WHITEBOARD_BACKGROUNDS.map(preset => <option key={preset.id} value={preset.id}>{preset.label}</option>)}</select></label>
          {boardMenuAction('New sheet', onNewBoard)}
        </div>}
        {(paged || boardPaged) && <div className="board-menu-page-controls border-t border-line pt-2">{boardPageControls()}</div>}
        <div className="grid grid-cols-2 gap-1.5 border-t border-line pt-3">
          {boardMenuAction(boardOptions?.fullscreen ? 'Exit full screen' : 'Full screen', boardOptions?.onFullscreen)}
          {boardMenuAction('Shortcuts', boardOptions?.onHelp, false, undefined, true)}
        </div>
        {boardOptions?.onAdd && boardMenuAction('Add material', boardOptions.onAdd, false, undefined, true)}
        {imageReadingAvailable && boardMenuAction(imageReading ? 'Return to board' : 'Read image', onToggleImageReading)}
        {boardOptions?.onToggleFollow && boardMenuAction(
          'Student following · ' + (boardOptions.followEnabled ? 'On' : 'Off'),
          boardOptions.onToggleFollow, boardOptions.followDisabled, boardOptions.followEnabled)}
        {boardOptions?.saveState && <TeachingSaveIndicator state={boardOptions.saveState} compact/>}
        {boardOptions?.presentOnly && <p className="text-xs text-attention">Present only · material not saved to Class Memory</p>}
      </div>
    </TeachingPopoverPanel>
  </div>

  const toolbar = (
    <div className={boardDock ? "board-ink-dock min-w-0" : "shrink-0 border-b border-[#DDE4EE] bg-white [container:lesson/inline-size]"}
      data-presentation-focus-toolbar={focusMode ? '' : undefined}>
    {boardDock ? physicalBoardControls : (
    <div className={'flex items-center justify-between gap-3 ' +
      (boardDock ? 'board-ink-row min-h-[54px] ' : focusMode ? 'h-[52px] min-w-0 px-2 py-1 ' : 'lesson-toolbar min-h-[58px] px-3 py-2 ')}>
      <div className={focusMode || boardDock ? 'hidden' : 'min-w-0 max-w-[300px]'}>
        {/* Desktop teachers already have the Materials desk. Don't show
            a second document menu beside its exact same resource list. */}
        <p className={'truncate text-[13px] font-semibold text-ink ' +
          (mode !== 'screen' && !focusMode ? 'hidden lg:block' : '')}
          title={mode === 'whiteboard' ? boardName || 'Whiteboard' : mode === 'screen' ? 'Screen share' : resource?.name}>
          {mode === 'whiteboard' ? boardName || 'Whiteboard' : mode === 'screen' ? 'Screen share' : resource?.name}
        </p>
        {/* The desk is hidden below lg, so small screens still need a
            direct way to select a different material or board. */}
        {mode !== 'screen' && !focusMode ? (
          <div className="lg:hidden">
            <TeachingSurfaceSwitcher
              resources={resources}
              boards={boards}
              mode={mode}
              activeId={activeId}
              activeBoardId={activeBoardId}
              onSelectResource={onSelectResource}
              onSelectBoard={onSelectBoard}
              disabled={navigationDisabled}
            />
          </div>
        ) : null}
        {(!memoryEligible || (!paged && !boardPaged && mode !== 'screen')) && (
          <p className={'mt-0.5 truncate text-[12px] ' + (memoryEligible ? 'text-muted' : 'font-semibold text-attention')}>
            {stageLabel}{memoryEligible ? '' : ' · Not saved to Class Memory'}
          </p>
        )}
        {classroom && imageReadingAvailable && mode === 'resource' ? (
          <button
            type="button"
            onClick={onToggleImageReading}
            aria-pressed={imageReading}
            className={'focus-ring mt-1 inline-flex items-center gap-1 rounded-[6px] px-2 py-1 text-[11px] font-semibold ' +
              (imageReading ? 'bg-brand text-white' : 'bg-brand-soft text-brand hover:bg-[#DCE9FF]')}
          >
            <BookOpen size={13} aria-hidden="true" />
            {imageReading ? 'Back to annotation canvas' : 'Read full image'}
          </button>
        ) : null}
      </div>

      <div className={focusMode && !boardDock
        ? 'flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto overscroll-x-contain whitespace-nowrap'
        : 'contents'}>
      <div className={boardDock ? 'board-ink-tools flex min-w-0 items-center gap-2 overflow-x-auto overscroll-x-contain whitespace-nowrap' : focusMode ? 'flex min-w-max shrink-0 items-center gap-1.5' : 'lesson-tools ml-auto flex min-w-0 items-center gap-1.5 overflow-x-auto overscroll-x-contain whitespace-nowrap'}>
        {focusMode && !boardDock ? focusSurfaceControls : null}
        <div role="group" aria-label="Annotation tools" className="flex items-center gap-1 rounded-[10px] border border-line bg-[#FBFCFE] p-1">
          {tools.map(([id, Icon, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                if (id !== activeTool) setStyleOpen(false)
                onToolChange(id)
              }}
              disabled={!annotationEnabled}
              aria-label={label}
              aria-pressed={activeTool === id}
              title={label}
              className={
                'focus-ring grid h-9 w-9 place-items-center rounded-[8px] transition-colors ' +
                (activeTool === id && annotationEnabled
                  ? 'bg-brand text-white'
                  : 'text-[#42516A] hover:bg-white disabled:cursor-not-allowed disabled:opacity-30')
              }
            >
              <Icon size={boardDock ? 22 : 16} strokeWidth={1.9} />
            </button>
          ))}
        </div>

        {styleTrigger}

        {mode === 'resource' ? (
          <div role="group" aria-label="Document zoom" className="flex items-center gap-1 rounded-[10px] border border-line bg-[#FBFCFE] p-1">
            <button
              type="button"
              onClick={onZoomOut}
              disabled={viewZoom <= 0.75}
              aria-label="Zoom out"
              title="Zoom out"
              className="focus-ring grid h-9 w-9 place-items-center rounded-[8px] text-[#42516A] hover:bg-white disabled:opacity-30"
            >
              <Minus size={15} strokeWidth={1.9} />
            </button>
            <button
              type="button"
              onClick={onFitView}
              aria-label="Reset zoom and fit presentation"
              aria-pressed={boardDock ? boardFit === 'page' : undefined}
              title="Reset zoom / fit presentation"
              className="focus-ring min-w-[58px] rounded-[8px] px-2 py-2 text-[11px] font-semibold tabular-nums text-[#42516A] hover:bg-white"
            >
              {boardDock ? 'Fit page' : Math.round(viewZoom * 100) + '%'}
            </button>
            <button
              type="button"
              onClick={onZoomIn}
              disabled={viewZoom >= maxViewZoom}
              aria-label="Zoom in"
              title="Zoom in"
              className="focus-ring grid h-9 w-9 place-items-center rounded-[8px] text-[#42516A] hover:bg-white disabled:opacity-30"
            >
              <Plus size={15} strokeWidth={1.9} />
            </button>
            <button
              type="button"
              onClick={onFitWidthView}
              aria-label="Fit document width"
              aria-pressed={boardDock ? boardFit === 'width' : undefined}
              title="Fit document to width (Shift+F)"
              className="focus-ring h-9 rounded-[8px] border-l border-line px-2 text-[11px] font-semibold text-[#42516A] hover:bg-white"
            >
              {boardDock ? 'Fit width' : 'Width'}
            </button>
          </div>
        ) : null}

        <div role="group" aria-label="Edit annotations" className="flex items-center gap-1 rounded-[10px] border border-line bg-[#FBFCFE] p-1">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo || !annotationEnabled}
            aria-label="Undo annotation"
            title="Undo"
            className="focus-ring grid h-9 w-9 place-items-center rounded-[8px] text-[#42516A] hover:bg-white disabled:cursor-not-allowed disabled:opacity-30"
          >
            <Undo2 size={16} strokeWidth={1.9} />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo || !annotationEnabled}
            aria-label="Redo annotation"
            title="Redo"
            className="focus-ring grid h-9 w-9 place-items-center rounded-[8px] text-[#42516A] hover:bg-white disabled:cursor-not-allowed disabled:opacity-30"
          >
            <Redo2 size={16} strokeWidth={1.9} />
          </button>
          <button
            type="button"
            onClick={onClear}
            disabled={!canUndo || !annotationEnabled}
            aria-label="Clear annotations"
            title="Clear annotations"
            className="focus-ring grid h-9 w-9 place-items-center rounded-[8px] text-danger hover:bg-danger-soft disabled:cursor-not-allowed disabled:opacity-30"
          >
            <Trash2 size={16} strokeWidth={1.9} />
          </button>
        </div>

        {mode === 'whiteboard' ? (
          <WhiteboardBackgroundPicker
            value={boardBackground}
            onChange={onBoardBackgroundChange}
            disabled={backgroundUpdating || navigationDisabled || !boardActive}
            active={boardActive}
          />
        ) : null}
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
      ) : boardPaged ? (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onPreviousBoard}
            disabled={boardIndex <= 0}
            className="focus-ring grid h-9 w-9 place-items-center rounded-[8px] border border-line text-[#42516A] hover:bg-subtle disabled:opacity-40"
            aria-label="Previous whiteboard sheet"
          >
            <ChevronLeft size={15} strokeWidth={1.9} />
          </button>
          <span className="lesson-sheet-count min-w-[58px] text-center text-[12px] font-semibold tabular-nums text-[#42516A]">
            {boardIndex + 1}/{boardCount}
          </span>
          <button
            type="button"
            onClick={onNextBoard}
            disabled={boardIndex >= boardCount - 1}
            className="focus-ring grid h-9 w-9 place-items-center rounded-[8px] border border-line text-[#42516A] hover:bg-subtle disabled:opacity-40"
            aria-label="Next whiteboard sheet"
          >
            <ChevronRight size={15} strokeWidth={1.9} />
          </button>
          <button
            type="button"
            onClick={onNewBoard}
            aria-label="New sheet"
            className="focus-ring h-9 min-w-9 whitespace-nowrap rounded-[8px] border border-brand/20 bg-brand-soft px-2.5 text-[12px] font-semibold text-brand hover:bg-[#E8F0FF]"
          >
            +<span className="lesson-new-sheet-label"> New sheet</span>
          </button>
        </div>
      ) : null}
      </div>
      {focusMode && !boardDock ? focusPinnedControls : null}
    </div>
    )}
    {resizableTool && annotationEnabled && styleOpen && boardActive ? (
      <TeachingPopoverPanel id="live-ink-style-controls" popover={stylePopover}
        label={activeTool === 'eraser' ? 'Eraser size options' : (activeTool === 'highlight' ? 'Highlighter' : 'Pen') + ' color and stroke size'}>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[13px] font-semibold text-ink">
            {activeTool === 'eraser' ? 'Eraser tip' : activeTool === 'highlight' ? 'Highlighter' : 'Pen'}
          </span>
          <button type="button" onClick={() => {
            setStyleOpen(false)
            styleButtonRef.current?.focus()
          }} className="focus-ring rounded-[6px] px-2 py-1 text-[12px] font-semibold text-brand hover:bg-brand-soft">
            Done
          </button>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
        {activeTool === 'eraser' ? (
          <div className="w-full space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="live-eraser-radius" className="text-[12px] font-semibold text-muted">Fine-tune eraser size</label>
              <output htmlFor="live-eraser-radius" className="text-[12px] font-semibold tabular-nums text-brand">{eraserRadius}</output>
            </div>
            <input id="live-eraser-radius" aria-label="Fine-tune eraser size" data-popover-first type="range"
              min={MIN_ERASER_RADIUS} max={boardDock ? BOARD_MAX_ERASER_RADIUS : MAX_ERASER_RADIUS} step="1"
              value={eraserRadius}
              onChange={(event) => onEraserRadiusChange(normalizeEraserRadius(event.currentTarget.value, boardDock ? BOARD_MAX_ERASER_RADIUS : MAX_ERASER_RADIUS))}
              className="focus-ring h-8 w-full cursor-pointer accent-[#155EEF]" />
            <div role="group" aria-label="Eraser sizes" className="grid grid-cols-5 gap-1">
              {(boardDock ? [8, 16, 30, 60, 100] : [6, 8, 14, 24, 36]).map((radius) => (
                <button key={radius} type="button" onClick={() => onEraserRadiusChange(radius)}
                  aria-label={'Eraser size ' + radius}
                  aria-pressed={eraserRadius === radius}
                  className={'focus-ring min-h-9 rounded-[7px] px-1 text-[11px] font-semibold ' +
                    (eraserRadius === radius ? 'bg-brand-soft text-brand ring-1 ring-brand/30' : 'text-[#526077] hover:bg-subtle')}>
                  {radius}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
        <span className="shrink-0 text-[12px] font-semibold text-muted">
          {activeTool === 'highlight' ? 'Highlighter' : 'Pen'}
        </span>
        <div role="group" aria-label="Color choices" className={boardDock ? "grid grid-cols-5 gap-1" : "flex flex-wrap items-center gap-1"}>
            {palette.map((option, index) => (
              <button
                data-popover-first={index === 0 ? '' : undefined}
                key={option.id}
                type="button"
                onClick={() => chooseColor(option.value)}
                aria-label={option.label + ' ' + (activeTool === 'highlight' ? 'highlighter' : 'pen')}
                aria-pressed={selectedColor === option.value}
                title={option.label}
                className={
                  (boardDock ? 'focus-ring grid h-11 w-11 place-items-center rounded-[7px] ' : 'focus-ring grid h-8 w-8 place-items-center rounded-[7px] ') +
                  (selectedColor === option.value ? 'bg-[#EEF4FF]' : 'hover:bg-subtle')
                }
              >
                <span
                  className={
                    (boardDock ? 'block rounded-full border border-black/20 !h-7 !w-7 ' : 'block rounded-full border border-black/10 ') +
                    (selectedColor === option.value ? 'h-5 w-5 ring-2 ring-brand/30 ring-offset-1' : 'h-4 w-4')
                  }
                  style={{ backgroundColor: option.value }}
                />
              </button>
            ))}

        </div>
        <span className="hidden h-5 w-px bg-line sm:block" aria-hidden="true" />
        {boardDock && <div className="w-full space-y-1 pt-2">
          <label className="flex items-center justify-between text-sm font-semibold text-ink" htmlFor="board-stroke-width">Stroke width <span className="tabular-nums text-brand">{selectedSize} px</span></label>
          <input id="board-stroke-width" type="range" min={1} max={activeTool === 'highlight' ? 64 : 40} step={1} value={selectedSize}
            onChange={event => chooseSize(Number(event.currentTarget.value))} className="h-10 w-full accent-brand" />
          <div className="flex justify-between text-xs text-muted"><span>Fine</span><span>Broad</span></div>
          <div className="grid h-9 place-items-center rounded-lg bg-subtle"><span className="block w-24 rounded-full" style={{ height: Math.min(selectedSize, 30), background: selectedColor }}/></div>
        </div>}
        <div role="group" aria-label="Stroke sizes" className="flex flex-wrap items-center gap-1">

            {sizes.map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => chooseSize(option.width)}
                aria-label={option.label + ' stroke'}
                aria-pressed={selectedSize === option.width}
                title={option.label}
                className={
                  (boardDock ? 'focus-ring grid h-11 w-11 place-items-center rounded-[7px] ' : 'focus-ring grid h-8 w-8 place-items-center rounded-[7px] ') +
                  (selectedSize === option.width ? 'bg-brand-soft text-brand' : 'text-[#526077] hover:bg-subtle')
                }
              >
                <span
                  className="block rounded-full bg-current"
                  style={{
                    width: activeTool === 'highlight' ? Math.max(10, option.width * 0.55) : Math.max(6, option.width + 3),
                    height: activeTool === 'highlight' ? 5 : Math.max(3, option.width * 0.55),
                  }}
                />
              </button>
            ))}

        </div>
          </>
        )}
        </div>
        {boardDock && activeTool === 'eraser' && <label className="mt-3 flex min-h-12 items-center justify-between gap-3 border-t border-line pt-2 text-sm font-semibold text-ink">
          <span>Use palm size <span className="block text-xs font-normal text-muted">Only while Eraser is selected</span></span>
          <input type="checkbox" checked={palmErase} onChange={event => onPalmEraseChange?.(event.target.checked)} className="h-6 w-6 accent-brand"/>
        </label>}
      </TeachingPopoverPanel>
    ) : null}
    </div>
  )
  return boardDock ? (boardActive && dockTarget ? createPortal(toolbar, dockTarget) : null) : toolbar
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
  communicationEnabled,
  hasMaterials,
  navigationDisabled,
  onAddMaterial,
  onMic,
  onCam,
  onPresent,
  onWhiteboard,
}) {
  const modes = [
    { id: 'present', label: 'Present', icon: Presentation, active: mode === 'resource', onClick: onPresent },
    { id: 'whiteboard', label: 'Board', icon: FileText, active: mode === 'whiteboard', onClick: onWhiteboard },
  ]

  return (
    <div className="live-dock-enter pointer-events-none fixed inset-x-0 bottom-4 z-40 flex justify-center px-4">
      <div data-lesson-dock={communicationEnabled ? undefined : ''} className="pointer-events-auto flex items-center gap-1 rounded-[14px] border border-white/10 bg-[#0B1220]/95 p-1.5 shadow-[0_16px_48px_rgba(0,0,0,0.34)] backdrop-blur">
        {communicationEnabled ? (
          <>
            <button
              type="button"
              onClick={onMic}
              aria-pressed={micOn}
              aria-label={micOn ? 'Mute microphone' : 'Unmute microphone'}
              className={'focus-ring grid h-11 w-11 place-items-center rounded-[9px] transition-colors ' + (micOn ? 'bg-white/10 text-white' : 'bg-danger/20 text-danger hover:bg-danger/30')}
            >
              {micOn ? <Mic size={17} strokeWidth={1.9} /> : <MicOff size={17} strokeWidth={1.9} />}
            </button>
            <button
              type="button"
              onClick={onCam}
              aria-pressed={camOn}
              aria-label={camOn ? 'Turn camera off' : 'Turn camera on'}
              className={'focus-ring grid h-11 w-11 place-items-center rounded-[9px] transition-colors ' + (camOn ? 'bg-white/10 text-white' : 'text-[#667085] hover:bg-white/[0.05]')}
            >
              {camOn ? <Video size={17} strokeWidth={1.9} /> : <VideoOff size={17} strokeWidth={1.9} />}
            </button>
            <span className="mx-1 h-7 w-px bg-white/10" />
          </>
        ) : null}

        {onAddMaterial && (
          <button type="button" aria-label="Add lesson material" onClick={onAddMaterial} disabled={navigationDisabled}>
            <Plus size={16} aria-hidden="true" /> Add
          </button>
        )}
        {modes.map(({ id, label, icon: Icon, active, onClick }) => (
          <button
            key={id}
            type="button"
            onClick={onClick}
            disabled={navigationDisabled || (id === 'present' && !hasMaterials)}
            aria-label={label}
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

function LiveTeachingPage() {
  const { classId } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const session = getAuthSession()
  const item = resolveClassWorkspace(classId)
  const serverBacked = Boolean(item.serverBacked)
  const teachingAccess = getTeachingAccess(session?.userId)
  const [liveSessionId, setLiveSessionId] = useState(() => {
    return (
      location.state?.liveSessionId ||
      teachingAccess.activeSession?.id ||
      getLiveRoomState(classId)?.liveSessionId ||
      ''
    )
  })
  const lowBandwidthAuto = useMemo(() => getPreferences('account').live.lowBandwidthAuto, [])
  const latestSession = useMemo(() => getLatestClassSession(classId), [classId])
  const storedDraft = useMemo(() => getClassMemoryDraft(classId), [classId])
  const memoryDraft = useMemo(() => {
    if (!storedDraft?.savedAt || !liveSessionId || storedDraft.liveSessionId !== liveSessionId) return null
    // A class-scoped checkpoint from another teacher is never a valid
    // recovery source, even when both teachers share this classroom.
    if (serverBacked && String(storedDraft.userId || '') !== String(session?.userId || '')) return null
    const age = Date.now() - new Date(storedDraft.savedAt).getTime()
    return Number.isFinite(age) && age >= 0 && age < 12 * 60 * 60 * 1000 ? storedDraft : null
  }, [storedDraft, liveSessionId, serverBacked, session?.userId])
  const teachingMode = normalizeTeachingMode(
    memoryDraft?.teachingMode ||
    location.state?.teachingMode ||
    teachingAccess.activeSession?.teachingMode ||
    latestSession?.teachingMode ||
    'classroom',
  )
  const classroomTeaching = isClassroomTeaching(teachingMode)
  const baseResources = useMemo(() => buildResources(item), [item])
  const libraryResources = useMemo(
    () => getLibraryResources(libraryData.resources, session?.userId),
    [session?.userId],
  )

  // Preflight's list is an explicit, ordered teaching plan. An empty list
  // means whiteboard-only; it must not silently re-add every class resource.
  const explicitPreparation = Array.isArray(location.state?.resources)
  const preparedIds = explicitPreparation
    ? location.state.resources
    : baseResources.map((resource) => resource.id)
  const resourceById = new Map(baseResources.map((resource) => [String(resource.id), resource]))
  const preparedResources = [...new Set(preparedIds.map(String))]
    .map((id) => resourceById.get(id))
    .filter(Boolean)
  const recoveredResources =
    Array.isArray(memoryDraft?.resources) && memoryDraft.resources.length
      ? memoryDraft.resources
      : null
  const initialResource =
    recoveredResources?.find((resource) => resource.id === memoryDraft?.activeId) ||
    (!serverBacked ? preparedResources.find((resource) => resource.id === latestSession?.lastResourceId) : null) ||
    preparedResources[0] ||
    (explicitPreparation ? null : baseResources[0])

  const [resources, setResources] = useState(
    recoveredResources || (explicitPreparation ? preparedResources : baseResources),
  )
  const [activeId, setActiveId] = useState(memoryDraft?.activeId || initialResource?.id || '')
  const [positions, setPositions] = useState(() =>
    memoryDraft?.positions ||
    Object.fromEntries(
      baseResources.map((resource) => [
        resource.id,
        (!serverBacked ? latestSession?.resourcePositions?.[resource.id] : null) || resource.position,
      ]),
    ),
  )
  const [mode, setMode] = useState(memoryDraft?.mode || (initialResource ? 'resource' : 'whiteboard'))
  const [materialsOpen, setMaterialsOpen] = useState(!classroomTeaching)
  const [imageReading, setImageReading] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [presentationFocus, setPresentationFocus] = useState(false)
  const focusRootRef = useRef(null)
  const focusMaterialSelectRef = useRef(null)
  const focusEnterButtonRef = useRef(null)
  const focusExitButtonRef = useRef(null)
  const focusRestorePendingRef = useRef(false)
  const ownedFullscreenRef = useRef(false)
  const showShortcutHelp = useCallback(() => setShortcutsOpen(true), [])

  function enterPresentationFocus() {
    if (!classroomTeaching) return
    setPresentationFocus(true)
    // Request fullscreen from a user click, with a focused in-app fallback.
    const root = focusRootRef.current
    if (root?.requestFullscreen && !document.fullscreenElement) {
      ownedFullscreenRef.current = true
      try {
        Promise.resolve(root.requestFullscreen()).catch(() => {
          ownedFullscreenRef.current = false
        })
      } catch {
        ownedFullscreenRef.current = false
      }
    }
  }

  function exitPresentationFocus() {
    focusRestorePendingRef.current = true
    setPresentationFocus(false)
    ownedFullscreenRef.current = false
    if (document.fullscreenElement === focusRootRef.current) {
      Promise.resolve(document.exitFullscreen?.()).catch(() => {})
    }
  }

  useEffect(() => {
    function syncFullscreenExit() {
      if (ownedFullscreenRef.current && document.fullscreenElement !== focusRootRef.current) {
        exitPresentationFocus()
      }
    }
    document.addEventListener('fullscreenchange', syncFullscreenExit)
    return () => document.removeEventListener('fullscreenchange', syncFullscreenExit)
  }, [])
  // Switching fullscreen state replaces the active dock
  // button. Give keyboard users a predictable focus target in either mode.
  useEffect(() => {
    if (!presentationFocus && !focusRestorePendingRef.current) return undefined
    const frame = window.requestAnimationFrame(() => {
      if (presentationFocus) focusExitButtonRef.current?.focus()
      else if (focusRestorePendingRef.current) {
        focusRestorePendingRef.current = false
        focusEnterButtonRef.current?.focus()
      }
    })
    return () => window.cancelAnimationFrame(frame)
  }, [presentationFocus])

  // These callbacks are stable across one-second timer updates so the
  // memoized header controls do not repaint or restart visual transitions.
  const toggleMaterials = useCallback(() => setMaterialsOpen((value) => !value), [])
  const showPresentation = useCallback(() => {
    // A whiteboard-only lesson has no resource to present. Avoid switching
    // into an empty resource stage via the header, dock or keyboard.
    if (!resources.length) return
    setImageReading(false)
    setMode('resource')
  }, [resources.length])
  const showWhiteboard = useCallback(() => {
    setImageReading(false)
    setMode('whiteboard')
  }, [])
  const [micOn, setMicOn] = useState(classroomTeaching ? false : (location.state?.microphone ?? true))
  const [camOn, setCamOn] = useState(classroomTeaching ? false : (location.state?.camera ?? true))
  const [railTab, setRailTab] = useState('participants')
  const [elapsed, setElapsed] = useState(Number(memoryDraft?.elapsed || 0))
  const [endOpen, setEndOpen] = useState(false)
  const [endSaving, setEndSaving] = useState(false)
  const [endProgress, setEndProgress] = useState('')
  const localStreamRef = useRef(null)
  const teacherVideoRef = useRef(null)
  const [, setMediaError] = useState('')

  // Live Audio Mesh: Connect teacher to voice mesh room
  useEffect(() => {
    if (classroomTeaching || !classId) return undefined

    const mesh = getOrCreateLiveAudioMesh(classId)
    mesh.joinRoom({
      classId,
      peerId: 'teacher-' + classId,
      name: item?.teacher || session?.name || 'Teacher',
      role: 'teacher',
    })
    mesh.setMuted(!micOn)

    return () => {
      destroyLiveAudioMesh(classId)
    }
  }, [classroomTeaching, classId, item?.teacher, session?.name])

  useEffect(() => {
    if (classroomTeaching) {
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => track.stop())
        localStreamRef.current = null
      }
      return undefined
    }

    let active = true

    async function syncMediaStreams() {
      const mesh = getOrCreateLiveAudioMesh(classId)

      if (!camOn && !micOn) {
        if (localStreamRef.current) {
          localStreamRef.current.getTracks().forEach((track) => track.stop())
          localStreamRef.current = null
        }
        if (teacherVideoRef.current) {
          teacherVideoRef.current.srcObject = null
        }
        mesh.setMuted(true)
        return
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        setMediaError('Media devices not supported in this browser.')
        return
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: camOn ? { width: { ideal: 640 }, height: { ideal: 360 } } : false,
          audio: micOn,
        })

        if (!active) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }

        if (localStreamRef.current) {
          localStreamRef.current.getTracks().forEach((track) => track.stop())
        }
        localStreamRef.current = stream

        if (teacherVideoRef.current && camOn) {
          teacherVideoRef.current.srcObject = stream
        }

        if (stream.getAudioTracks().length > 0) {
          mesh.attachLocalStream(stream)
        }
        mesh.setMuted(!micOn)

        setMediaError('')
      } catch (err) {
        if (!active) return
        console.warn('Could not acquire media streams for teaching session:', err)
        setMediaError('Media device access was unavailable or denied.')
      }
    }

    syncMediaStreams()

    return () => {
      active = false
    }
  }, [classroomTeaching, camOn, micOn, classId])

  useEffect(() => {
    return () => {
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => track.stop())
        localStreamRef.current = null
      }
    }
  }, [])
  const [usedIds, setUsedIds] = useState(
    () => new Set(memoryDraft?.usedIds || (initialResource ? [initialResource.id] : [])),
  )
  const [dockTarget, setDockTarget] = useState(null)
  const [palmErase, setPalmErase] = useState(true)
  const [activeTool, setActiveTool] = useState(classroomTeaching ? 'pen' : 'pointer')
  useEffect(() => {
    if (classroomTeaching && mode === 'whiteboard' && activeTool === 'pan') setActiveTool('pen')
  }, [mode, activeTool, classroomTeaching])
  const [penColor, setPenColor] = useState(memoryDraft?.annotationTools?.penColor || '#155EEF')
  const [highlightColor, setHighlightColor] = useState(memoryDraft?.annotationTools?.highlightColor || '#FEC84B')
  const [penSize, setPenSize] = useState(Number(memoryDraft?.annotationTools?.penSize || (classroomTeaching ? 3 : 5)))
  const [highlightSize, setHighlightSize] = useState(Number(memoryDraft?.annotationTools?.highlightSize || 22))
  const [eraserRadius, setEraserRadius] = useState(() =>
    normalizeEraserRadius(memoryDraft?.annotationTools?.eraserRadius ?? 12, classroomTeaching ? BOARD_MAX_ERASER_RADIUS : MAX_ERASER_RADIUS))
  const [boards, setBoards] = useState(
    Array.isArray(memoryDraft?.boards) && memoryDraft.boards.length
      ? memoryDraft.boards
      : [{ id: 'board-1', name: 'Whiteboard 1' }],
  )
  const [activeBoardId, setActiveBoardId] = useState(memoryDraft?.activeBoardId || 'board-1')
  const [annotations, setAnnotations] = useState(memoryDraft?.annotations || {})
  // Track one reversible snapshot for each completed pen or eraser gesture.
  // Keep the latest draft available to page-exit recovery before React paints.
  const annotationsRef = useRef(annotations)
  annotationsRef.current = annotations
  const annotationHistoryRef = useRef({ undo: {}, redo: {} })
  const [presentationViewports, setPresentationViewports] = useState(memoryDraft?.presentationViewports || {})
  const [teachingTrace, setTeachingTrace] = useState(memoryDraft?.teachingTrace || [])
  const [resourceModalOpen, setResourceModalOpen] = useState(false)
  const [participants, setParticipants] = useState([])
  const [questions, setQuestions] = useState([])
  const [answeredCount, setAnsweredCount] = useState(0)
  const [connectionState, setConnectionState] = useState('stable')
  const [historyNoticeDismissed, setHistoryNoticeDismissed] = useState(false)
  const [memorySaveState, setMemorySaveState] = useState('saving')
  const [followEnabled, setFollowEnabled] = useState(false)
  const [serverHydrated, setServerHydrated] = useState(!serverBacked)
  const [endError, setEndError] = useState('')
  const [saveRetryError, setSaveRetryError] = useState('')
  const [retrySaving, setRetrySaving] = useState(false)
  const retrySavingRef = useRef(false)
  const liveWriteQueue = useMemo(() => createAsyncWriteQueue(), [])
  const stageRevisionGuard = useMemo(() => createTeachingStageRevisionGuard(), [])
  const annotationRevisionGuard = useMemo(() => createAnnotationRevisionGuard(), [])
  const [stageConflict, setStageConflict] = useState(false)
  const [annotationConflict, setAnnotationConflict] = useState(false)
  const [backgroundUpdating, setBackgroundUpdating] = useState(false)
  const [backgroundSaveIssue, setBackgroundSaveIssue] = useState('')
  const [recoveryCopy, setRecoveryCopy] = useState(() =>
    listTeachingRecoveryCopies({
      classId: item.id, sessionId: liveSessionId, userId: session?.userId,
    })[0] || null,
  )
  const [recoveryError, setRecoveryError] = useState('')
  const [restoreIssue, setRestoreIssue] = useState('')
  const [restoreDetail, setRestoreDetail] = useState('')
  const [skipRecoveryCheckpoint, setSkipRecoveryCheckpoint] = useState(false)

  function preserveLocalConflictCopy(reason, sessionId = liveSessionId, draft = latestDraftRef.current) {
    const result = saveTeachingRecoveryCopy({
      classId: item.id,
      sessionId,
      userId: session?.userId,
      draft,
      reason,
    })
    if (result.copy) setRecoveryCopy(result.copy)
    if (!result.ok) setRecoveryError(result.error)
    return result
  }

  function exportLocalConflictCopy() {
    const copy = (stageRevisionGuard.isConflicted() || annotationRevisionGuard.isConflicted())
      ? preserveLocalConflictCopy('teacher-requested-export').copy
      : recoveryCopy
    if (!downloadTeachingRecoveryCopy(copy)) {
      setRecoveryError('The browser could not download this copy. Keep this tab open and check downloads permissions.')
    }
  }

  const saveAnnotationsWithRevision = useCallback(async (sessionId, target) => {
    if (stageRevisionGuard.isConflicted()) {
      return { ok: false, conflict: true, error: 'Another tab has changed this lesson. Ink saving is paused.' }
    }
    const result = await annotationRevisionGuard.save(sessionId, target, saveServerAnnotations)
    if (result?.ok && latestDraftRef.current) {
      // Revision acknowledgements do not necessarily cause a React render:
      // refresh the synchronous exit checkpoint before another pagehide.
      latestDraftRef.current.annotationRevisions = annotationRevisionGuard.snapshot()
      if (!annotationRevisionGuard.hasUnsavedAnnotations(latestDraftRef.current.annotations) &&
          stageAckRevisionRef.current === saveRevisionRef.current) {
        setMemorySaveState((current) => current === 'error' ? current : 'saved')
      }
    }
    if (result?.conflict) {
      preserveLocalConflictCopy('annotation-save-conflict', sessionId)
      setAnnotationConflict(true)
      setMemorySaveState('error')
    }
    return result
  }, [annotationRevisionGuard, stageRevisionGuard])
  const saveStageWithRevision = useCallback(async (sessionId, stage) => {
    if (annotationRevisionGuard.isConflicted()) {
      return { ok: false, conflict: true, error: 'Handwriting changed in another tab. Stage saving is paused.' }
    }
    const result = await stageRevisionGuard.save(sessionId, stage, patchTeachingStage)
    if (result?.ok && latestDraftRef.current) {
      latestDraftRef.current.stageRevision = stageRevisionGuard.currentRevision()
    }
    if (result?.conflict) {
      preserveLocalConflictCopy('stage-save-conflict', sessionId)
      setStageConflict(true)
      setMemorySaveState('error')
    }
    return result
  }, [stageRevisionGuard, annotationRevisionGuard])
  const saveRevisionRef = useRef(0)
  const stageAckRevisionRef = useRef(0)
  const endingRef = useRef(false)
  // Keep a complete snapshot updated synchronously with each render. A
  // browser page-exit event cannot wait for React's debounced effects.
  const latestDraftRef = useRef(null)
  latestDraftRef.current = {
    userId: session?.userId || '',
    liveSessionId,
    teachingMode,
    resources,
    activeId,
    positions,
    mode,
    elapsed,
    usedIds: [...usedIds],
    boards,
    activeBoardId,
    annotations,
    annotationRevisions: annotationRevisionGuard.snapshot(),
    stageRevision: stageRevisionGuard.currentRevision(),
    presentationViewports,
    annotationTools: { penColor, highlightColor, penSize, highlightSize, eraserRadius },
    teachingTrace,
  }

  useEffect(() => {
    if (!liveSessionId || (serverBacked && !serverHydrated)) return undefined
    function checkpoint() {
      if (endingRef.current || !latestDraftRef.current) return
      // A losing tab must never replace the shared page-exit checkpoint with
      // a draft that would be unsafe for the winning tab to replay.
      if (stageRevisionGuard.isConflicted() || annotationRevisionGuard.isConflicted()) {
        saveTeachingRecoveryCopy({
          classId: item.id, userId: session?.userId, sessionId: liveSessionId,
          draft: latestDraftRef.current, reason: 'conflict-page-exit',
        })
        return
      }
      saveClassMemoryDraft(item.id, {
        ...latestDraftRef.current,
        pagehideCheckpoint: true,
      })
    }
    function handleVisibility() {
      if (document.visibilityState === 'hidden') checkpoint()
    }
    window.addEventListener('pagehide', checkpoint)
    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      window.removeEventListener('pagehide', checkpoint)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [item.id, liveSessionId, serverBacked, serverHydrated])

  useEffect(() => {
    if (!serverBacked) return undefined

    let active = true
    hydrateClassResources(classId).then((result) => {
      if (!active || !result.ok) return

      const hydrated = buildResourceList(result.resources || [], true)
      // An explicitly empty preparation is a whiteboard-only lesson,
      // not permission to silently reattach every resource after hydration.
      const prepared = Array.isArray(location.state?.resources)
        ? new Set(location.state.resources.map(String))
        : null

      setResources((current) => {
        const currentIds = new Set(current.map((resource) => String(resource.id)))
        const candidates = prepared
          ? hydrated.filter((resource) => prepared.has(String(resource.id)))
          : hydrated

        if (!current.length) return prepared ? candidates : hydrated

        const byId = new Map(hydrated.map((resource) => [String(resource.id), resource]))
        // Never preserve a stale or another account's resource merely
        // because it existed in a browser checkpoint or old class cache.
        const merged = current
          .filter((resource) => byId.has(String(resource.id)))
          .map((resource) => mergeLiveResourceMetadata(
            resource, byId.get(String(resource.id)),
          ))
        const extras = candidates.filter((resource) => !currentIds.has(String(resource.id)))
        return [...merged, ...extras]
      })

      setPositions((current) => {
        const next = { ...current }
        hydrated.forEach((resource) => {
          if (!next[resource.id]) next[resource.id] = Number(resource.position || 1)
        })
        return next
      })

      setActiveId((current) => {
        if (hydrated.some((resource) => String(resource.id) === String(current))) return current
        const candidates = prepared
          ? hydrated.filter((resource) => prepared.has(String(resource.id)))
          : hydrated
        return candidates[0]?.id || (prepared ? current : hydrated[0]?.id || current)
      })
    })

    return () => {
      active = false
    }
  }, [serverBacked, classId])

  useEffect(() => {
    const timer = window.setInterval(() => setElapsed((value) => value + 1), 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!serverBacked) return undefined

    let active = true
    setServerHydrated(false)

    async function hydrateServerSession() {
      const activeSession = await fetchActiveTeachingSession(item.id)
      if (!active) return
      if (!activeSession.ok || !activeSession.session) {
        setRestoreIssue('server')
        setRestoreDetail(activeSession.error ||
          'No active in-person lesson was returned. Check the class and Django server.')
        setMemorySaveState('error')
        return
      }

      const realSessionId = String(activeSession.session.id)
      setRecoveryCopy(listTeachingRecoveryCopies({
        classId: item.id, sessionId: realSessionId, userId: session?.userId,
      })[0] || null)
      if (!stageRevisionGuard.hydrate(activeSession.session)) {
        setMemorySaveState('error')
        return
      }
      setStageConflict(false)
      const checkpoint = skipRecoveryCheckpoint
        ? null
        : matchingTeachingCheckpoint(
            serverBacked ? memoryDraft : getClassMemoryDraft(item.id),
            realSessionId,
          )
      // Local access can point to an earlier completed session. Never carry
      // its marks and document positions into a new server session.
      if (String(liveSessionId) !== realSessionId && !checkpoint) {
        setAnnotations({})
        setPresentationViewports({})
        setTeachingTrace([])
        setUsedIds(new Set())
        setPositions({})
      }
      setLiveSessionId(realSessionId)

      recordTeachingSessionStarted(
        session?.userId,
        item.id,
        activeSession.session.teachingMode || teachingMode,
        activeSession.session,
      )

      const [existingBoards, serverAnnotations, serverMoments] = await Promise.all([
        fetchSessionWhiteboards(realSessionId),
        fetchServerAnnotations(realSessionId),
        fetchServerTeachingMoments(realSessionId),
      ])
      if (!active) return
      // Recovery must fail closed: treating failed annotation/history reads
      // as empty would let autosave overwrite Django's stored teaching work.
      if (!existingBoards.ok || !serverAnnotations.ok || !serverMoments.ok) {
        setRestoreIssue('server')
        setRestoreDetail(
          [
            !existingBoards.ok && 'Whiteboards: ' + existingBoards.error,
            !serverAnnotations.ok && 'Annotations: ' + serverAnnotations.error,
            !serverMoments.ok && 'Teaching history: ' + serverMoments.error,
          ].filter(Boolean).join(' · '),
        )
        setMemorySaveState('error')
        return
      }
      if (!annotationRevisionGuard.hydrate(realSessionId, serverAnnotations.annotations)) {
        setRestoreIssue('server')
        setRestoreDetail('The Django annotation API returned invalid revision data. Check that the backend is updated and its migrations have run.')
        setMemorySaveState('error')
        return
      }
      setAnnotationConflict(false)
      const recoveryPlan = annotationRevisionGuard.recoveryPlan(checkpoint)
      if (recoveryPlan.conflictedKeys.length) {
        preserveLocalConflictCopy('checkpoint-revision-conflict', realSessionId, checkpoint)
        setRestoreIssue('checkpoint-conflict')
        setAnnotationConflict(true)
        setMemorySaveState('error')
        return
      }

      let nextBoards = existingBoards.whiteboards
      if (!nextBoards.length) {
        const created = await createServerWhiteboard(realSessionId, {
          name: 'Whiteboard 1',
          clientKey: 'board-1',
        })
        if (!active || !created.ok || !created.whiteboard) {
          setMemorySaveState('error')
          return
        }
        nextBoards = [created.whiteboard]
      }

      const stage = activeSession.session.currentStage || {}
      setFollowEnabled(stage.follow_enabled === true)
      // Only use a local board selection when its stage revision still matches.
      // Otherwise the Django board is authoritative after a conflicting save.
      const restoreStage = checkpoint && Number.isInteger(checkpoint.stageRevision) &&
        checkpoint.stageRevision === activeSession.session.revision
      const checkpointBoard = restoreStage && checkpoint?.activeBoardId && nextBoards.some(
        (board) => String(board.id) === String(checkpoint.activeBoardId),
      ) ? checkpoint.activeBoardId : null
      setBoards(nextBoards)
      setBackgroundSaveIssue('')
      setActiveBoardId(
        checkpointBoard ||
          (stage.board?.id && nextBoards.some((board) => board.id === stage.board.id)
            ? stage.board.id
            : nextBoards[0]?.id || 'board-1'),
      )

      if (stage.resource?.id) {
        const stageResourceId = String(stage.resource.id)
        const stagePage = Number(stage.page || stage.position || 1)
        setActiveId(stageResourceId)
        setPositions((current) => ({
          ...current,
          [stageResourceId]: stagePage,
        }))
        setUsedIds((current) => new Set([...current, stageResourceId]))
        if (stage.viewport) {
          setPresentationViewports((current) => ({
            ...current,
            [stageResourceId + ':' + stagePage]: normalizePresentationViewport(stage.viewport, classroomTeaching),
          }))
        }
      }
      // A checkpoint's stage must not supersede a newer Django revision.
      if (restoreStage && (checkpoint.mode === 'resource' || checkpoint.mode === 'whiteboard')) {
        setMode(checkpoint.mode)
      } else if (stage.mode) {
        setMode(stage.mode)
      } else if (!resources.length) {
        setMode('whiteboard')
      }

      if (checkpoint && !restoreStage) {
        const checkpointResource = String(checkpoint.activeId || '')
        const djangoResource = String(stage.resource?.id || stage.resource_id || '')
        const checkpointPage = Number(checkpoint.positions?.[checkpointResource] || 1)
        const djangoPage = Number(stage.page || stage.position || 1)
        const stageDiffers = checkpoint.mode !== stage.mode ||
          (checkpoint.mode === 'resource' &&
            (checkpointResource !== djangoResource || checkpointPage !== djangoPage)) ||
          (checkpoint.mode === 'whiteboard' &&
            String(checkpoint.activeBoardId || '') !== String(stage.board?.id || ''))
        if (stageDiffers) {
          // Stage changed in Django after pagehide. Keep the checkpoint for
          // review but never overwrite the newer teacher's presentation.
          preserveLocalConflictCopy('checkpoint-stage-superseded', realSessionId, checkpoint)
        }
      }

      const safeCheckpoint = checkpoint
        ? {
            ...checkpoint,
            annotations: Object.fromEntries(
              recoveryPlan.pendingKeys.map((key) => [key, checkpoint.annotations[key]]),
            ),
          }
        : null
      const nextAnnotations = mergeRecoveredAnnotations(serverAnnotations.annotations, safeCheckpoint)
      setAnnotations(nextAnnotations)
      if (restoreStage) {
        if (checkpoint.activeId) setActiveId(checkpoint.activeId)
        setPositions((current) => ({ ...current, ...(checkpoint.positions || {}) }))
        setPresentationViewports((current) => ({
          ...current, ...(checkpoint.presentationViewports || {}),
        }))
        setUsedIds(new Set(checkpoint.usedIds || []))
      }

      {
        const resourceById = new Map(resources.map((resource) => [String(resource.id), resource]))
        const boardById = new Map(nextBoards.map((board) => [String(board.id), board]))
        const trace = serverMoments.moments
          .map((moment) => {
            if (moment.kind === 'resource' && moment.resource_id) {
              const resource = resourceById.get(String(moment.resource_id))
              return {
                id: moment.client_key || 'moment-' + moment.sequence,
                kind: 'resource',
                resourceId: String(moment.resource_id),
                resourceName: resource?.name || 'Class resource',
                resourceKind: resource?.kind || resource?.type || 'pdf',
                page: Number(moment.resource_position || 1),
                viewportSnapshots: moment.viewport_snapshots || [],
                atSeconds: teachingMomentSeconds(
                  activeSession.session.startedAt, moment.created_at,
                ),
                strokes: Array.isArray(moment.strokes_snapshot) ? moment.strokes_snapshot : [],
              }
            }
            if (moment.kind === 'whiteboard' && moment.whiteboard_id) {
              const board = boardById.get(String(moment.whiteboard_id))
              return {
                id: moment.client_key || 'moment-' + moment.sequence,
                kind: 'whiteboard',
                boardId: String(moment.whiteboard_id),
                boardName: board?.name || 'Whiteboard',
                backgroundStyle: moment.background_style_snapshot || board?.backgroundStyle || 'grid',
                atSeconds: teachingMomentSeconds(
                  activeSession.session.startedAt, moment.created_at,
                ),
                strokes: Array.isArray(moment.strokes_snapshot) ? moment.strokes_snapshot : [],
              }
            }
            return null
          })
          .filter(Boolean)
        setTeachingTrace(restoreStage ? (checkpoint.teachingTrace || trace) : trace)
        if (!restoreStage) {
          setUsedIds(
            new Set(
              trace
                .filter((entry) => entry.kind === 'resource')
                .map((entry) => entry.resourceId),
            ),
          )
        }
      }

      // Reconcile a synchronous page-exit checkpoint before turning autosave
      // back on; otherwise a refresh during Django's debounce can lose marks.
      if (checkpoint) {
        for (const target of checkpointAnnotationTargets(safeCheckpoint)) {
          if (target.kind === 'resource' && !isServerUuid(target.resourceId)) continue
          if (target.kind === 'whiteboard' && !nextBoards.some(
            (board) => String(board.id) === String(target.boardId),
          )) continue
          const result = await liveWriteQueue.enqueue(() =>
            saveAnnotationsWithRevision(realSessionId, target),
          )
          if (!active) return
          if (!result.ok) {
            setMemorySaveState('error')
            return
          }
        }
        if (restoreStage) {
          const restoredResource = (checkpoint.resources || []).find(
            (resource) => String(resource.id) === String(checkpoint.activeId),
          ) || stage.resource || null
          const restoredMode = checkpoint.mode === 'whiteboard' ? 'whiteboard' : 'resource'
          const restoredPage = Number(checkpoint.positions?.[checkpoint.activeId] || 1)
          const stageResult = await liveWriteQueue.enqueue(() =>
            saveStageWithRevision(realSessionId, {
              mode: restoredMode,
              follow_enabled: stage.follow_enabled === true,
              teaching_mode: activeSession.session.teachingMode || teachingMode,
              resource: restoredResource ? {
                id: restoredResource.id, name: restoredResource.name,
                kind: restoredResource.kind, total: restoredResource.total,
              } : null,
              page: restoredPage,
              board: restoredMode === 'whiteboard' ? {
                id: checkpointBoard || nextBoards[0]?.id,
                name: nextBoards.find((board) => board.id === checkpointBoard)?.name ||
                  nextBoards[0]?.name || 'Whiteboard',
              } : null,
              annotations: restoredMode === 'whiteboard'
                ? nextAnnotations['whiteboard:' + (checkpointBoard || nextBoards[0]?.id)] || []
                : nextAnnotations[String(checkpoint.activeId) + ':' + restoredPage] || [],
              viewport: restoredMode === 'resource'
                ? checkpoint.presentationViewports?.[String(checkpoint.activeId) + ':' + restoredPage] || null
                : null,
            }),
          )
          if (!active) return
          if (!stageResult.ok) {
            preserveLocalConflictCopy('checkpoint-stage-save-failed', realSessionId, checkpoint)
            setMemorySaveState('error')
            return
          }
        }
        // Record the reconciled server versions in the shared checkpoint.
        // A second refresh must not replay stale revision baselines.
        saveClassMemoryDraft(item.id, {
          ...checkpoint,
          annotationRevisions: annotationRevisionGuard.snapshot(),
          stageRevision: stageRevisionGuard.currentRevision(),
          pagehideCheckpoint: false,
        })
      }

      const startedAt = new Date(activeSession.session.startedAt || 0).getTime()
      if (Number.isFinite(startedAt) && startedAt > 0) {
        const diffSeconds = Math.max(Math.floor((Date.now() - startedAt) / 1000), 0)
        if (diffSeconds > 8 * 3600) {
          setElapsed(Number(memoryDraft?.elapsed || 0))
        } else {
          setElapsed(diffSeconds)
        }
      }

      setRestoreIssue('')
      setRestoreDetail('')
      setMemorySaveState('saved')
      setServerHydrated(true)
    }

    hydrateServerSession()
    return () => {
      active = false
    }
  }, [serverBacked, item.id, skipRecoveryCheckpoint])

  useEffect(() => {
    if (!liveSessionId) return undefined
    if (serverBacked && !serverHydrated) return undefined
    if (!serverBacked) setMemorySaveState('saving')
    const timer = window.setTimeout(() => {
      const conflicted = stageRevisionGuard.isConflicted() ||
        annotationRevisionGuard.isConflicted()
      if (conflicted) {
        saveTeachingRecoveryCopy({
          classId: item.id, userId: session?.userId, sessionId: liveSessionId,
          draft: latestDraftRef.current, reason: 'conflict-autosave',
        })
        return
      }
      const saved = saveClassMemoryDraft(item.id, {
        ...latestDraftRef.current,
        pagehideCheckpoint: false,
      })
      if (!serverBacked) setMemorySaveState(saved ? 'saved' : 'error')
    }, 500)

    return () => window.clearTimeout(timer)
  }, [
    item.id,
    liveSessionId,
    teachingMode,
    resources,
    activeId,
    positions,
    mode,
    usedIds,
    boards,
    activeBoardId,
    annotations,
    presentationViewports,
    penColor,
    highlightColor,
    penSize,
    highlightSize,
    teachingTrace,
  ])

  useEffect(() => {
    if (!liveSessionId || elapsed <= 0 || elapsed % 10 !== 0) return
    if (serverBacked && !serverHydrated) return
    if (stageRevisionGuard.isConflicted() || annotationRevisionGuard.isConflicted()) {
      saveTeachingRecoveryCopy({
        classId: item.id, userId: session?.userId, sessionId: liveSessionId,
        draft: latestDraftRef.current, reason: 'conflict-periodic-checkpoint',
      })
      return
    }
    const saved = saveClassMemoryDraft(item.id, {
      ...latestDraftRef.current,
      pagehideCheckpoint: false,
    })
    if (!serverBacked) setMemorySaveState(saved ? 'saved' : 'error')
  }, [elapsed, teachingMode, serverBacked])

  useEffect(() => {
    if (classroomTeaching) {
      setConnectionState('stable')
      return undefined
    }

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
  }, [lowBandwidthAuto, classroomTeaching])

  useEffect(() => {
    function syncRoom(state) {
      if (!state) return
      if (liveSessionId && state.liveSessionId && state.liveSessionId !== liveSessionId) {
        if (state.status === 'live' && !serverBacked) {
          setLiveSessionId(state.liveSessionId)
        } else {
          return
        }
      } else if (!liveSessionId && state.liveSessionId) {
        setLiveSessionId(state.liveSessionId)
      }

      const now = Date.now()
      const signals = Object.values(state?.participantSignals || {})
        .filter((signal) => {
          const updated = new Date(signal.updatedAt || 0).getTime()
          return Number.isFinite(updated) && now - updated < 90000
        })
        .map((signal) => ({
          id: signal.id,
          name: signal.name || 'Student',
          initials: signal.initials || 'ST',
          status: 'online',
          hand: Boolean(signal.handRaised),
          audioActive: Boolean(signal.audioActive),
        }))

      setParticipants((current) =>
        JSON.stringify(signals) === JSON.stringify(current) ? current : signals,
      )

      if (Array.isArray(state?.questions)) {
        const openLive = state.questions
          .filter((question) => !question.answered)
          .map((question) => ({
            id: question.id,
            name: question.name || 'Student',
            question: question.text,
            time: question.time || 'just now',
            userId: question.userId,
          }))
        setQuestions((current) =>
          JSON.stringify(openLive) === JSON.stringify(current) ? current : openLive,
        )
        setAnsweredCount(state.questions.filter((question) => question.answered).length)
      }
    }

    syncRoom(getLiveRoomState(item.id))
    const unsubscribe = subscribeToLiveRoomState(item.id, syncRoom)
    const timer = window.setInterval(() => syncRoom(getLiveRoomState(item.id)), 2000)

    return () => {
      unsubscribe()
      window.clearInterval(timer)
    }
  }, [item.id, liveSessionId, serverBacked])

  const stageNavigationReady = !serverBacked || serverHydrated
  const activeResource = resources.find((resource) => resource.id === activeId) || initialResource
  const page = activeResource ? positions[activeResource.id] || 1 : 1

  const activeBoard = boards.find((board) => board.id === activeBoardId) || boards[0]
  const currentAnnotationKey = annotationKey(mode, activeResource?.id || 'none', page, activeBoardId)
  const currentStrokes = annotations[currentAnnotationKey] || EMPTY_STROKES
  const previousInkTargetRef = useRef(null)

  useEffect(() => {
    if (!serverBacked || !serverHydrated || !liveSessionId || mode === 'screen') {
      previousInkTargetRef.current = null
      return
    }
    const target = mode === 'whiteboard'
      ? isServerUuid(activeBoardId)
        ? { kind: 'whiteboard', boardId: activeBoardId, strokes: currentStrokes }
        : null
      : isServerUuid(activeResource?.id)
        ? { kind: 'resource', resourceId: activeResource.id, page, strokes: currentStrokes }
        : null
    const previous = previousInkTargetRef.current
    if (previous && previous.sessionId === liveSessionId &&
        previous.key !== currentAnnotationKey && !endingRef.current) {
      // Navigation cancels the ordinary 320ms ink debounce. Flush the page
      // being left *before* the next teaching moment is appended, so the
      // previous moment retains what was written during that visit.
      // The pen can finish on the same React render as a navigation click.
      // The cached previous.target may still contain its earlier strokes.
      // Capture the latest committed draft for the sheet being left, so
      // even an immediate switch cannot flush an outdated snapshot.
      const departingStrokes = latestDraftRef.current?.annotations?.[previous.key] ||
        previous.target.strokes
      const departingTarget = { ...previous.target, strokes: departingStrokes }
      liveWriteQueue.enqueue(() =>
        saveAnnotationsWithRevision(liveSessionId, departingTarget),
      ).then((result) => {
        if (!result.ok) setMemorySaveState('error')
      })
    }
    previousInkTargetRef.current = target
      ? { key: currentAnnotationKey, sessionId: liveSessionId, target }
      : null
  }, [serverBacked, serverHydrated, liveSessionId, currentAnnotationKey,
    currentStrokes, mode, activeResource?.id, page, activeBoardId])

  const currentViewportKey =
    mode === 'resource' && activeResource ? String(activeResource.id) + ':' + Number(page || 1) : ''
  const [documentRatios, setDocumentRatios] = useState({})
  const [stageBounds, setStageBounds] = useState(null)
  const [boardFits, setBoardFits] = useState({})
  const boardFit = boardFits[currentViewportKey] ||
    (presentationViewports?.[currentViewportKey] ? 'manual' : 'page')
  const currentViewport = classroomTeaching && currentViewportKey && boardFit !== 'manual'
    ? fitBoardDocumentViewport(stageBounds, documentRatios[currentViewportKey], activeResource.kind, boardFit)
    : normalizePresentationViewport(presentationViewports?.[currentViewportKey], classroomTeaching)
  const captureTargetKey = mode === 'resource' && (!serverBacked || serverHydrated)
    ? currentMaterialVisit(teachingTrace, activeResource?.id, page) : ''
  function recordSettledView(key, geometry, ink) {
    if (endingRef.current || stageRevisionGuard.isConflicted() || annotationRevisionGuard.isConflicted()) return
    setTeachingTrace(current => appendViewportSnapshot(current, key, geometry, ink, elapsed))
  }
  // Stable derived lists let AnnotationLayer reuse completed geometry on
  // clock/save-status renders. A real immutable ink edit invalidates both.
  const workspaceStrokes = useMemo(() =>
    mode === 'resource' ? editableAnnotationStrokes(currentStrokes, mode) : currentStrokes,
  [mode, currentStrokes])
  const legacyContentStrokes = useMemo(() =>
    mode === 'resource' ? retainedAnnotationStrokes(currentStrokes, mode) : EMPTY_STROKES,
  [mode, currentStrokes])
  function updateCurrentViewport(nextViewport) {
    if (!currentViewportKey) return
    if (classroomTeaching) setBoardFits(current => ({ ...current, [currentViewportKey]: 'manual' }))
    setPresentationViewports((current) => ({
      ...current,
      [currentViewportKey]: normalizePresentationViewport(nextViewport, classroomTeaching),
    }))
  }

  function changePresentationZoom(delta) {
    updateCurrentViewport({
      ...currentViewport,
      zoom: Number((currentViewport.zoom + delta).toFixed(2)),
    })
  }

  function fitPresentationView() {
    if (classroomTeaching) {
      setBoardFits(current => ({ ...current, [currentViewportKey]: 'page' }))
      return
    }
    updateCurrentViewport({ zoom: 1, panX: 0, panY: 0 })
  }

  function fitPresentationWidthView() {
    if (!activeResource || !currentViewportKey) return
    if (classroomTeaching) {
      setBoardFits(current => ({ ...current, [currentViewportKey]: 'width' }))
      setActiveTool('pan')
      return
    }
    const width = presentationContentWidth(documentRatios[currentViewportKey], activeResource.kind)
    updateCurrentViewport(fitPresentationViewportToWidth(width))
  }

  const availableLibraryResources = serverBacked
    ? []
    : libraryResources.filter(
        (resource) => !resources.some((deskResource) => deskResource.id === resource.id),
      )

  useEffect(() => {
    if (serverBacked && !serverHydrated) return
    if (mode === 'resource' && !activeResource) return

    const entry =
      mode === 'whiteboard'
        ? {
            id: 'trace-' + Date.now(),
            kind: 'whiteboard',
            boardId: activeBoardId,
            boardName: activeBoard?.name || 'Whiteboard',
            atSeconds: elapsed,
            strokes: currentStrokes,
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
              strokes: currentStrokes,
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

      if (same) return current
      const nextEntry = {
        ...entry,
        id: 'moment-' + (current.length + 1),
      }
      return [...current, nextEntry]
    })
  }, [mode, activeResource?.id, activeResource?.name, activeResource?.kind, page, activeBoardId, activeBoard?.name])

  useEffect(() => {
    setTeachingTrace((current) => {
      if (!current.length) return current
      const last = current[current.length - 1]
      const matches =
        (mode === 'resource' &&
          last.kind === 'resource' &&
          last.resourceId === activeResource?.id &&
          Number(last.page || 1) === Number(page || 1)) ||
        (mode === 'whiteboard' && last.kind === 'whiteboard' && last.boardId === activeBoardId)

      if (!matches) return current
      if (JSON.stringify(last.strokes || []) === JSON.stringify(currentStrokes)) return current
      return [...current.slice(0, -1), { ...last, strokes: currentStrokes }]
    })
  }, [mode, activeResource?.id, page, activeBoardId, currentStrokes])

  useEffect(() => {
    if (!serverBacked || !liveSessionId || !serverHydrated || !teachingTrace.length) return
    if (endingRef.current ||
        stageRevisionGuard.isConflicted() || annotationRevisionGuard.isConflicted()) return

    const entry = teachingTrace[teachingTrace.length - 1]
    if (entry.kind === 'screen') return
    if (entry.kind === 'resource' && !isServerUuid(entry.resourceId)) return
    if (entry.kind === 'whiteboard' && !isServerUuid(entry.boardId)) return

    liveWriteQueue.enqueue(() =>
      appendServerTeachingMoment(liveSessionId, {
        ...entry,
        clientKey: entry.id,
      }),
    ).then((result) => {
      if (!result.ok) setMemorySaveState('error')
    })
  }, [serverBacked, liveSessionId, serverHydrated, teachingTrace.length])

  useEffect(() => {
    if (!serverBacked || !liveSessionId || !serverHydrated || mode === 'screen') return undefined
    if (mode === 'resource' && !isServerUuid(activeResource?.id)) return undefined
    if (mode === 'whiteboard' && !isServerUuid(activeBoardId)) return undefined

    const timer = window.setTimeout(() => {
      if (endingRef.current) return
      liveWriteQueue.enqueueLatest(liveSessionId + '/ink/' + currentAnnotationKey, () =>
        saveAnnotationsWithRevision(
          liveSessionId,
          mode === 'whiteboard'
            ? {
                kind: 'whiteboard',
                boardId: activeBoardId,
                strokes: currentStrokes,
              }
            : {
                kind: 'resource',
                resourceId: activeResource.id,
                page,
                strokes: currentStrokes,
              },
        ),
      ).then((result) => {
        if (!result.ok) setMemorySaveState('error')
      })
    }, 320)

    return () => window.clearTimeout(timer)
  }, [
    serverBacked,
    liveSessionId,
    serverHydrated,
    mode,
    activeResource?.id,
    page,
    activeBoardId,
    currentStrokes,
  ])

  useEffect(() => {
    if (serverBacked && !serverHydrated) return undefined
    const timer = window.setTimeout(() => {
      publishLiveRoomState(item.id, {
        liveSessionId,
        teachingMode,
        followEnabled,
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
        viewport: mode === 'resource' ? currentViewport : null,
      })
    }, 45)

    return () => window.clearTimeout(timer)
  }, [item.id, liveSessionId, followEnabled, teachingMode, mode, activeResource?.id, activeResource?.name, activeResource?.kind, activeResource?.total, page, activeBoardId, activeBoard?.name, currentStrokes, currentViewport.zoom, currentViewport.panX, currentViewport.panY])

  useEffect(() => {
    if (!serverBacked || !liveSessionId || !serverHydrated) return undefined

    const revision = ++saveRevisionRef.current
    // Quick autosaves should not make the header flicker. Only show Saving
    // when the newest edit really takes long enough to be noticeable.
    const statusTimer = window.setTimeout(() => {
      if (!endingRef.current && saveRevisionRef.current === revision) {
        setMemorySaveState((current) => current === 'error' ? current : 'saving')
      }
    }, 750)
    const timer = window.setTimeout(async () => {
      if (endingRef.current) return
      const result = await liveWriteQueue.enqueueLatest(liveSessionId + '/stage/' + currentAnnotationKey, () =>
        saveStageWithRevision(liveSessionId, {
          mode,
          teaching_mode: teachingMode, follow_enabled: followEnabled,
          resource: activeResource
            ? {
                id: activeResource.id,
                name: activeResource.name,
                kind: activeResource.kind,
                total: activeResource.total,
              }
            : null,
          page,
          board:
            mode === 'whiteboard'
              ? { id: activeBoardId, name: activeBoard?.name || 'Whiteboard' }
              : null,
          annotations: currentStrokes,
        viewport: mode === 'resource' ? currentViewport : null,
          viewportUpdates: buildViewportUpdates(teachingTrace.filter(entry => isServerUuid(entry.resourceId))),
        }),
      )
      window.clearTimeout(statusTimer)
      if (!result.ok) setMemorySaveState('error')
      else if (saveRevisionRef.current === revision) {
        stageAckRevisionRef.current = revision
        // The stage PATCH may complete while the ink debounce is still
        // pending. Report Saved only after both have reached Django.
        setMemorySaveState((current) => current === 'error' ? current :
          annotationRevisionGuard.hasUnsavedAnnotations(latestDraftRef.current?.annotations || {})
            ? 'saving' : 'saved')
      }
    }, 220)

    return () => {
      window.clearTimeout(timer)
      window.clearTimeout(statusTimer)
    }
  }, [
    serverBacked,
    liveSessionId,
    serverHydrated,
    followEnabled,
    teachingMode,
    mode,
    activeResource?.id,
    activeResource?.name,
    activeResource?.kind,
    activeResource?.total,
    page,
    activeBoardId,
    activeBoard?.name,
    currentStrokes,
    currentViewport.zoom,
    currentViewport.panX,
    currentViewport.panY,
    teachingTrace,
  ])

  function installAnnotationSnapshot(key, strokes) {
    const next = { ...annotationsRef.current, [key]: strokes }
    annotationsRef.current = next
    // Page-exit checkpoints can fire before React's next commit.
    if (latestDraftRef.current) latestDraftRef.current.annotations = next
    setAnnotations(next)
    if (serverBacked) {
      setMemorySaveState((state) => state === 'error' ? state : 'saving')
    }
  }

  function commitAnnotationEdit(nextStrokes, key = currentAnnotationKey) {
    const before = annotationsRef.current[key] || EMPTY_STROKES
    if (nextStrokes === before) return
    const history = annotationHistoryRef.current
    history.undo[key] = [...(history.undo[key] || []), before].slice(-40)
    history.redo[key] = []
    installAnnotationSnapshot(key, nextStrokes)
  }

  function addStroke(stroke) {
    const before = annotationsRef.current[currentAnnotationKey] || EMPTY_STROKES
    commitAnnotationEdit([...before, stroke])
  }

  function commitEraserGesture(remainingEditable) {
    const before = annotationsRef.current[currentAnnotationKey] || EMPTY_STROKES
    const next = [...retainedAnnotationStrokes(before, mode), ...remainingEditable]
    commitAnnotationEdit(next)
  }

  function undoCurrentAnnotation() {
    const key = currentAnnotationKey
    const current = annotationsRef.current[key] || EMPTY_STROKES
    const history = annotationHistoryRef.current
    const undo = history.undo[key] || []
    let previous
    if (undo.length) {
      previous = undo.pop()
    } else {
      // Existing saved annotations still support Undo after a reload.
      const editable = editableAnnotationStrokes(current, mode)
      if (!editable.length) return
      const removed = editable[editable.length - 1]
      previous = current.filter((stroke) => stroke !== removed)
    }
    history.redo[key] = [...(history.redo[key] || []), current].slice(-40)
    installAnnotationSnapshot(key, previous)
  }

  function redoCurrentAnnotation() {
    const key = currentAnnotationKey
    const history = annotationHistoryRef.current
    const redo = history.redo[key] || []
    if (!redo.length) return
    const current = annotationsRef.current[key] || EMPTY_STROKES
    const next = redo.pop()
    history.undo[key] = [...(history.undo[key] || []), current].slice(-40)
    installAnnotationSnapshot(key, next)
  }

  function clearCurrentAnnotations() {
    const before = annotationsRef.current[currentAnnotationKey] || EMPTY_STROKES
    if (!editableAnnotationStrokes(before, mode).length) return
    commitAnnotationEdit(retainedAnnotationStrokes(before, mode))
  }

  function addLibraryResource(resource) {
    const liveResource = libraryToLiveResource(resource)
    setResources((current) => [...current, liveResource])
    setPositions((current) => ({ ...current, [liveResource.id]: liveResource.position }))
    setResourceModalOpen(false)
    selectResource(liveResource.id)
  }

  function selectResource(resourceId) {
    // Server restoration is authoritative. Do not allow early navigation
    // to be silently overwritten by the asynchronous hydrate response.
    if (serverBacked && !serverHydrated) return
    setImageReading(false)
    setActiveId(resourceId)
    setMode('resource')
    setUsedIds((current) => new Set([...current, resourceId]))
  }

  function openWhiteboard(boardId = activeBoardId) {
    if (serverBacked && !serverHydrated) return
    setImageReading(false)
    setActiveBoardId(boardId)
    setMode('whiteboard')
  }

  async function changeWhiteboardBackground(choice) {
    const style = normalizeWhiteboardBackground(choice)
    const board = boards.find((entry) => String(entry.id) === String(activeBoardId))
    if (!board || style === normalizeWhiteboardBackground(board.backgroundStyle) || backgroundUpdating) return
    if (serverBacked && (!serverHydrated || stageRevisionGuard.isConflicted() ||
      annotationRevisionGuard.isConflicted())) {
      setBackgroundSaveIssue('The lesson must finish loading and be conflict-free before changing its background.')
      return
    }

    setBackgroundSaveIssue('')
    setBoards((current) => current.map((entry) =>
      entry.id === board.id ? { ...entry, backgroundStyle: style } : entry))
    if (!serverBacked) return

    setBackgroundUpdating(true)
    const result = await liveWriteQueue.enqueue(() =>
      updateServerWhiteboardBackground(
        liveSessionId, board.id, style, Number(board.backgroundRevision || 0),
      ),
    )
    if (result.ok) {
      setBoards((current) => current.map((entry) =>
        entry.id === board.id
          ? { ...entry, backgroundStyle: result.board.backgroundStyle,
              backgroundRevision: result.board.backgroundRevision }
          : entry))
    } else {
      setBoards((current) => current.map((entry) =>
        entry.id === board.id ? { ...entry, backgroundStyle: board.backgroundStyle || 'grid' } : entry))
      setBackgroundSaveIssue(result.error || 'Could not save this whiteboard background.')
      setMemorySaveState('error')
    }
    setBackgroundUpdating(false)
  }

  async function addWhiteboard() {
    if (serverBacked && !serverHydrated) return
    const number = boards.length + 1
    const name = 'Whiteboard ' + number
    const backgroundStyle = normalizeWhiteboardBackground(activeBoard?.backgroundStyle)

    if (serverBacked && liveSessionId) {
      const result = await liveWriteQueue.enqueue(() =>
        createServerWhiteboard(liveSessionId, {
          name,
          clientKey: 'board-' + number,
          backgroundStyle,
        }),
      )
      if (!result.ok || !result.whiteboard) {
        setMemorySaveState('error')
        return
      }

      const board = result.whiteboard
      setBoards((current) =>
        current.some((item) => item.id === board.id) ? current : [...current, board],
      )
      setActiveBoardId(board.id)
      setMode('whiteboard')
      return
    }

    const board = {
      id: 'board-' + Date.now(),
      name, backgroundStyle,
    }
    setBoards((current) => [...current, board])
    setActiveBoardId(board.id)
    setMode('whiteboard')
  }

  function changeBoard(delta) {
    if (serverBacked && !serverHydrated) return
    const index = Math.max(boards.findIndex((board) => board.id === activeBoardId), 0)
    const nextIndex = Math.min(Math.max(index + delta, 0), boards.length - 1)
    const nextBoard = boards[nextIndex]
    if (nextBoard) openWhiteboard(nextBoard.id)
  }

  function changePage(delta) {
    if ((serverBacked && !serverHydrated) || !activeResource) return
    setPositions((current) => {
      const next = Math.min(Math.max((current[activeResource.id] || 1) + delta, 1), activeResource.total)
      return { ...current, [activeResource.id]: next }
    })
  }

  // Only functional state updates; no captured lesson or timer values.
  const handleDocumentInfo = useCallback((info) => {
    const resourceId = String(info?.resourceId || '')
    const pageCount = Math.max(Number(info?.pageCount || 1), 1)
    if (!resourceId) return

    const ratio = Number(info?.aspectRatio)
    const key = resourceId + ':' + Number(info?.documentPage || 1)
    if (Number.isFinite(ratio) && ratio > 0) {
      setDocumentRatios((current) =>
        current[key] === ratio ? current : { ...current, [key]: ratio },
      )
    }

    setResources((current) => {
      let changed = false
      const next = current.map((resource) => {
        if (String(resource.id) !== resourceId ||
            (Number(resource.total || 1) === pageCount && Number(resource.pageCount) === pageCount)) {
          return resource
        }
        changed = true
        return { ...resource, total: pageCount, pageCount }
      })
      return changed ? next : current
    })

    setPositions((current) => {
      const currentPage = Number(current[resourceId] || 1)
      const clamped = Math.min(Math.max(currentPage, 1), pageCount)
      if (currentPage === clamped) return current
      return { ...current, [resourceId]: clamped }
    })
  }, [])

  function lowerHand(participantId) {
    setParticipants((current) =>
      current.map((participant) =>
        participant.id === participantId ? { ...participant, hand: false } : participant,
      ),
    )
    const room = getLiveRoomState?.(item.id)
    if (room?.participantSignals?.[participantId]) {
      publishLiveRoomState(item.id, {
        liveSessionId,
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
    if (question?.userId) resolveLiveQuestion(item.id, questionId, liveSessionId)
  }

  async function retryClassroomSaves() {
    if (!serverBacked || !serverHydrated || !liveSessionId ||
        retrySavingRef.current || endingRef.current) return
    if (stageRevisionGuard.isConflicted() || annotationRevisionGuard.isConflicted()) {
      setSaveRetryError('This tab has a revision conflict. Keep its recovery copy; do not overwrite the other tab.')
      return
    }

    retrySavingRef.current = true
    setRetrySaving(true)
    setSaveRetryError('')
    setMemorySaveState('saving')
    // Capture a consistent point in the teacher's edits; changes made during
    // the retry remain Saving and are picked up by the normal autosave effects.
    const initialSaveRevision = saveRevisionRef.current
    const momentCopies = teachingTrace
      .filter((entry) =>
        (entry.kind === 'resource' && isServerUuid(entry.resourceId)) ||
        (entry.kind === 'whiteboard' && isServerUuid(entry.boardId)))
      .map((entry) => ({ ...entry, clientKey: entry.id }))
    const targets = checkpointAnnotationTargets({ annotations }).filter((target) =>
      target.kind === 'whiteboard'
        ? isServerUuid(target.boardId)
        : isServerUuid(target.resourceId))
    const currentStage = {
      mode,
      teaching_mode: teachingMode, follow_enabled: followEnabled,
      resource: activeResource
        ? {
            id: activeResource.id, name: activeResource.name,
            kind: activeResource.kind, total: activeResource.total,
          } : null,
      page,
      board: mode === 'whiteboard'
        ? { id: activeBoardId, name: activeBoard?.name || 'Whiteboard' } : null,
      annotations: currentStrokes,
      viewport: mode === 'resource' ? currentViewport : null,
      viewportUpdates: buildViewportUpdates(teachingTrace.filter(entry => isServerUuid(entry.resourceId))),
    }

    try {
      const result = await retryTeachingSaves({
        sessionId: liveSessionId,
        queue: liveWriteQueue,
        moments: momentCopies,
        annotationTargets: targets,
        stage: currentStage,
        appendMoment: appendServerTeachingMoment,
        saveAnnotation: saveAnnotationsWithRevision,
        saveStage: saveStageWithRevision,
        isConflicted: () => stageRevisionGuard.isConflicted() ||
          annotationRevisionGuard.isConflicted(),
      })
      if (!result.ok) {
        setMemorySaveState('error')
        setSaveRetryError(result.error || 'Django could not save your changes. Please retry.')
      } else if (
        saveRevisionRef.current === initialSaveRevision &&
        !annotationRevisionGuard.hasUnsavedAnnotations(latestDraftRef.current?.annotations || {})
      ) {
        stageAckRevisionRef.current = initialSaveRevision
        setMemorySaveState('saved')
      } else {
        // New handwriting/position edits happened during the retry; avoid
        // claiming those later changes have reached Django.
        setMemorySaveState('saving')
      }
    } finally {
      retrySavingRef.current = false
      setRetrySaving(false)
    }
  }

  async function endSession() {
    if (retrySavingRef.current) {
      setEndError('Wait for the classroom save retry to finish before ending the lesson.')
      return
    }
    if (endingRef.current) return
    endingRef.current = true
    setEndProgress('Saving pending changes…')
    setEndSaving(true)
    setEndError('')

    const resourceById = new Map(resources.map((resource) => [resource.id, resource]))
    const memoryTrace = teachingTrace
      .map((entry) => ({
        ...entry,
        strokes: resolveTeachingMomentStrokes(entry, annotations),
      }))
      .filter((entry) => {
        if (entry.kind === 'whiteboard') return true
        if (entry.kind !== 'resource') return false

        const resource = resourceById.get(entry.resourceId)
        return isResourceEligibleForClassMemory(resource)
      })

    const resourceArtifacts = memoryTrace
      .filter((entry) => entry.kind === 'resource')
      .map((entry) => {
        const resource = resourceById.get(entry.resourceId) || {
          id: entry.resourceId,
          name: entry.resourceName,
          kind: entry.resourceKind,
        }

        return {
          id: 'artifact-' + entry.id,
          momentId: entry.id,
          resourceId: entry.resourceId,
          resourceName: entry.resourceName,
          resourceKind: entry.resourceKind,
          page: entry.page || 1,
          contextSnapshot: buildTeachingContextSnapshot(resource, entry.page || 1),
          strokes: entry.strokes || [],
        }
      })

    const usedBoardIds = new Set(
      memoryTrace.filter((entry) => entry.kind === 'whiteboard').map((entry) => entry.boardId),
    )
    const whiteboards = boards
      .map((board) => ({
        ...board,
        strokes: annotations['whiteboard:' + board.id] || [],
      }))
      .filter((board) => usedBoardIds.has(board.id) || board.strokes.length)

    const contextualTopic = resourceArtifacts
      .map((artifact) => artifact?.contextSnapshot?.title)
      .find((title) => String(title || '').trim())

    const completedSession = {
      id: 'session-' + Date.now(),
      classId: item.id,
      memoryVersion: 3,
      preservation: 'captured-classroom-context',
      topic: contextualTopic || item.nextClass?.topic || item.nextTopic || item.subject || 'Class session',
      teacherName: session?.name || 'Teacher',
      teachingMode,
      endedAt: new Date().toISOString(),
      durationSeconds: elapsed,
      participantCount: participants.length,
      liveFollowerCount: participants.length,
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
      teachingTrace: memoryTrace,
      resourceArtifacts,
      whiteboards,
    }

    if (serverBacked && liveSessionId) {
      setMemorySaveState('saving')
      await liveWriteQueue.drain()
      // Do not end and commit a lesson from a tab that has lost the stage
      // revision race. Keep its unsaved work visible for the teacher.
      if (stageRevisionGuard.isConflicted()) {
        setMemorySaveState('error')
        setEndError(
          'Another tab or device updated this lesson. This tab cannot safely end the class. ' +
          'Keep this tab open and return to the active teaching tab.',
        )
        endingRef.current = false
        setEndSaving(false)
        return
      }
      if (annotationRevisionGuard.isConflicted()) {
        setMemorySaveState('error')
        setEndError(
          'Handwriting on this lesson was changed in another tab or device. ' +
          'Your local marks have been retained; do not end the class from this tab.',
        )
        endingRef.current = false
        setEndSaving(false)
        return
      }

      const persistableMoments = teachingTrace.filter((entry) => {
        if (entry.kind === 'resource') return isServerUuid(entry.resourceId)
        if (entry.kind === 'whiteboard') return isServerUuid(entry.boardId)
        return false
      })

      setEndProgress('Saving lesson history…')
      const momentResults = []
      for (const entry of persistableMoments) {
        const result = await liveWriteQueue.enqueue(() =>
          appendServerTeachingMoment(liveSessionId, {
            ...entry,
            clientKey: entry.id,
          }),
        )
        momentResults.push(result)
        if (!result.ok) break
      }
      if (momentResults.some((result) => !result.ok)) {
        const failed = momentResults.find((result) => !result.ok)
        setMemorySaveState('error')
        setEndError(
          (failed?.error ? failed.error + ' ' : '') +
          'Kakshya could not finish saving the teaching sequence. Keep the class open and try again.',
        )
        endingRef.current = false
        setEndSaving(false)
        return
      }

      const annotationTargets = Object.entries(annotations)
        .map(([key, strokes]) => {
          if (key.startsWith('whiteboard:')) {
            const boardId = key.slice('whiteboard:'.length)
            return isServerUuid(boardId)
              ? { kind: 'whiteboard', boardId, strokes }
              : null
          }

          const separator = key.lastIndexOf(':')
          if (separator < 1) return null
          const resourceId = key.slice(0, separator)
          const resourcePage = Number(key.slice(separator + 1) || 1)
          return isServerUuid(resourceId)
            ? { kind: 'resource', resourceId, page: resourcePage, strokes }
            : null
        })
        .filter(Boolean)

      setEndProgress('Saving handwriting…')
      const annotationResults = []
      for (const target of annotationTargets) {
        const result = await liveWriteQueue.enqueue(() =>
          saveAnnotationsWithRevision(liveSessionId, target),
        )
        annotationResults.push(result)
        if (!result.ok) break
      }
      if (annotationResults.some((result) => !result.ok)) {
        const failed = annotationResults.find((result) => !result.ok)
        setMemorySaveState('error')
        setEndError(
          (failed?.error ? failed.error + ' ' : '') +
          'Kakshya could not finish saving the annotations. Keep the class open and try again.',
        )
        endingRef.current = false
        setEndSaving(false)
        return
      }

      setEndProgress('Saving the final view…')
      const finalStage = await liveWriteQueue.enqueue(() =>
        saveStageWithRevision(liveSessionId, {
          mode,
          teaching_mode: teachingMode, follow_enabled: followEnabled,
          resource: activeResource
            ? {
                id: activeResource.id,
                name: activeResource.name,
                kind: activeResource.kind,
                total: activeResource.total,
              }
            : null,
          page,
          board:
            mode === 'whiteboard'
              ? { id: activeBoardId, name: activeBoard?.name || 'Whiteboard' }
              : null,
          annotations: currentStrokes,
        viewport: mode === 'resource' ? currentViewport : null,
          viewportUpdates: buildViewportUpdates(teachingTrace.filter(entry => isServerUuid(entry.resourceId))),
        }),
      )
      if (!finalStage.ok && !finalStage.ended) {
        setMemorySaveState('error')
        setEndError((finalStage.error ? finalStage.error + ' ' : '') + 'Kakshya could not save the final teaching position. Keep the class open and try again.')
        endingRef.current = false
        setEndSaving(false)
        return
      }

      setEndProgress('Finishing Class Memory…')
      const ended = await endServerTeachingSession(liveSessionId, {
        title: contextualTopic || item.nextClass?.topic || item.nextTopic || item.subject || 'Class session',
      })
      if (!ended.ok || !ended.memory) {
        setMemorySaveState('error')
        setEndError(ended.error || 'Kakshya could not commit this Class Memory. Keep the class open and try again.')
        endingRef.current = false
        setEndSaving(false)
        return
      }

      const serverSummary = {
        ...ended.memory,
        teacherName: session?.name || 'Teacher',
        participantCount: participants.length,
        liveFollowerCount: participants.length,
        totalStudents: item.students,
        resourcesUsed: usedIds.size,
        usedResourceIds: [...usedIds],
        lastResourceId: completedSession.lastResourceId,
        lastResourceName: completedSession.lastResourceName,
        lastPosition: completedSession.lastPosition,
        resourcePositions: positions,
      }

      setMemorySaveState('saved')
      clearClassMemoryDraft(item.id)
      endLiveRoom(item.id, liveSessionId)
      endTeachingSession(getAuthSession()?.userId, item.id)

      navigate('/classes/' + item.id + '/live/summary', {
        replace: true,
        state: serverSummary,
      })
      return
    }

    const savedSession = saveClassSession(completedSession)
    if (!savedSession) {
      setEndError('Kakshya could not save this class memory. Keep the class open and try again.')
      endingRef.current = false
        setEndSaving(false)
      return
    }

    clearClassMemoryDraft(item.id)
    endLiveRoom(item.id, liveSessionId)
    endTeachingSession(getAuthSession()?.userId, item.id)

    navigate('/classes/' + item.id + '/live/summary', {
      replace: true,
      state: completedSession,
    })
  }

  // Keyboard shortcuts reuse the toolbar's existing actions and respect
  // focused editors, other dialogs and the image reading view.
  useEffect(() => {
    if (!classroomTeaching) return undefined
    function handleTeachingKeydown(event) {
      if (presentationFocus && event.key === 'Escape' &&
          !shortcutsOpen && !endOpen && !resourceModalOpen &&
          !['INPUT', 'SELECT', 'TEXTAREA'].includes(event.target?.tagName)) {
        event.preventDefault()
        exitPresentationFocus()
        return
      }
      if (!shortcutsOpen && (endOpen || resourceModalOpen)) return
      const action = resolveTeachingShortcut(event, {
        helpOpen: shortcutsOpen, mode, imageReading,
      })
      if (!action) return
      // Keyboard navigation is subject to the same hydration gate as the
      // visible desk controls. Help and materials visibility are harmless.
      if (!stageNavigationReady && !['open-help', 'close-help', 'materials'].includes(action)) return
      event.preventDefault()
      switch (action) {
        case 'close-help': setShortcutsOpen(false); break
        case 'open-help': setShortcutsOpen(true); break
        case 'next': mode === 'whiteboard' ? changeBoard(1) : changePage(1); break
        case 'previous': mode === 'whiteboard' ? changeBoard(-1) : changePage(-1); break
        case 'present': showPresentation(); break
        case 'whiteboard': showWhiteboard(); break
        case 'materials':
          if (classroomTeaching) focusMaterialSelectRef.current?.click()
          else toggleMaterials()
          break
        case 'fit': fitPresentationView(); break
        case 'fit-width': fitPresentationWidthView(); break
        case 'undo': undoCurrentAnnotation(); break
        case 'redo': redoCurrentAnnotation(); break
        case 'pointer': setActiveTool('pointer'); break
        case 'pan': setActiveTool('pan'); break
        case 'pen': setActiveTool('pen'); break
        case 'highlight': setActiveTool('highlight'); break
        case 'eraser': setActiveTool('eraser'); break
        default: break
      }
    }
    window.addEventListener('keydown', handleTeachingKeydown)
    return () => window.removeEventListener('keydown', handleTeachingKeydown)
  }, [classroomTeaching, presentationFocus, shortcutsOpen, endOpen, resourceModalOpen,
    mode, imageReading, showPresentation, showWhiteboard, toggleMaterials,
    stageNavigationReady, changeBoard, changePage, fitPresentationView, fitPresentationWidthView,
    undoCurrentAnnotation, redoCurrentAnnotation])

  // A server-backed desk is not ready for ink until Django annotations
  // and any browser recovery checkpoint have been reconciled. Showing the
  // SVG early lets a gesture be overwritten by hydration a moment later.
  const stageAnnotationLayer =
    mode !== 'screen' && (!serverBacked || serverHydrated) ? (
      <AnnotationLayer
        tool={activeTool}
        color={activeTool === 'highlight' ? highlightColor : penColor}
        width={activeTool === 'highlight' ? highlightSize : penSize}
        opacity={activeTool === 'highlight' ? (classroomTeaching ? 0.32 : 0.3) : 0.95}
        strokes={mode === 'resource' ? workspaceStrokes : currentStrokes}
        space={mode === 'resource' ? 'workspace-v2' : null}
        targetKey={currentAnnotationKey}
        onAddStroke={addStroke}
        onEraseCommit={commitEraserGesture}
        eraserRadius={eraserRadius} boardTouch={classroomTeaching} palmErase={palmErase}
      />
    ) : null

  return (
    <div ref={focusRootRef} className="teaching-room live-room-enter flex h-screen supports-[height:100dvh]:h-dvh w-full max-w-[100vw] overflow-hidden bg-[#F4F7FB]">
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {classroomTeaching && <h1 className="sr-only">{item.name || item.title}</h1>}
        {!classroomTeaching ? <LiveTopBar
          item={item}
          elapsed={elapsed}
          participantCount={participants.length}
          followEnabled={followEnabled}
          onToggleFollow={() => setFollowEnabled(value => !value)}
          totalStudents={item.students}
          connectionState={connectionState}
          teachingMode={teachingMode}
          memorySaveState={memorySaveState}
          canEnd={!serverBacked || serverHydrated}
          onEnd={() => {
            if (!serverBacked || serverHydrated) setEndOpen(true)
          }}
          materialsOpen={materialsOpen}
          materialsCount={resources.length}
          onToggleMaterials={toggleMaterials}
          onFocus={enterPresentationFocus}
          focusButtonRef={focusEnterButtonRef}
          onPresent={showPresentation}
          onWhiteboard={showWhiteboard}
          onShowShortcuts={showShortcutHelp}
          stageMode={mode}
          navigationDisabled={!stageNavigationReady}
        /> : null}

        {!historyNoticeDismissed && teachingTrace.some(entry => entry.viewportCaptureLimited) && (
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line bg-subtle px-4 text-[12px] text-muted">
            <span role="status">Replay has reached its view limit. You can keep writing and saving.</span>
            <button type="button" onClick={() => setHistoryNoticeDismissed(true)}
              className="focus-ring min-h-9 font-semibold text-brand">Dismiss</button>
          </div>
        )}
        {serverBacked && serverHydrated && memorySaveState === 'error' &&
          !stageConflict && !annotationConflict && !backgroundSaveIssue ? (
          <div role="alert" className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-danger/20 bg-danger-soft px-3 py-2 text-[12px] text-danger sm:px-5">
            <div>
              <span className="font-semibold">Some lesson changes may be unsaved.</span>{' '}
              Check your connection and retry. Keep this tab open.
              {saveRetryError ? <span className="block font-medium">{saveRetryError}</span> : null}
            </div>
            <button type="button" onClick={retryClassroomSaves} disabled={retrySaving}
              className="focus-ring min-h-9 rounded-[8px] border border-danger/30 bg-white px-3 font-semibold text-danger hover:bg-danger-soft disabled:cursor-wait disabled:opacity-60">
              {retrySaving ? 'Retrying saves…' : 'Retry saves'}
            </button>
          </div>
        ) : null}

        <div
          className={
            'grid min-h-0 flex-1 overflow-hidden grid-cols-1 ' +
            (classroomTeaching ? '' : 'lg:grid-cols-[220px_minmax(0,1fr)] xl:grid-cols-[220px_minmax(0,1fr)_276px]')
          }
        >
        {!classroomTeaching ? <DeskRail
          resources={resources}
          positions={positions}
          activeId={activeId}
          onSelect={selectResource}
          boards={boards}
          activeBoardId={activeBoardId}
          onWhiteboard={openWhiteboard}
          onAddWhiteboard={addWhiteboard}
          allowAddResources={!serverBacked}
          onAddResource={() => setResourceModalOpen(true)}
          mode={mode}
          navigationDisabled={!stageNavigationReady}
        /> : null}

        <main className={'flex min-h-0 min-w-0 flex-col overflow-hidden bg-[#F5F7FA] ' +
          (classroomTeaching ? 'pb-0' : 'pb-[74px]')}>
          <PresenterToolbar
            mode={mode}
            classroom={classroomTeaching}
            focusMode={presentationFocus && classroomTeaching}
            boardDock={classroomTeaching} dockTarget={dockTarget}
            boardActive={stageNavigationReady} boardFit={boardFit}
            palmErase={palmErase} onPalmEraseChange={setPalmErase}
            maxViewZoom={classroomTeaching ? BOARD_MAX_ZOOM : 2.5}
            onGoToPage={value => changePage(value - page)}
            boardOptions={{
              onHelp: showShortcutHelp,
              fullscreen: presentationFocus,
              onFullscreen: presentationFocus ? exitPresentationFocus : enterPresentationFocus,
              followEnabled, onToggleFollow: () => setFollowEnabled(value => !value),
              followDisabled: !stageNavigationReady || endSaving,
              saveState: memorySaveState,
              presentOnly: mode === 'resource' && activeResource?.visibility === 'present-only',
              onAdd: !serverBacked ? () => setResourceModalOpen(true) : undefined,
            }}
            imageReadingAvailable={classroomTeaching && activeResource?.kind === 'image' && isServerUuid(activeResource?.id)}
            imageReading={imageReading}
            onToggleImageReading={() => setImageReading((current) => !current)}
            resource={activeResource}
            resources={resources}
            boards={boards}
            activeId={activeId}
            activeBoardId={activeBoardId}
            onSelectResource={selectResource}
            onSelectBoard={openWhiteboard}
            navigationDisabled={!stageNavigationReady}
            page={page}
            onPrevious={() => changePage(-1)}
            onNext={() => changePage(1)}
            boardName={activeBoard?.name || 'Whiteboard'}
            boardIndex={Math.max(boards.findIndex((board) => board.id === activeBoardId), 0)}
            boardCount={boards.length}
            onPreviousBoard={() => changeBoard(-1)}
            onNextBoard={() => changeBoard(1)}
            onNewBoard={addWhiteboard}
            boardBackground={activeBoard?.backgroundStyle || 'grid'}
            onBoardBackgroundChange={changeWhiteboardBackground}
            backgroundUpdating={backgroundUpdating || (serverBacked && !serverHydrated)}
            activeTool={activeTool}
            onToolChange={setActiveTool}
            penColor={penColor}
            highlightColor={highlightColor}
            penSize={penSize}
            highlightSize={highlightSize}
            eraserRadius={eraserRadius}
            onEraserRadiusChange={setEraserRadius}
            onPenColorChange={setPenColor}
            onHighlightColorChange={setHighlightColor}
            onPenSizeChange={setPenSize}
            onHighlightSizeChange={setHighlightSize}
            onUndo={undoCurrentAnnotation}
            onRedo={redoCurrentAnnotation}
            onClear={clearCurrentAnnotations}
            canUndo={Boolean(annotationHistoryRef.current.undo[currentAnnotationKey]?.length) ||
              (mode === 'resource' ? workspaceStrokes : currentStrokes).length > 0}
            canRedo={Boolean(annotationHistoryRef.current.redo[currentAnnotationKey]?.length)}
            viewZoom={currentViewport.zoom}
            onZoomOut={() => changePresentationZoom(-0.25)}
            onZoomIn={() => changePresentationZoom(0.25)}
            onFitView={fitPresentationView}
            onFitWidthView={fitPresentationWidthView}
          />

          {backgroundSaveIssue ? (
            <p role="alert" className="mx-3 mt-2 rounded-[8px] border border-danger/30 bg-danger-soft px-3 py-2 text-[12px] font-semibold text-danger">
              {backgroundSaveIssue}
            </p>
          ) : null}

          {annotationConflict ? (
            <div role="alert" className="mx-3 mt-3 rounded-[9px] border border-danger/30 bg-danger-soft px-3 py-2.5 text-[12px] font-semibold text-danger">
              Handwriting changed in another tab or device. Saving is paused here to protect the
              newer strokes. Your local draft has not been discarded. Do not refresh this tab
              until you have checked the other tab.
            </div>
          ) : null}

          {recoveryCopy ? (
            <TeachingConflictRecoveryPanel
              copy={recoveryCopy}
              error={recoveryError}
              onDownload={exportLocalConflictCopy}
            />
          ) : null}

          {stageConflict ? (
            <div role="alert" className="mx-3 mt-3 rounded-[9px] border border-danger/30 bg-danger-soft px-3 py-2.5 text-[12px] font-semibold text-danger">
              Another tab or device updated this lesson. Saving has stopped here so this tab
              cannot overwrite newer work. Keep this tab open and return to the active tab;
              changes made here may not have reached Django.
            </div>
          ) : null}

          {serverBacked && !serverHydrated && memorySaveState === 'error' ? (
            <div role="alert" className="mx-3 mt-3 rounded-[9px] border border-danger/30 bg-danger-soft px-3 py-3 text-[12px] font-medium text-danger">
              {restoreIssue === 'checkpoint-conflict' ? (
                <>
                  <p className="font-semibold">Django is available, but this browser has older unsaved teaching changes.</p>
                  <p className="mt-1">
                    A recovery copy was prepared above. Your older strokes were not sent to Django,
                    so this tab cannot accidentally erase newer work.
                  </p>
                  <button type="button" onClick={() => {
                    preserveLocalConflictCopy('teacher-chose-django-version')
                    setSkipRecoveryCheckpoint(true)
                  }}
                    className="focus-ring mt-2 rounded-[7px] border border-danger/30 bg-white px-3 py-2 font-semibold text-danger hover:bg-danger-soft">
                    Open saved Django lesson (keep recovery copy)
                  </button>
                </>
              ) : (
                <>
                  Cannot safely load the classroom from Django. Check the backend server and
                  retry without clearing browser data.
                  {restoreDetail ? <p className="mt-1 break-words font-semibold">{restoreDetail}</p> : null}
                  <p className="mt-1">Your browser draft has not been cleared.</p>
                </>
              )}
            </div>
          ) : null}

          {serverBacked && !serverHydrated && memorySaveState !== 'error' ? (
            <p role="status" className="mx-3 mt-3 rounded-[8px] border border-line bg-white px-3 py-2 text-[12px] font-medium text-[#475467]">
              Restoring the lesson and saved handwriting from Django. Drawing will be available after loading.
            </p>
          ) : null}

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

          <div className={'relative flex min-h-0 flex-1 ' +
            (mode === 'whiteboard'
              ? 'overflow-hidden p-0 '
              : (imageReading && mode === 'resource' ? 'overflow-auto ' : 'overflow-hidden ') +
                (classroomTeaching ? 'p-0 ' : 'p-2 sm:p-3 ')) +
            (mode === 'whiteboard'
              ? 'items-stretch justify-stretch'
              : imageReading && mode === 'resource'
                ? 'items-start justify-start'
                : 'items-center justify-center')}>
            <div
              key={mode + ':' + (mode === 'whiteboard' ? activeBoardId : activeResource?.id || 'none') + ':' + page}
              className={'live-stage-swap flex w-full justify-center ' +
                (mode === 'whiteboard'
                  ? 'h-full min-h-0 items-stretch'
                  : imageReading && mode === 'resource'
                    ? 'min-h-full items-start'
                    : 'h-full min-h-0 items-center')}
            >
              {imageReading && mode === 'resource' && activeResource?.kind === 'image' && isServerUuid(activeResource?.id) ? (
                <div className="mx-auto w-full max-w-[900px] rounded-[12px] border border-[#DDE4EE] bg-white p-4 shadow-sm">
                  <p className="mb-3 text-[12px] font-medium text-[#526077]">
                    Reading view · Scroll to read the full image. Return to the annotation canvas to mark it.
                  </p>
                  <ResourceDocumentSurface
                    resourceId={activeResource.id}
                    resourceName={activeResource.name}
                    resourceKind="image"
                    reading
                  />
                </div>
              ) : mode === 'whiteboard' ? (
                <WhiteboardStage
                  name={activeBoard?.name || 'Whiteboard'}
                  backgroundStyle={activeBoard?.backgroundStyle || 'grid'}
                  overlay={stageAnnotationLayer}
                />
              ) : mode === 'screen' ? (
                <ScreenShareStage />
              ) : activeResource?.kind === 'slides' ? (
                <SlidesStage
                  resource={activeResource}
                  focusMode={presentationFocus && classroomTeaching}
                  page={page}
                  workspaceOverlay={stageAnnotationLayer}
                  legacyStrokes={legacyContentStrokes}
                  boardPresentation={classroomTeaching} onStageBounds={setStageBounds}
                  viewport={currentViewport}
                  panEnabled={activeTool === 'pan'}
                  onViewportChange={updateCurrentViewport}
                  onZoomChange={(zoom) => updateCurrentViewport({ ...currentViewport, zoom })}
                  onDocumentInfo={handleDocumentInfo}
                  captureTargetKey={captureTargetKey} captureStrokes={currentStrokes}
                  onSettledCapture={recordSettledView}
                />
              ) : activeResource?.kind === 'image' ? (
                <ImageStage
                  resource={activeResource}
                  focusMode={presentationFocus && classroomTeaching}
                  workspaceOverlay={stageAnnotationLayer}
                  legacyStrokes={legacyContentStrokes}
                  boardPresentation={classroomTeaching} onStageBounds={setStageBounds}
                  viewport={currentViewport}
                  panEnabled={activeTool === 'pan'}
                  onViewportChange={updateCurrentViewport}
                  onZoomChange={(zoom) => updateCurrentViewport({ ...currentViewport, zoom })}
                  onDocumentInfo={handleDocumentInfo}
                  captureTargetKey={captureTargetKey} captureStrokes={currentStrokes}
                  onSettledCapture={recordSettledView}
                />
              ) : activeResource?.kind === 'link' ? (
                <LinkStage
                  resource={activeResource}
                  focusMode={presentationFocus && classroomTeaching}
                  workspaceOverlay={stageAnnotationLayer}
                  legacyStrokes={legacyContentStrokes}
                  boardPresentation={classroomTeaching} onStageBounds={setStageBounds}
                  viewport={currentViewport}
                  panEnabled={activeTool === 'pan'}
                  onViewportChange={updateCurrentViewport}
                  onZoomChange={(zoom) => updateCurrentViewport({ ...currentViewport, zoom })}
                />
              ) : (
                <PdfStage
                  resource={activeResource}
                  focusMode={presentationFocus && classroomTeaching}
                  page={page}
                  workspaceOverlay={stageAnnotationLayer}
                  legacyStrokes={legacyContentStrokes}
                  boardPresentation={classroomTeaching} onStageBounds={setStageBounds}
                  viewport={currentViewport}
                  panEnabled={activeTool === 'pan'}
                  onViewportChange={updateCurrentViewport}
                  onZoomChange={(zoom) => updateCurrentViewport({ ...currentViewport, zoom })}
                  onDocumentInfo={handleDocumentInfo}
                  captureTargetKey={captureTargetKey} captureStrokes={currentStrokes}
                  onSettledCapture={recordSettledView}
                />
              )}
            </div>
          </div>
        </main>

        {!classroomTeaching ? (
          <ParticipantRail
            tab={railTab}
            setTab={setRailTab}
            participants={participants}
            questions={questions}
            answeredCount={answeredCount}
            onLowerHand={lowerHand}
            onAnswerQuestion={answerQuestion}
          />
        ) : null}
        </div>
        {classroomTeaching && <BoardSessionDock
          materialsPicker={<TeachingSurfaceSwitcher compact touch
            triggerRef={focusMaterialSelectRef}
            resources={resources} boards={boards} mode={mode}
            activeId={activeId} activeBoardId={activeBoardId}
            onSelectResource={selectResource} onSelectBoard={openWhiteboard}
            emptyResourceMessage="No materials in this lesson."
            disabled={!stageNavigationReady}
          />}
          mode={mode} disabled={!stageNavigationReady} onWhiteboard={showWhiteboard}
          setDockTarget={setDockTarget} presentOnly={mode === 'resource' && activeResource?.visibility === 'present-only'}
          elapsedLabel={formatDuration(elapsed)} saveIndicator={<TeachingSaveIndicator state={memorySaveState} compact />}
          presentationFocus={presentationFocus} focusExitButtonRef={focusExitButtonRef}
          focusEnterButtonRef={focusEnterButtonRef}
          enterPresentationFocus={enterPresentationFocus} exitPresentationFocus={exitPresentationFocus}
          canFinish={stageNavigationReady && !endSaving} onFinish={() => setEndOpen(true)} finishLabel="Finish lesson"
        />}
      </div>

      {/* Floating Teacher Video Tile (Picture-in-Picture) */}
      {!classroomTeaching && camOn ? (
        <div className="pointer-events-auto fixed bottom-20 right-4 z-40 overflow-hidden rounded-[12px] border border-white/15 bg-[#0B1220]/95 shadow-[0_16px_40px_rgba(0,0,0,0.5)] backdrop-blur transition-all w-48 sm:w-56 aspect-video xl:right-[336px]">
          <video
            ref={teacherVideoRef}
            autoPlay
            playsInline
            muted
            className="h-full w-full object-cover scale-x-[-1]"
          />
          <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/85 via-black/40 to-transparent px-2.5 py-1.5 text-white">
            <span className="truncate text-[11px] font-medium text-white/90">You (Teacher)</span>
            <div className="flex items-center gap-1.5">
              <span className={
                'grid h-4 w-4 place-items-center rounded-full text-[9px] ' +
                (micOn ? 'bg-success text-white' : 'bg-danger text-white')
              }>
                {micOn ? <Mic size={9} /> : <MicOff size={9} />}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-danger/90 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-white">
                LIVE
              </span>
            </div>
          </div>
        </div>
      ) : null}

      {!classroomTeaching ? <div>
      <ControlDock
        micOn={micOn}
        camOn={camOn}
        mode={mode}
        communicationEnabled={!classroomTeaching}
        navigationDisabled={!stageNavigationReady}
        hasMaterials={resources.length > 0}
        onAddMaterial={classroomTeaching && !serverBacked ? () => setResourceModalOpen(true) : undefined}
        onMic={() => setMicOn((value) => !value)}
        onCam={() => setCamOn((value) => !value)}
        onPresent={() => { if (stageNavigationReady) showPresentation() }}
        onWhiteboard={() => openWhiteboard()}
      />
      </div> : null}

      <AddResourceModal
        open={resourceModalOpen}
        available={availableLibraryResources}
        onClose={() => setResourceModalOpen(false)}
        onAdd={addLibraryResource}
      />

      <ShortcutsHelpModal open={classroomTeaching && shortcutsOpen}
        onClose={() => setShortcutsOpen(false)} />
      <EndTeachingSessionDialog
        open={endOpen}
        elapsedLabel={formatDuration(elapsed)}
        saving={endSaving}
        progress={endProgress}
        resourcesUsed={usedIds.size}
        participantCount={participants.length}
        error={endError}
        onCancel={() => {
          if (endSaving) return
          setEndError('')
          setEndOpen(false)
        }}
        onEnd={endSession}
      />
    </div>
  )
}

export default LiveTeachingPage
