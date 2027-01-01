import { readableStudentMaterialName } from '../lib/studentClassOverview'
import { safeExternalHttpUrl } from '../lib/safeExternalHttpUrl'
import { safeResourceFileUrl } from '../lib/resourceNavigation'
import '../styles/ClassMemory.css'
import FeedbackToast from './FeedbackToast'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Maximize2,
  Menu,
  Minimize2,
  Minus,
  NotebookTabs,
  PanelLeftClose,
  PanelLeftOpen,
  PencilLine,
  Plus,
  Presentation,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import WorkspaceShell from './WorkspaceShell'
import { MemoryWhiteboard, TeachingTraceOverlay } from './ClassMemoryCanvas'
import { TeachingContextSurface } from './TeachingContextSurface'
import { findStudyMomentArtifact, studyNavigationSequence } from '../lib/studentStudyNavigation'
import { memoryWrittenMomentIndices, memoryMomentCaptureLabel } from '../lib/classMemoryPresentation'
import { studyFitPageWidth, studyFitWidthZoom } from '../lib/studyViewerSizing'
import { replayMaterialBounds } from '../lib/materialStageBounds'
import { recordedWritingViews, writingViewBounds } from '../lib/writingViewGeometry'
import { buildLessonReplay, resolveLessonReplay, replayCheckpoints, replayCheckpointLabel, replayWritingVisits, firstWrittenReplayStep } from '../lib/lessonReplay'
import { whiteboardBackgroundStyle } from '../lib/whiteboardBackground'

function NavItem({ written, active, icon: Icon, title, detail, onSelect, activeRef, momentIndex, momentCount }) {
  return (
    <button
      ref={active ? activeRef : undefined}
      type="button"
      onClick={onSelect}
      data-moment-index={momentIndex}
      aria-label={momentIndex === undefined ? undefined : 'Moment ' + (momentIndex + 1) + ' of ' + momentCount + ': ' + title}
      aria-current={active ? (momentIndex === undefined ? 'location' : 'step') : undefined}
      className={
        'focus-ring flex w-full items-start gap-2.5 rounded-[8px] px-3 py-2 text-left transition-colors ' +
        (active ? 'bg-brand-soft text-brand' : 'text-[#42516A] hover:bg-[#F0F4FA]')
      }
    >
      <Icon size={15} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block break-words text-[13px] font-semibold">{title}{written && <span className="sr-only"> · Teacher writing</span>}</span>
        {detail ? (
          <span className={'mt-0.5 block truncate text-[11px] ' + (active ? 'text-brand/80' : 'text-muted')}>
            {detail}
          </span>
        ) : null}
      </span>
    </button>
  )
}

function dateLabel(value) {
  if (!value) return 'Recent class'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Recent class' : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export default function StudentStudyWorkspace({
  resource,
  cleanAllowed,
  canOpenClean,
  downloadable,
  fileUrl,
  offlineFileUrl = '',
  cached,
  online,
  message, onDismissMessage,
  view,
  memoryVersions,
  selectedVersion,
  memoryPages,
  navigation,
  studyTarget,
  selectedPage,
  onNavigate,
  onClean,
  onSelectMemory,
  onClass,
  onDocumentPageCount,
  onDownload,
  onRemoveDownload,
  fileAction = '',
  messageTone = 'info',
  fullMemoryMode = false,
  studentReader = false,
  replayRequest = null,
  lessonSections = [],
  backTo = null,
  backLabel = 'Materials',
  previewLoader = undefined,
  teacherTools = null,
  readerContext = '',
}) {
  const [focused, setFocused] = useState(false)
  const [navOpen, setNavOpen] = useState(false)
  const [navCollapsed, setNavCollapsed] = useState(false)
  const [writingOnly, setWritingOnly] = useState(false)
  const [zoom, setZoom] = useState(100)
  const [fitMode, setFitMode] = useState('page')
  const [writingViewSelection, setWritingViewSelection] = useState(null)
  const viewerRef = useRef(null)
  const controlsRef = useRef(null)
  const toolsDialogRef = useRef(null)
  const toolsHistoryRef = useRef(null)
  const viewOptionsRef = useRef(null)
  const activeNavRef = useRef(null)
  const [viewerSize, setViewerSize] = useState({ width: 1100, height: 620 })
  const [documentAspects, setDocumentAspects] = useState({})

  useEffect(() => {
    const node = viewerRef.current
    if (!node || typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(([entry]) => {
      const width = Math.floor(entry.contentRect.width)
      const height = Math.floor(entry.contentRect.height)
      setViewerSize((size) =>
        size.width === width && size.height === height ? size : { width, height },
      )
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (viewerRef.current) {
      viewerRef.current.scrollTop = 0
      viewerRef.current.scrollLeft = 0
    }
    activeNavRef.current?.scrollIntoView({ block: 'nearest' })
  }, [studyTarget, selectedVersion?.session.id, view, fitMode, replayRequest])

  function handleDocumentInfo(info) {
    const ratio = Number(info?.aspectRatio)
    if (ratio > 0 && info?.resourceId) {
      const key = String(info.resourceId) + ':' + Number(info.page || 1)
      setDocumentAspects((previous) =>
        previous[key] === ratio ? previous : { ...previous, [key]: ratio },
      )
    }
    if (info?.resourceId && String(info.resourceId) === String(resource.id)) {
      onDocumentPageCount(Math.max(1, Number(info.pageCount || 1)))
    }
  }

  const showingMemory = view === 'class' && Boolean(selectedVersion)
  const selectedMoment = showingMemory
    ? navigation.moments.find((item) => item.key === studyTarget)
    : null
  const boardId = showingMemory && studyTarget.startsWith('board:')
    ? studyTarget.slice(6)
    : selectedMoment?.entry.kind === 'whiteboard' ? String(selectedMoment.entry.boardId) : ''
  const lastBoardMoment = boardId
    ? [...navigation.moments].reverse().find(
        (item) => item.entry.kind === 'whiteboard' && String(item.entry.boardId) === boardId,
      )
    : null
  const savedBoard = boardId
    ? (selectedVersion?.session.whiteboards || []).find((item) => String(item.id) === boardId)
    : null
  const displayedBoard = boardId ? {
    ...(savedBoard || { id: boardId }),
    name: selectedMoment?.entry.boardName || savedBoard?.name || 'Whiteboard',
    backgroundStyle: selectedMoment?.entry.backgroundStyle ||
      lastBoardMoment?.entry.backgroundStyle || savedBoard?.backgroundStyle,
    strokes: selectedMoment?.entry.strokes || lastBoardMoment?.entry.strokes || savedBoard?.strokes || [],
  } : null

  const resourceArtifact = selectedMoment?.entry.kind === 'resource'
    ? findStudyMomentArtifact(selectedVersion?.session, selectedMoment.entry)
    : memoryPages.find((artifact) => Number(artifact.page || 1) === selectedPage) || memoryPages[0] || null
  // A Class Memory replay includes the actual lesson ink; the clean original
  // presentation remains available independently in Class Materials.
  const displayedArtifact = showingMemory && !displayedBoard && resourceArtifact
    ? (Array.isArray(selectedMoment?.entry.strokes) ? { ...resourceArtifact, strokes: selectedMoment.entry.strokes } : resourceArtifact)
    : null
  const displayPage = selectedMoment?.entry.kind === 'resource'
    ? Number(selectedMoment.entry.page || 1)
    : Number(resourceArtifact?.page || selectedPage || 1)
  const displayKind = selectedMoment?.entry.resourceKind || resource.type
  const positionLabel = selectedMoment?.label || (displayedBoard ? displayedBoard.name || 'Whiteboard'
    : !fullMemoryMode && displayKind === 'link' ? 'Shared link' : displayKind === 'slides' ? 'Slide ' + displayPage
      : displayKind === 'image' ? 'Image' : 'Page ' + displayPage)

  const chronologicalReplay = fullMemoryMode && showingMemory && studyTarget.startsWith('moment:')
  const fullMaterialMode = replayRequest === 'full'
  const replaySequence = useMemo(() => buildLessonReplay(navigation.moments, selectedVersion?.session, false),
    [navigation.moments, selectedVersion?.session])
  const sequence = chronologicalReplay
    ? (fullMaterialMode ? replaySequence.filter(step => !step.event).map(step => ({...step,checkpoint:'full'})) : replaySequence)
    : studyNavigationSequence(studyTarget, navigation)
  const notesMode = chronologicalReplay
  const activeReplayStep = chronologicalReplay ? resolveLessonReplay(sequence, studyTarget, replayRequest) : null
  const activeSectionIndex = lessonSections.findIndex(section => section.visits.includes(selectedMoment?.index))
  const activeSection = lessonSections[activeSectionIndex]
  const savedViewIndex = activeSection?.steps.findIndex(step => step.key === activeReplayStep?.key) ?? -1
  const writtenSections = lessonSections.filter(section => section.written)
  const visibleSections = writingOnly ? writtenSections : lessonSections
  const readingSections = studentReader ? visibleSections : lessonSections
  const sectionSteps = readingSections.map(section => section.preferred)

  function filterWriting(checked) {
    setWritingOnly(checked)
    if (studentReader && checked && !activeSection?.written) {
      navigateStep(writtenSections[0]?.preferred)
    }
  }
  const readingSequence = notesMode ? sectionSteps : sequence
  const activeIndex = sequence.findIndex((item) => item.key === (activeReplayStep?.key || studyTarget))
  const readingIndex = notesMode ? readingSections.indexOf(activeSection) : activeIndex
  const previous = readingIndex > 0 ? readingSequence[readingIndex - 1] : null
  const next = readingIndex >= 0 && readingIndex < readingSequence.length - 1 ? readingSequence[readingIndex + 1] : null
  const followingLesson = showingMemory && studyTarget.startsWith('moment:')
  const timelineIndex = showingMemory
    ? navigation.moments.findIndex((item) => item.key === studyTarget)
    : -1
  const finalWrittenMomentIndices = showingMemory
    ? memoryWrittenMomentIndices(
        navigation.moments.map((moment) => moment.entry),
        selectedVersion?.session?.resourceArtifacts || [],
        selectedVersion?.session?.whiteboards || [],
      )
    : []
  const writtenMomentIndices = chronologicalReplay && !fullMaterialMode
    ? replayWritingVisits(finalWrittenMomentIndices, replaySequence) : finalWrittenMomentIndices

  function reviewNextWrittenMoment() {
    if (!writtenMomentIndices.length) return
    const nextWritten = writtenMomentIndices.find((index) => index > timelineIndex)
      ?? writtenMomentIndices[0]
    if (chronologicalReplay && !fullMaterialMode) navigateStep(firstWrittenReplayStep(replaySequence,nextWritten))
    else navigate('moment:' + nextWritten)
  }
  const fallbackAspect = displayedBoard || displayKind === 'slides' || displayKind === 'pptx'
    ? 16 / 9 : displayKind === 'pdf' ? 0.7727 : 4 / 3
  const activeResourceId = selectedMoment?.entry.kind === 'resource'
    ? selectedMoment.entry.resourceId : resourceArtifact?.resourceId || resource.id
  const contentAspect = documentAspects[String(activeResourceId) + ':' + displayPage] || fallbackAspect

  // Fit the very same crop that the inner presentation renders.
  // Per-page bounds stay stable across repeated visits.
  const fullMaterialBounds = useMemo(() =>
    showingMemory && !displayedBoard
      ? replayMaterialBounds(selectedVersion?.session, activeResourceId, displayPage, contentAspect, displayKind)
      : null,
  [showingMemory, Boolean(displayedBoard), selectedVersion?.session, activeResourceId, displayPage, contentAspect, displayKind])
  // A recorded writing view is optional, not a fabricated historical moment.
  // It shows the selected pen-down viewport with the saved moment's final ink.
  const capturedSteps = fullMemoryMode && displayedArtifact && !displayedBoard
    ? replayCheckpoints(selectedVersion?.session, selectedMoment?.entry) : []
  const writingViews = !fullMaterialMode && !capturedSteps.length && fullMemoryMode && !displayedBoard && displayedArtifact
    ? recordedWritingViews(displayedArtifact.strokes) : []
  const writingViewKey = [selectedVersion?.session?.id, selectedMoment?.key, activeResourceId, displayPage, replayRequest].join(':')
  const capturedStep = activeReplayStep?.event || null
  const selectedWritingView = capturedStep?.geometry || (writingViewSelection?.key === writingViewKey
    ? writingViews[writingViewSelection.index] : null)
  const loadedAspect = documentAspects[String(activeResourceId) + ':' + displayPage]
  const usableWritingView = selectedWritingView && loadedAspect &&
    Math.abs(loadedAspect / selectedWritingView.pageAspect - 1) < 0.025
    ? selectedWritingView : null
  const replayArtifact = capturedStep ? {...displayedArtifact, strokes: capturedStep.strokes} : displayedArtifact
  // If original dimensions cannot be verified, keep the captured ink, not
  // the final ink; show it fitted instead of claiming the original viewport.
  const fittedCheckpointBounds = capturedStep && !usableWritingView
    ? replayMaterialBounds({resourceArtifacts:[replayArtifact]}, activeResourceId, displayPage, contentAspect, displayKind) : null
  const materialBounds = writingViewBounds(usableWritingView) || fittedCheckpointBounds || fullMaterialBounds
  const fitAspect = displayedBoard ? 16 / 9 : materialBounds?.aspectRatio || contentAspect
  const fitWidth = studyFitPageWidth(
    viewerSize.width,
    viewerSize.height - (displayedBoard ? 52 : 0),
    fitAspect,
  )
  const effectiveZoom = fitMode === 'width'
    ? studyFitWidthZoom(viewerSize.width, fitWidth, 800)
    : zoom
  const contentWidth = Math.round(fitWidth * effectiveZoom / 100) + 'px'
  // The teacher's live board spans the entire teaching surface. In the default
  // student Page mode, replay it in an equally full-sized, read-only surface
  // instead of nesting a smaller whiteboard card within the viewer.
  const fullBoard = Boolean(showingMemory && displayedBoard && fitMode === 'page')

  function adjustZoom(amount) {
    setZoom(Math.min(800, Math.max(75, effectiveZoom + amount)))
    setFitMode('custom')
  }

  function switchNavSection(section) {
    if (section === 'lesson') {
      const matching = [...navigation.moments].reverse().find(
        (moment) => moment.entry.kind === 'resource'
          && String(moment.entry.resourceId) === String(resource.id)
          && Number(moment.entry.page || 1) === Number(selectedPage),
      )
      navigate(matching?.key || navigation.moments[0]?.key || 'page:1')
    } else {
      const pageToShow = selectedMoment?.entry.kind === 'resource'
        && String(selectedMoment.entry.resourceId) === String(resource.id)
          ? Number(selectedMoment.entry.page || 1) : selectedPage
      const page = navigation.pages.find((item) => item.page === pageToShow)
        || navigation.pages[0]
      if (page) navigate(page.key)
    }
  }

  function handleMomentKeyboard(event) {
    const button = event.target?.closest?.('button[data-moment-index]')
    if (!button || !event.currentTarget.contains(button)) return
    const current = Number(button.dataset.momentIndex)
    let index = current
    switch (event.key) {
      case 'ArrowRight': case 'ArrowDown': index = Math.min(current + 1, navigation.moments.length - 1); break
      case 'ArrowLeft': case 'ArrowUp': index = Math.max(0, current - 1); break
      case 'Home': index = 0; break
      case 'End': index = navigation.moments.length - 1; break
      default: return
    }
    event.preventDefault(); event.stopPropagation()
    navigate(navigation.moments[index].key)
    event.currentTarget.querySelectorAll('button[data-moment-index]')[index]?.focus()
  }

  function handleSectionKeyboard(event) {
    const buttons = [...event.currentTarget.querySelectorAll('button')]
    const index = buttons.indexOf(event.target.closest('button'))
    if (index < 0) return
    const nextIndex = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
      : ['ArrowRight','ArrowDown'].includes(event.key) ? Math.min(buttons.length - 1, index + 1)
      : ['ArrowLeft','ArrowUp'].includes(event.key) ? Math.max(0, index - 1) : -1
    if (nextIndex < 0) return
    event.preventDefault(); event.stopPropagation()
    buttons[nextIndex].click(); buttons[nextIndex].focus()
  }

  function navigate(key, checkpoint = fullMaterialMode ? 'full' : 'start') {
    setWritingViewSelection(null)
    if (chronologicalReplay) {
      setFitMode('page'); setZoom(100)
      onNavigate(key, checkpoint)
    } else onNavigate(key)
    setNavOpen(false)
  }

  function navigateStep(step) {
    if (!step) return
    navigate(step.momentKey || step.key, step.checkpoint)
  }

  // A key can arrive after the URL changes but before React commits the
  // route. Advance from the last keyboard destination during that interval.
  const keyboardIndex = useRef(readingIndex)
  useLayoutEffect(() => {
    keyboardIndex.current = readingIndex
  }, [readingIndex, studyTarget, writingOnly, selectedVersion?.session?.id])

  useLayoutEffect(() => {
    function onKeyDown(event) {
      if (toolsDialogRef.current?.open || toolsHistoryRef.current?.open || viewOptionsRef.current?.open) return
      if (event.key === 'Escape') {
        const options = controlsRef.current?.querySelector('details[open]')
        if (options) {
          options.open = false
          options.querySelector('summary')?.focus()
          return
        }
        if (studentReader && navOpen) {
          setNavOpen(false)
          return
        }
        setFocused(false)
        setNavOpen(false)
        return
      }
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      if (event.target?.closest?.('input, textarea, select, button, [contenteditable="true"]')) return
      // The full Class Memory reader uses the same first/last shortcut as
      // the lesson sections. Ordinary resource readers keep native
      // Home/End scrolling, and inputs/buttons retain their own key behavior.
      if (chronologicalReplay) {
        const last = readingSequence.length - 1
        let index = keyboardIndex.current
        if (event.key === 'Home') index = 0
        else if (event.key === 'End') index = last
        else if (event.key === 'ArrowLeft' && index > 0) index -= 1
        else if (event.key === 'ArrowRight' && index >= 0 && index < last) index += 1
        else return
        if (!readingSequence[index]) return
        event.preventDefault()
        keyboardIndex.current = index
        navigateStep(readingSequence[index])
        return
      }
      if (fullMemoryMode && navigation.moments.length && event.key === 'Home') {
        event.preventDefault()
        onNavigate(navigation.moments[0].key)
        return
      }
      if (fullMemoryMode && navigation.moments.length && event.key === 'End') {
        event.preventDefault()
        onNavigate(navigation.moments[navigation.moments.length - 1].key)
        return
      }
      if (event.key === 'ArrowLeft' && previous) {
        event.preventDefault()
        navigateStep(previous)
      }
      if (event.key === 'ArrowRight' && next) {
        event.preventDefault()
        navigateStep(next)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [previous?.key, next?.key, onNavigate, fullMemoryMode, navigation.moments, chronologicalReplay, replayRequest, readingSequence.length, notesMode, studentReader, navOpen])

  useEffect(() => {
    if (fullMemoryMode) return
    function dismiss(event) {
      const options = controlsRef.current?.querySelector('details[open]')
      if (options && !options.contains(event.target)) options.open = false
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
    }
  }, [fullMemoryMode])

  const hasNavigation = studentReader && notesMode
    ? lessonSections.length > 1
    : fullMemoryMode || showingMemory || navigation.pages.length > 1
  const externalUrl = resource.type === 'link'
    ? safeExternalHttpUrl(resource.sourceUrl || resource.detail || '') : ''
  const originalFileUrl = safeResourceFileUrl(fileUrl)

  return (
    <WorkspaceShell mode="study" label="Study workspace"
      mainLabel={fullMemoryMode ? 'Class Memory reader' : 'Resource viewer'} mainTabIndex={fullMemoryMode ? 0 : -1}
      hideSidebar hideTopbar>
      <div data-student-memory={studentReader || undefined}
        className={'app-page-enter flex h-[100dvh] min-h-0 flex-col overflow-hidden bg-[#F7F9FC] ' + (fullMemoryMode ? 'memory-reader' : 'resource-reader')}>
        {!focused ? <header className="z-30 flex shrink-0 flex-wrap items-center gap-2 border-b border-line bg-white px-2 py-1 sm:px-3">
          {!focused ? (
            <Link to={backTo || '/student/classes/' + resource.classId + '/resources'}
              className="focus-ring inline-flex h-9 shrink-0 items-center gap-1 rounded-[8px] px-2 text-[12px] font-semibold text-[#526077] hover:bg-subtle"
              aria-label={'Back to ' + backLabel.toLowerCase()}>
              <ArrowLeft size={16} aria-hidden="true" />
              <span className="hidden sm:inline">{backLabel}</span>
            </Link>
          ) : null}
          {!focused ? <span className="hidden h-5 w-px bg-line sm:block" aria-hidden="true" /> : null}

          <div className="min-w-0 flex-[1_1_220px]">
            <h1 className="truncate text-[14px] font-semibold tracking-tight text-ink" title={resource.name}>{fullMemoryMode ? resource.name : readableStudentMaterialName(resource.name)}</h1>
            <p className="truncate text-[11px] text-muted">
              {fullMemoryMode
                ? [resource.classTitle, resource.teacher !== 'Teacher' && resource.teacher, dateLabel(selectedVersion?.session.endedAt)].filter(Boolean).join(' · ')
                : [resource.classTitle, resource.type === 'slides' ? 'Slides' : resource.type === 'pdf' ? 'PDF' : resource.type === 'image' ? 'Image' : 'Reference',
                  resource.teacher !== 'Teacher' && resource.teacher].filter(Boolean).join(' · ')}
            </p>
          </div>

          {readerContext && <span className="text-[11px] font-medium text-muted">{readerContext}</span>}
          {teacherTools && <button type="button" aria-haspopup="dialog" onClick={() => toolsDialogRef.current?.showModal()} className="focus-ring min-h-9 rounded-lg border border-line px-3 text-[12px] font-semibold text-ink">Teacher tools</button>}
          {!focused && !fullMemoryMode && memoryVersions.length ? (
            <div className="inline-flex shrink-0 items-center rounded-[8px] bg-[#EEF2F6] p-0.5"
              role="group" aria-label="Resource version">
              <button type="button" disabled={!cleanAllowed} onClick={onClean} aria-pressed={view === 'clean'}
                className={'focus-ring rounded-[6px] px-2.5 py-1.5 text-[12px] font-semibold disabled:opacity-40 ' +
                  (view === 'clean' ? 'bg-white text-ink shadow-sm' : 'text-muted hover:text-ink')}>
                Original
              </button>
              <button type="button" onClick={onClass} aria-pressed={view === 'class'}
                className={'focus-ring rounded-[6px] px-2.5 py-1.5 text-[12px] font-semibold ' +
                  (view === 'class' ? 'bg-white text-brand shadow-sm' : 'text-muted hover:text-ink')}>
                From class
              </button>
            </div>
          ) : null}

          {!focused && !fullMemoryMode && showingMemory && memoryVersions.length > 1 ? (
            <select aria-label="Class day" value={selectedVersion.session.id}
              onChange={(event) => onSelectMemory(event.target.value)}
              className="focus-ring h-9 min-w-0 max-w-[195px] rounded-[8px] border border-line bg-white px-2 text-[12px] text-[#42516A]">
              {memoryVersions.map(({ session }) => (
                <option key={session.id} value={session.id}>{dateLabel(session.endedAt)}</option>
              ))}
            </select>
          ) : null}
          {!focused && !fullMemoryMode && showingMemory && memoryVersions.length === 1 ? (
            <span className="hidden text-[11px] font-medium text-muted sm:inline">{dateLabel(selectedVersion.session.endedAt)}</span>
          ) : null}

          <button type="button" onClick={() => setFocused((value) => !value)}
            title={showingMemory ? 'Expand lesson' : 'Focus on material'}
            className="focus-ring inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[8px] border border-line bg-white px-2.5 text-[12px] font-semibold text-[#42516A] hover:bg-subtle"
            aria-label={focused ? 'Exit focused study view' : 'Enter focused study view'}>
            {focused ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            <span className="hidden sm:inline">{focused ? 'Exit focus' : 'Focus'}</span>
          </button>
        </header> : null}

        <div className={'relative min-h-0 flex-1 ' +
          (hasNavigation && !focused && !navCollapsed ? 'lg:grid lg:grid-cols-[264px_minmax(0,1fr)]' : '')}>
          {hasNavigation && (!focused || navOpen) ? (
            <>
              {navOpen ? (
                <button type="button" onClick={() => setNavOpen(false)}
                  aria-label="Close study navigation"
                  className="fixed inset-0 z-40 bg-[#101828]/40" />
              ) : null}

              <aside aria-label="Study navigation"
                className={'z-50 min-h-0 flex-col border-r border-[#E4EAF2] bg-white ' +
                  (navOpen ? 'fixed inset-y-0 left-0 flex w-[280px] max-w-[86vw] overflow-hidden shadow-2xl ' : 'hidden ') +
                  (hasNavigation && !focused && !navCollapsed ? 'lg:sticky lg:top-0 lg:flex lg:h-full lg:overflow-hidden' : '')}>
                <div className="flex shrink-0 items-center justify-between border-b border-line px-4 py-2">
                  <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#667085]">{studentReader ? <>Contents <small>{visibleSections.length}</small></> : fullMemoryMode ? 'Lesson contents' : 'Study navigation'}</span>
                  <button type="button" onClick={() => {setNavCollapsed(true);setNavOpen(false)}}
                    className={'focus-ring rounded-[7px] p-1 text-muted hover:bg-subtle ' + (navOpen ? 'block' : 'hidden lg:block')}
                    aria-label="Collapse study navigation"><PanelLeftClose size={17} /></button>
                  <button type="button" onClick={() => setNavOpen(false)}
                    className={'focus-ring rounded-[7px] p-1 text-muted hover:bg-subtle ' + (navOpen ? 'hidden' : 'lg:hidden')}
                    aria-label="Close study navigation"><PanelLeftClose size={17} /></button>
                </div>

                {showingMemory && !fullMemoryMode && navigation.moments.length && navigation.pages.length ? (
                  <div className="flex shrink-0 gap-1 border-b border-line p-2" role="group" aria-label="Study navigation modes">
                    <button type="button" onClick={() => switchNavSection('lesson')}
                      aria-pressed={followingLesson}
                      className={'focus-ring flex-1 rounded-[7px] px-2 py-2 text-[12px] font-semibold ' +
                        (followingLesson ? 'bg-brand text-white shadow-sm' : 'text-[#667085] hover:bg-subtle')}>
                      Class flow
                    </button>
                    <button type="button" onClick={() => switchNavSection('material')}
                      aria-pressed={!followingLesson}
                      className={'focus-ring flex-1 rounded-[7px] px-2 py-2 text-[12px] font-semibold ' +
                        (!followingLesson ? 'bg-brand text-white shadow-sm' : 'text-[#667085] hover:bg-subtle')}>
                      {resource.type === 'slides' ? 'Slides' : resource.type === 'image' ? 'Image' : 'Pages'}
                    </button>
                  </div>
                ) : null}

                {notesMode && (!studentReader || (writtenSections.length > 0 && writtenSections.length < lessonSections.length)) && <div className="shrink-0 border-b border-line px-4 py-3">
                  <label className="flex items-center gap-2 text-xs text-muted"><input type="checkbox" checked={writingOnly} onChange={event => filterWriting(event.target.checked)} className="accent-brand" aria-label="With teacher writing only"/>
                    {studentReader ? 'Teacher writing only (' + writtenSections.length + ')' : 'With teacher writing only'}</label>
                </div>}
                <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2.5 py-3" aria-label={notesMode ? 'Lesson sections' : followingLesson ? 'Chronological class flow' : 'Material pages'}>
                  {notesMode ? (
                    <div role="group" aria-label="Lesson notes" onKeyDown={handleSectionKeyboard} className="space-y-1">
                      {visibleSections.map(section => (
                        <NavItem written={studentReader && section.written} key={section.key} active={activeSection?.key === section.key} activeRef={activeNavRef}
                          icon={studentReader && section.written ? PencilLine : section.kind === 'whiteboard' ? NotebookTabs : Presentation}
                          title={studentReader ? section.label : section.context || section.label}
                          detail={studentReader ? section.context : [section.context ? section.label : "", section.written ? "Teacher writing" : ""].filter(Boolean).join(" · ")}
                          onSelect={() => navigateStep(section.preferred)}/>
                      ))}
                      {writingOnly && !lessonSections.some(section => section.written) && <p className="px-2 py-3 text-xs text-muted">No saved writing in this lesson.</p>}
                    </div>
                  ) : !fullMemoryMode && followingLesson ? (
                    <>
                      <div className="mb-2 flex items-center justify-between px-2">
                        <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#667085]">As taught in class</span>
                        <span className="text-[11px] text-muted">{navigation.moments.length} visits</span>
                      </div>
                      <div role="group" aria-label="Teaching moments in chronological order" onKeyDown={handleMomentKeyboard} className="space-y-1">
                      {navigation.moments.map((item, index) => {
                        const isBoard = item.entry.kind === 'whiteboard'
                        const hasWriting = writtenMomentIndices.includes(index)
                        const context = [!isBoard && (fullMemoryMode || !item.currentResource) ? item.context : '', hasWriting ? 'Teacher writing' : isBoard ? 'Whiteboard' : 'Presented'].filter(Boolean).join(' · ')
                        return (
                          <div key={item.key}>
                          <NavItem active={studyTarget === item.key}
                            activeRef={activeNavRef}
                            momentIndex={index} momentCount={navigation.moments.length}
                            icon={isBoard ? NotebookTabs : Presentation}
                            title={item.label}
                            detail={(item.time ? item.time + ' · ' : '') + context}
                            onSelect={() => { navigate(item.key); if (fullMemoryMode) setNavOpen(false) }} />
                          </div>
                        )
                      })}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="mb-2 flex items-center justify-between px-2">
                        <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#667085]">
                          {resource.type === 'slides' ? 'Material slides' : resource.type === 'image' ? 'Shared image' : 'Material pages'}
                        </span>
                        <span className="text-[11px] text-muted">{navigation.pages.length}</span>
                      </div>
                      {navigation.pages.map((item) => (
                        <NavItem key={item.key} active={studyTarget === item.key}
                          activeRef={activeNavRef}
                          icon={resource.type === 'slides' ? Presentation : FileText}
                          title={resource.type === 'slides' ? 'Slide ' + item.page
                            : resource.type === 'image' ? 'Image' : 'Page ' + item.page}
                          detail={showingMemory
                            ? (item.annotated ? 'Contains teacher writing' : 'Shown in class')
                            : ''}
                          onSelect={() => { navigate(item.key); if (fullMemoryMode) setNavOpen(false) }} />
                      ))}
                    </>
                  )}
                </nav>
                {notesMode && !studentReader ? <div className="shrink-0 border-t border-line px-4 py-3 text-xs text-muted">{lessonSections.length} sections · {writtenSections.length} with writing</div> : !fullMemoryMode && showingMemory && navigation.moments.length > 1 ? (
                  <div className="shrink-0 border-t border-line bg-white px-3 py-2.5" aria-label="Class pace">
                    {writtenMomentIndices.length > 0 ? (
                      <button type="button" onClick={reviewNextWrittenMoment}
                        className="focus-ring mb-2 flex w-full items-center justify-center gap-1.5 rounded-[7px] border border-brand/20 bg-brand-soft px-2 py-2 text-[11.5px] font-semibold text-brand hover:bg-[#E7EFFD]"
                        title="Skip unmarked moments and review the teacher's writing">
                        <PencilLine size={14} aria-hidden="true" />
                        {writtenMomentIndices.includes(timelineIndex) ? 'Next written moment' : 'Review teacher writing'}
                        <span className="font-normal opacity-75">({writtenMomentIndices.length})</span>
                      </button>
                    ) : null}
                    {followingLesson ? (
                      <>
                        <div className="mb-1.5 flex justify-between text-[11px] font-semibold text-[#526077]">
                          <span>Visit progress</span>
                          <span className="tabular-nums">{Math.max(0, timelineIndex) + 1} / {navigation.moments.length}{selectedMoment?.time ? ' · ' + selectedMoment.time : ''}</span>
                        </div>
                        <input
                          type="range"
                          min="0" max={navigation.moments.length - 1} step="1"
                          value={Math.max(0, timelineIndex)}
                          onChange={(event) => navigate(navigation.moments[Number(event.target.value)].key)}
                          aria-label="Jump to a teaching moment"
                          className="w-full cursor-pointer accent-[#2563EB]"
                        />
                      </>
                    ) : (
                      <button type="button" onClick={() => switchNavSection('lesson')}
                        className="focus-ring flex w-full items-center justify-center gap-2 rounded-[7px] bg-brand-soft px-2 py-2 text-[12px] font-semibold text-brand">
                        <BookOpen size={14} /> Follow the class in order <ArrowRight size={14} />
                      </button>
                    )}
                  </div>
                ) : null}
                {showingMemory && !fullMemoryMode ? (
                  <Link
                    to={'/student/classes/' + resource.classId + '/memory/' + selectedVersion.session.id}
                    className="focus-ring flex shrink-0 items-center justify-center gap-1.5 border-t border-line px-3 py-2 text-[11px] font-semibold text-brand hover:bg-brand-soft"
                  >
                    <BookOpen size={13} /> Full Class Memory <ArrowRight size={13} />
                  </Link>
                ) : null}
              </aside>
            </>
          ) : null}

          <section className="flex h-full min-h-0 min-w-0 flex-col px-1 pb-1 pt-1 sm:px-2" aria-label="Study viewer">
            <div className="mx-auto flex h-full min-h-0 w-full flex-col">
              {/* Keep lesson position and previous/next usable at phone widths;
                  secondary fit, zoom and marks controls collapse independently. */}
              <div ref={controlsRef} className={'mb-1 flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-[8px] border border-line bg-white px-2 py-1 ' + (fullMemoryMode ? 'memory-playback' : 'resource-controls')}>
                <div className="flex min-w-[160px] flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    {hasNavigation && (!focused || !navOpen) ? (
                      <button type="button" onClick={() => { setNavCollapsed(false); setNavOpen(focused || window.innerWidth < 1024) }}
                        aria-label="Open study navigation"
                        className={'focus-ring inline-flex items-center shrink-0 rounded-[7px] p-1.5 text-[#526077] hover:bg-subtle ' + (!navCollapsed && !focused ? 'lg:hidden' : '')}>
                        {navCollapsed ? <PanelLeftOpen size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}{fullMemoryMode && <span className="ml-1 hidden sm:inline text-[12px] font-semibold">Contents</span>}
                      </button>
                    ) : null}
                    <p aria-live={fullMemoryMode ? "polite" : undefined} className="memory-position min-w-0 flex-1 truncate text-[12.5px] font-semibold text-ink" title={fullMemoryMode && selectedMoment?.entry.kind === 'resource' ? selectedMoment.context + ' · ' + positionLabel : positionLabel}>
                      {fullMemoryMode && !studentReader && selectedMoment?.entry.kind === 'resource' ? selectedMoment.context + ' · ' : ''}{notesMode ? activeSection?.label || positionLabel : positionLabel}
                      {studentReader && activeSection?.context && <span className="ml-2 font-normal text-muted">{activeSection.context}</span>}
                      {!notesMode && selectedMoment?.time ? <span className="ml-1.5 font-normal text-muted">· {selectedMoment.time}</span> : null}
                    </p>
                  </div>
                  {hasNavigation && <nav aria-label="Lesson page and moment controls" className="flex shrink-0 items-center gap-1">
                    <button type="button" onClick={() => navigateStep(previous)} disabled={!previous}
                      aria-label="Previous page or lesson moment"
                      className="focus-ring grid h-9 w-9 place-items-center rounded-[7px] border border-line bg-white text-[#526077] hover:bg-subtle disabled:opacity-30">
                      <ChevronLeft size={16} aria-hidden="true" />
                    </button>
                    <span aria-label="Position in lesson" className="min-w-[42px] text-center text-[11.5px] font-medium tabular-nums text-[#526077]">
                      {readingSequence.length ? (readingIndex < 0 ? 1 : readingIndex + 1) + '/' + readingSequence.length : '—'}
                    </span>
                    <button type="button" onClick={() => navigateStep(next)} disabled={!next}
                      aria-label="Next page or lesson moment"
                      className="focus-ring grid h-9 w-9 place-items-center rounded-[7px] border border-line bg-white text-[#526077] hover:bg-subtle disabled:opacity-30">
                      <ChevronRight size={16} aria-hidden="true" />
                    </button>
                  </nav>}
                </div>
                <div className="memory-options flex min-w-0 flex-wrap items-center gap-2">
                  {studentReader && writingOnly && <button type="button" className="focus-ring memory-filter-clear" aria-label="Show all sections" onClick={() => filterWriting(false)}>
                    Writing only <X size={14} aria-hidden="true" />
                  </button>}
                  {notesMode && activeSection?.steps.length > 1 && <button type="button" aria-haspopup="dialog" className="focus-ring memory-history" onClick={() => {
                    const dialog = toolsHistoryRef.current
                    dialog?.showModal()
                    if (studentReader) dialog?.querySelector('[aria-current]')?.focus()
                  }}>
                    Saved views <span>{savedViewIndex >= 0 ? (savedViewIndex + 1) + '/' : ''}{activeSection.steps.length}</span>
                  </button>}
                  {fullMemoryMode ? <div className="flex items-center gap-1">
                    {studentReader && <div className="memory-zoom" role="group" aria-label="Zoom">
                      <button type="button" disabled={effectiveZoom <= 75} onClick={() => adjustZoom(-25)} aria-label="Zoom out"><Minus size={16} /></button>
                      <button type="button" onClick={() => { setFitMode('page'); setZoom(100) }} aria-label="Fit entire material to viewer" title="Fit page">{effectiveZoom}%</button>
                      <button type="button" disabled={effectiveZoom >= 800} onClick={() => adjustZoom(25)} aria-label="Zoom in"><Plus size={16} /></button>
                    </div>}
                    {!studentReader && <button type="button" onClick={() => { setZoom(100); setFitMode('page') }} aria-label="Fit entire material to viewer" aria-pressed={fitMode === 'page'} className="focus-ring min-h-9 rounded-lg px-2 text-xs font-semibold text-brand">Fit page</button>}
                    <button type="button" aria-haspopup="dialog" onClick={() => viewOptionsRef.current?.showModal()} className="focus-ring min-h-9 rounded-lg border border-line px-2 text-xs font-semibold">View options</button>
                  </div> : !showingMemory && externalUrl ? null : <details className="group min-w-0">
                    <summary className="focus-ring flex min-h-9 cursor-pointer items-center rounded-[7px] border border-line bg-white px-3 text-[12px] font-semibold text-[#42516A] hover:bg-subtle">
                      {fullMemoryMode ? (fitMode === 'page' ? 'Fit lesson' : fitMode === 'width' ? 'Fit width' : effectiveZoom + '% of fitted size') : 'Reading options · ' + effectiveZoom + '%'} <span className="ml-1 text-muted">▾</span>
                    </summary>
                    <div role="group" aria-label="Fit and zoom options"
                      className="mt-2 flex max-w-full flex-wrap items-center gap-1.5 rounded-[8px] border border-line bg-subtle p-2">
                      <button type="button" onClick={() => adjustZoom(-25)}
                        disabled={effectiveZoom <= 75} aria-label="Zoom out"
                        className="focus-ring grid h-9 w-9 place-items-center rounded-[7px] border border-line bg-white text-[#526077] disabled:opacity-30">
                        <Minus size={14} aria-hidden="true" />
                      </button>
                      <button type="button" onClick={() => { setZoom(100); setFitMode('page') }}
                        aria-label="Fit entire material to viewer" aria-pressed={fitMode === 'page'}
                        title="Show the complete annotated lesson without scrolling"
                        className={'focus-ring min-h-9 rounded-[7px] border px-2 text-[11.5px] font-semibold ' +
                          (fitMode === 'page' ? 'border-brand/30 bg-brand-soft text-brand' : 'border-line bg-white text-[#526077]')}>
                        Fit page
                      </button>
                      <button type="button" onClick={() => setFitMode('width')}
                        aria-label="Fit material to viewer width" aria-pressed={fitMode === 'width'}
                        title="Zoom for reading; scroll inside the viewer to reach the edges"
                        className={'focus-ring min-h-9 rounded-[7px] border px-2 text-[11.5px] font-semibold ' +
                          (fitMode === 'width' ? 'border-brand/30 bg-brand-soft text-brand' : 'border-line bg-white text-[#526077]')}>
                        Fit width
                      </button>
                      <button type="button" onClick={() => adjustZoom(25)}
                        disabled={effectiveZoom >= 800} aria-label="Zoom in"
                        className="focus-ring grid h-9 w-9 place-items-center rounded-[7px] border border-line bg-white text-[#526077] disabled:opacity-30">
                        <Plus size={14} aria-hidden="true" />
                      </button>
                    </div>
                  </details>}
                  {focused ? (
                    <button type="button" onClick={() => setFocused(false)}
                      aria-label="Exit focused study view"
                      className="focus-ring inline-flex min-h-9 items-center gap-1 rounded-[7px] border border-line bg-white px-3 text-[11px] font-semibold text-[#42516A]">
                      <Minimize2 size={16} aria-hidden="true" /> <span className="memory-exit-label">Exit focus</span>
                    </button>
                  ) : null}
                </div>
              </div>

              {!online && cached && view === 'clean' ? (
                <div role="status" className="mb-3 flex items-center gap-2 rounded-[9px] border border-attention/20 bg-attention-soft px-3 py-2 text-[12px] text-[#6E5528]">
                  <WifiOff size={15} aria-hidden="true" />
                  Offline · The in-app preview may need a connection.
                  {cached && offlineFileUrl ? (
                    <a href={offlineFileUrl} target="_blank" rel="noopener noreferrer"
                      className="focus-ring ml-auto font-semibold underline">Open saved copy</a>
                  ) : null}
                </div>
              ) : null}
              {message ? <FeedbackToast message={message} tone={messageTone} onDismiss={onDismissMessage} /> : null}


              {usableWritingView && !capturedStep && <p className="shrink-0 px-2 py-1 text-[11px] text-muted">Recorded pen-down viewport · Final saved ink from this visit, not a point-in-time checkpoint.</p>}
              {selectedWritingView && !usableWritingView && <p role="status" className="shrink-0 px-2 py-1 text-[11px] text-muted">{loadedAspect ? 'The material dimensions differ from the capture. Showing fitted ink instead.' : 'Waiting for verified material dimensions. Showing fitted ink for now.'}</p>}
              {fullMemoryMode && selectedMoment?.entry.captureStatus === 'legacy-final' && <p className="shrink-0 px-2 py-1 text-[11px] text-muted">{memoryMomentCaptureLabel(selectedMoment.entry)}</p>}
              <div ref={viewerRef}
                role="region" aria-label={showingMemory ? 'Saved teaching content' : 'Material preview'}
                className={'memory-content min-h-0 flex-1 overflow-auto rounded-[12px] border border-[#E0E6EE] ' +
                  (fullBoard ? 'p-0 ' : 'bg-[#F8FAFC] ') +
                  (fullBoard ? '' : 'p-0.5 sm:p-1') +
                  (fitMode === 'page' && !fullBoard ? ' flex flex-col justify-center' : '')}
                style={fullBoard ? whiteboardBackgroundStyle(displayedBoard.backgroundStyle) : undefined}>
                <div className="mx-auto shrink-0"
                  style={{ width: fullBoard ? '100%' : contentWidth, height: fullBoard ? '100%' : undefined }}>
                  {showingMemory && displayedBoard ? (
                    fullBoard ? (
                      <div className="relative h-full w-full overflow-hidden"
                        style={whiteboardBackgroundStyle(displayedBoard.backgroundStyle)}
                        aria-label="Saved full-screen classroom whiteboard">
                        <TeachingTraceOverlay strokes={displayedBoard.strokes || []} />
                      </div>
                    ) : <MemoryWhiteboard board={displayedBoard} />
                  ) : showingMemory && displayedArtifact ? (
                    <TeachingContextSurface
                      key={String(activeResourceId) + ':' + displayPage}
                      artifact={replayArtifact}
                      previewLoader={previewLoader}
                      reading
                      stableReaderBounds={materialBounds}
                      onDocumentInfo={handleDocumentInfo}
                    />
                  ) : showingMemory ? (
                    <div className="mx-auto max-w-xl rounded-[10px] border border-line bg-white p-10 text-center text-[13px] text-muted">
                      This saved teaching moment has no available material preview.
                    </div>
                  ) : cleanAllowed && canOpenClean ? (
                    externalUrl ? (
                      <div className="resource-reference">
                        <div>
                          <h2 className="text-base font-semibold text-ink">{readableStudentMaterialName(resource.name)}</h2>
                          <a href={externalUrl} target="_blank" rel="noopener noreferrer"
                            className="focus-ring mt-4 inline-flex items-center gap-1.5 rounded-[8px] bg-brand px-4 py-2 text-[12px] font-semibold text-white">
                            <ExternalLink size={14} /> Open link
                          </a>
                        </div>
                      </div>
                    ) : (
                      <TeachingContextSurface resource={resource} page={selectedPage} reading readingCrop={fitMode === 'width'} onDocumentInfo={handleDocumentInfo} />
                    )
                  ) : (
                    <div className="resource-reference">
                      <div>
                        <WifiOff size={24} className="mx-auto text-muted" />
                        <p className="mt-3 text-[14px] font-semibold text-ink">
                          {cleanAllowed ? 'Reconnect to study this material' : 'Original file not shared'}
                        </p>

                      </div>
                    </div>
                  )}
                </div>
              </div>

              {!focused && view === 'clean' ? <footer hidden={!downloadable || (!online && !cached)} className="mt-1 flex shrink-0 flex-wrap items-center justify-end gap-2 text-[11px] text-[#667085]">
                <div className="flex flex-wrap items-center gap-2">
                  {view === 'clean' && downloadable && (
                    <button type="button" onClick={onDownload} disabled={Boolean(fileAction) || !online} aria-busy={fileAction === 'save'}
                      className="focus-ring inline-flex items-center gap-1.5 rounded-[7px] border border-line bg-white px-3 py-1.5 font-semibold text-brand hover:bg-subtle">
                      <Download size={14} /> {fileAction === 'save' ? 'Saving…' : cached ? 'Update offline' : 'Save offline'}
                    </button>
                  )}
                  {view === 'clean' && downloadable && cached ? (
                    <button type="button" onClick={onRemoveDownload} disabled={Boolean(fileAction)} title="Remove offline copy" aria-label="Remove offline copy"
                      className="focus-ring rounded-[7px] border border-line bg-white p-1.5 text-muted hover:text-danger">
                      <Trash2 size={14} />
                    </button>
                  ) : null}
                  {view === 'clean' && downloadable && offlineFileUrl && online ? (
                    <a href={offlineFileUrl} target="_blank" rel="noopener noreferrer"
                      className="focus-ring inline-flex items-center gap-1 font-semibold text-brand hover:underline">
                      <ExternalLink size={13} aria-hidden="true" /> Open saved copy
                    </a>
                  ) : null}
                  {view === 'clean' && downloadable && originalFileUrl && online ? (
                    <a href={originalFileUrl} target="_blank" rel="noopener noreferrer"
                      className="focus-ring inline-flex items-center gap-1 font-semibold text-brand hover:underline">
                      <ExternalLink size={13} /> Original file
                    </a>
                  ) : null}
                </div>
              </footer> : null}
            </div>
          </section>
        </div>
        {fullMemoryMode && <dialog ref={toolsHistoryRef} aria-label="Saved views of this section" className="memory-dialog">
          <div className="flex items-center justify-between gap-3"><h2 className="font-semibold text-ink">Saved views · {activeSection?.label}</h2><button className="focus-ring p-2" type="button" aria-label="Close saved views" onClick={() => toolsHistoryRef.current?.close()}><X size={18}/></button></div>
          {!studentReader && <p className="mb-3 text-xs text-muted">Earlier views may include erased writing.</p>}
          <div className="space-y-1">{activeSection?.steps.map((step,index) => <button key={step.key} type="button" aria-current={activeReplayStep?.key === step.key ? 'step' : undefined} onClick={() => { navigateStep(step); toolsHistoryRef.current?.close() }} className={'focus-ring flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm '+(activeReplayStep?.key === step.key?'bg-brand-soft text-brand':'hover:bg-subtle text-ink')}>
            <span>{step.event ? replayCheckpointLabel(step.event, Number(step.checkpoint)) : 'Saved view · '+(navigation.moments[step.visitIndex]?.time || 'Visit '+(activeSection.visits.indexOf(step.visitIndex)+1))}</span>{step.written && <PencilLine size={15} aria-label="Contains teacher writing"/>}
          </button>)}</div>
        </dialog>}
        {fullMemoryMode && <dialog ref={viewOptionsRef} aria-label="Reading options" className="memory-dialog">
          <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Reading options</h2><button className="focus-ring p-2" type="button" aria-label="Close reading options" onClick={() => viewOptionsRef.current?.close()}><X size={18}/></button></div>
          <div role="group" aria-label="Fit and zoom options" className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => {setFitMode('page');setZoom(100);viewOptionsRef.current?.close()}} aria-pressed={fitMode === 'page'} className="memory-option-button">Fit page</button>
            <button type="button" onClick={() => {setFitMode('width');viewOptionsRef.current?.close()}} aria-label="Fit material to viewer width" aria-pressed={fitMode === 'width'} className="memory-option-button">Fit width</button>
            <button type="button" onClick={() => adjustZoom(-25)} disabled={effectiveZoom <= 75} aria-label="Zoom out" className="memory-option-button">− Zoom out</button>
            <button type="button" onClick={() => adjustZoom(25)} disabled={effectiveZoom >= 800} aria-label="Zoom in" className="memory-option-button">+ Zoom in</button>
          </div>
                  {writingViews.length > 0 && <label className="mt-3 flex items-center gap-2 text-[12px] font-medium text-muted">View
                    <select aria-label="Recorded writing view" className="focus-ring min-h-9 max-w-[220px] rounded-lg border border-line bg-white px-2 text-[12px] text-ink"
                      value={writingViewSelection?.key === writingViewKey ? String(writingViewSelection.index) : 'full'}
                      onChange={event => { setWritingViewSelection(event.target.value === 'full' ? null : {key:writingViewKey,index:Number(event.target.value)}); setFitMode('page'); setZoom(100); if (viewerRef.current) { viewerRef.current.scrollTop=0; viewerRef.current.scrollLeft=0 } }}>
                      <option value="full">Full material</option>
                      {writingViews.map((view,index) => <option key={index} value={index}>{'Writing view '+(index+1)+' · '+Math.round(view.zoom*100)+'%'}</option>)}
                    </select></label>}
          <p role="status" className="mt-3 text-sm text-muted">Zoom · {effectiveZoom}%</p>
        </dialog>}
        {teacherTools && <dialog ref={toolsDialogRef} aria-labelledby="memory-teacher-tools-title" className="memory-teacher-dialog m-auto w-[min(92vw,560px)] max-h-[85dvh] overflow-y-auto rounded-xl border border-line bg-white p-4 shadow-xl backdrop:bg-[#101828]/40">
          <div className="mb-3 flex items-center justify-between gap-3"><h2 id="memory-teacher-tools-title" className="text-[17px] font-semibold text-ink">Teacher tools</h2><button type="button" onClick={() => toolsDialogRef.current?.close()} aria-label="Close teacher tools" className="focus-ring grid h-10 w-10 place-items-center rounded-lg border border-line"><X size={18}/></button></div>
          <p className="mb-3 text-[12px] text-muted">Moment {Math.max(0,timelineIndex)+1} of {navigation.moments.length}</p>
          {teacherTools}
        </dialog>}
      </div>
    </WorkspaceShell>
  )
}
