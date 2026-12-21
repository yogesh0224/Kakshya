import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  BookOpenText,
  Check,
  Copy,
  ArrowUp,
  ArrowDown,
  FileText,
  Layers,
  NotebookTabs,
  Mic,
  MicOff,
  School,
  TriangleAlert,
  UsersRound,
  Video,
  VideoOff,
} from 'lucide-react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import BoardPinButton from '../components/BoardPinButton'
import WorkspaceShell from '../components/WorkspaceShell'
import { classesPage } from '../data/classesPage'
import { getLatestClassSession } from '../lib/localSessions'
import { getPreferences } from '../lib/localSettings'
import { getAuthSession } from '../lib/localAuth'
import { recordTeachingSessionStarted } from '../lib/localTeachingAccess'
import { resolveClassWorkspace } from '../lib/classWorkspace'
import { hydrateClassResources } from '../lib/classResourcesApi'
import { subscribeToClassResourceChanges } from '../lib/localClassResources'
import { isResourceEligibleForClassMemory } from '../lib/classMemoryContext'
import { getTeachingMode, isTeachingModeAvailable } from '../lib/teachingSessionMode'
import { startServerTeachingSession } from '../lib/teachingApi'
import { resolveLessonReuseSelection, moveSelectedLessonResource } from '../lib/lessonReuse'

function ToggleRow({ icon: Icon, title, detail, enabled, onToggle, optional = false }) {
  return (
    <div className="app-row-interactive flex min-h-[68px] items-center gap-3 border-b border-line py-3 last:border-b-0">
      <span className={
        enabled
          ? 'grid h-10 w-10 shrink-0 place-items-center rounded-control bg-success-soft text-success'
          : 'grid h-10 w-10 shrink-0 place-items-center rounded-control bg-[#F2F4F7] text-muted'
      }>
        <Icon size={18} strokeWidth={1.9} aria-hidden="true" />
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="ui-label text-ink">{title}</p>
          {optional ? (
            <span className="rounded-full bg-[#F2F4F7] px-2 py-0.5 ui-meta font-medium text-muted">Optional</span>
          ) : null}
        </div>
        <p className="mt-0.5 ui-meta text-muted">{detail}</p>
      </div>

      <button
        type="button"
        onClick={onToggle}
        aria-pressed={enabled}
        className={
          'focus-ring relative h-10 w-14 shrink-0 rounded-full transition-colors ' +
          (enabled ? 'bg-success' : 'bg-[#D0D5DD]')
        }
      >
        <span
          className={
            'absolute top-2 h-6 w-6 rounded-full bg-white shadow-sm transition-transform ' +
            (enabled ? 'left-7' : 'left-1')
          }
        />
        <span className="sr-only">{enabled ? 'Turn off' : 'Turn on'} {title}</span>
      </button>
    </div>
  )
}

function ResourceRow({ item, checked, onToggle }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={checked}
      className="app-row-interactive focus-ring flex min-h-[64px] w-full items-center gap-3 border-b border-line px-1 py-2.5 text-left last:border-b-0"
    >
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-control bg-brand-soft text-brand">
        <FileText size={17} strokeWidth={1.8} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate ui-label text-ink">{item.name}</span>
        <span className="mt-0.5 block truncate ui-meta text-muted">{item.type} · {item.context}</span>
        {!item.memoryEligible ? (
          <span className="mt-1 block ui-meta font-semibold text-attention">Not saved to Class Memory</span>
        ) : null}
      </span>
      <span className={
        checked
          ? 'grid h-5 w-5 shrink-0 place-items-center rounded-[5px] bg-brand text-white'
          : 'grid h-5 w-5 shrink-0 place-items-center rounded-[5px] border border-line-strong bg-white text-transparent'
      }>
        <Check size={12} strokeWidth={2.2} aria-hidden="true" />
      </span>
    </button>
  )
}

function StartSummary({
  teachingMode,
  providerReady,
  microphone,
  camera,
  selectedCount,
  excludedCount,
  phase,
  resourcesVerified,
  blockedClass,
  onEnter,
}) {
  const mode = getTeachingMode(teachingMode)
  const blockers = [
    !isTeachingModeAvailable(teachingMode) ? 'Online and Hybrid teaching are coming soon' : null,
    mode.requiresLiveConnection && !providerReady ? 'Connect the online classroom' : null,
    blockedClass ? 'This class is paused or archived; teaching cannot start.' : null,
    !resourcesVerified ? 'Confirm class materials before starting. Retry the fetch below.' : null,
  ].filter(Boolean)
  const micMutedWarning = mode.requiresMicrophone && !microphone ? 'Microphone is muted (you can unmute during session)' : null
  const canEnter = blockers.length === 0 && phase === 'preflight'
  const classroom = teachingMode === 'classroom'

  return (
    <section className="app-panel-enter rounded-[18px] border border-line bg-white p-5 shadow-panel xl:sticky xl:top-[84px]">
      <div className="flex items-center gap-3">
        <span className={
          blockers.length
            ? 'grid h-9 w-9 shrink-0 place-items-center rounded-full bg-attention-soft text-attention'
            : 'grid h-9 w-9 shrink-0 place-items-center rounded-full bg-success-soft text-success'
        }>
          {blockers.length
            ? <TriangleAlert size={17} strokeWidth={1.9} aria-hidden="true" />
            : <Check size={17} strokeWidth={2.1} aria-hidden="true" />}
        </span>
        <div className="min-w-0">
          <h2 className="text-[17px] font-semibold text-ink">{blockers.length ? 'Check your setup' : 'Teaching desk ready'}</h2>
          <p className="mt-0.5 ui-meta text-muted">
            {blockers.length
              ? blockers[0]
              : micMutedWarning
                ? micMutedWarning
                : mode.shortLabel + ' · ' + selectedCount + ' ' + (selectedCount === 1 ? 'material' : 'materials')}
          </p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 ui-meta">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-2.5 py-1.5 font-semibold text-success-strong">
          <Check size={12.5} strokeWidth={2.1} />
          Class Memory will save
        </span>
        {excludedCount ? (
          <span className="rounded-full bg-attention-soft px-2.5 py-1.5 font-semibold text-[#7A4A05]">
            {excludedCount} selected {excludedCount === 1 ? 'material won’t' : 'materials won’t'} be saved to Class Memory
          </span>
        ) : null}
        {!classroom ? (
          <>
            <span className="rounded-full bg-[#F2F4F7] px-2.5 py-1.5 font-medium text-[#526077]">
              Mic {microphone ? 'on' : 'off'}
            </span>
            <span className="rounded-full bg-[#F2F4F7] px-2.5 py-1.5 font-medium text-[#526077]">
              Camera {camera ? 'on' : 'off'}
            </span>
          </>
        ) : null}
      </div>

      <button
        type="button"
        disabled={!canEnter}
        onClick={onEnter}
        className={
          'focus-ring mt-5 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[10px] border px-4 text-[14px] font-semibold transition-colors ' +
          (canEnter
            ? 'border-[#155EEF] bg-[#155EEF] text-white hover:bg-[#004EEB]'
            : phase === 'joining'
              ? 'cursor-wait border-brand/50 bg-brand/70 text-white'
              : 'cursor-not-allowed border-[#E4E7EC] bg-[#E4E7EC] text-muted')
        }
      >
        {classroom
          ? <School size={17} strokeWidth={2} aria-hidden="true" />
          : <Video size={17} strokeWidth={2} aria-hidden="true" />}
        {phase === 'joining'
          ? 'Opening teaching desk…'
          : classroom
            ? 'Start teaching'
            : teachingMode === 'hybrid'
              ? 'Start hybrid class'
              : 'Start online class'}
      </button>
    </section>
  )
}

function LivePreflightPage() {
  const { classId } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const session = getAuthSession()
  const [, setResourceRevision] = useState(0)
  const [resourcesLoading, setResourcesLoading] = useState(false)
  const [resourcesError, setResourcesError] = useState('')
  const [verifiedClassId, setVerifiedClassId] = useState('')
  const [resourceRetry, setResourceRetry] = useState(0)
  const startLock = useRef(false)
  const item = resolveClassWorkspace(classId)

  useEffect(() => {
    let active = true
    const unsubscribe = subscribeToClassResourceChanges(() => {
      if (active) setResourceRevision((value) => value + 1)
    })

    if (item.serverBacked) {
      setResourcesLoading(true)
      setResourcesError('')
      setVerifiedClassId('')
      hydrateClassResources(classId).then((result) => {
        if (!active) return
        setResourcesLoading(false)
        setResourcesError(result.ok ? '' : result.error || 'Could not verify available class resources.')
        setVerifiedClassId(result.ok ? classId : '')
      })
    }

    return () => {
      active = false
      unsubscribe()
    }
  }, [classId, item.serverBacked, resourceRetry])
  const liveDefaults = useMemo(() => getPreferences('account').live, [])
  const latestSession = useMemo(() => getLatestClassSession(classId), [classId])
  const classSummary = useMemo(
    () => classesPage.classes.find((entry) => entry.id === classId),
    [classId],
  )

  const providerInitiallyReady = classSummary?.state !== 'setup'
  // Never prepare or preselect materials from stale account-scoped browser
  // cache before Django has confirmed this teacher's ownership.
  const resourcesVerified = !item.serverBacked ||
    (verifiedClassId === classId && !resourcesLoading && !resourcesError)
  const resources = useMemo(
    () => {
      const verifiedMaterials = resourcesVerified ? (item.resources || []) : []
      return verifiedMaterials.map((resource) => {
        const savedPosition = latestSession?.resourcePositions?.[resource.id]
        const isLastResource = latestSession?.lastResourceId === resource.id
        const type = resource.type === 'slides' ? 'Slides' : resource.type === 'image' ? 'Image' : resource.type === 'link' ? 'Link' : 'PDF'

        return {
          id: resource.id,
          name: resource.name,
          type,
          memoryEligible: isResourceEligibleForClassMemory(resource),
          context:
            savedPosition && resource.type !== 'image'
              ? 'Resume at ' + (resource.type === 'slides' ? 'slide ' : 'page ') + savedPosition
              : isLastResource
                ? 'Used in your last class'
                : 'Ready for class',
        }
      })
    },
    [item.resources, latestSession, resourcesVerified],
  )

  // Do not restore previously selected remote modes into a new session.
  // Older Online/Hybrid session records remain available for historical viewing.
  const teachingMode = 'classroom'
  const [providerReady, setProviderReady] = useState(providerInitiallyReady)
  const [microphone, setMicrophone] = useState(liveDefaults.microphoneOn)
  const [camera, setCamera] = useState(liveDefaults.cameraOn)
  const [mediaError, setMediaError] = useState('')
  const streamRef = useRef(null)
  const videoPreviewRef = useRef(null)
  const resourceIdsKey = resources.map((resource) => resource.id).join('|')
  // Only IDs belonging to this class may be reused. No strokes, boards or
  // snapshots are carried into the new session from navigation state.
  const reuseSelection = resolveLessonReuseSelection(
    location.state?.lessonReuse, classId, resources,
  )
  // Keep the current reuse suggestion authoritative through asynchronous
  // Django hydration until the teacher explicitly edits the selection.
  // A one-shot initialized flag could lock in zero selections when a stale
  // local snapshot arrived before the verified server resources.
  const selectionEditedRef = useRef(false)
  const selectionContextRef = useRef(classId + ':' + (reuseSelection?.memoryId || ''))
  // Remote class materials often arrive after the first render. Apply
  // initial defaults once when verified resources arrive, but never
  // automatically reselect items after a teacher deliberately unchecks all.
  const defaultSelectionInitializedRef = useRef(resources.length > 0)

  useEffect(() => {
    if (teachingMode === 'classroom') {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop())
        streamRef.current = null
      }
      if (videoPreviewRef.current) {
        videoPreviewRef.current.srcObject = null
      }
      return undefined
    }

    let active = true

    async function syncMedia() {
      if (!camera && !microphone) {
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((track) => track.stop())
          streamRef.current = null
        }
        if (videoPreviewRef.current) {
          videoPreviewRef.current.srcObject = null
        }
        setMediaError('')
        return
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        setMediaError('Media devices are not supported in this browser.')
        return
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: camera ? { width: { ideal: 640 }, height: { ideal: 360 } } : false,
          audio: microphone,
        })

        if (!active) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }

        if (streamRef.current) {
          streamRef.current.getTracks().forEach((track) => track.stop())
        }
        streamRef.current = stream

        if (videoPreviewRef.current && camera) {
          videoPreviewRef.current.srcObject = stream
        }
        setMediaError('')
      } catch (err) {
        if (!active) return
        console.warn('Preflight media stream warning:', err)
        if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
          setMediaError('Camera or microphone permission was blocked in browser settings.')
        } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
          setMediaError('No camera or microphone device was detected on your computer.')
        } else {
          setMediaError('Could not start media: ' + (err.message || 'Device unavailable'))
        }
      }
    }

    syncMedia()

    return () => {
      active = false
    }
  }, [teachingMode, camera, microphone])

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop())
        streamRef.current = null
      }
    }
  }, [])

  const [selectedResources, setSelectedResources] = useState(() => {
    if (reuseSelection) return reuseSelection.selectedIds
    const availableIds = new Set(resources.map((resource) => resource.id))
    const previous = (latestSession?.usedResourceIds || []).filter((resourceId) => availableIds.has(resourceId))
    return previous.length ? previous : resources.map((resource) => resource.id)
  })

  useEffect(() => {
    const selectionContext = classId + ':' + (reuseSelection?.memoryId || '')
    if (selectionContextRef.current !== selectionContext) {
      selectionContextRef.current = selectionContext
      selectionEditedRef.current = false
    }
    if (!resources.length) return

    setSelectedResources((current) => {
      const availableIds = new Set(resources.map((resource) => resource.id))
      const retained = current.filter((resourceId) => availableIds.has(resourceId))
      if (reuseSelection) {
        // Revalidate the proposed order whenever Django's authorized resource
        // set changes. Never let an early empty selection masquerade as the
        // teacher's choice; once edited, keep the teacher's exact choices.
        if (!selectionEditedRef.current) return reuseSelection.selectedIds
        return retained
      }
      if (!defaultSelectionInitializedRef.current) {
        defaultSelectionInitializedRef.current = true
        const previous = (latestSession?.usedResourceIds || []).filter((resourceId) =>
          availableIds.has(resourceId),
        )
        return previous.length ? previous : resources.map((resource) => resource.id)
      }
      if (
        retained.length === current.length &&
        retained.every((resourceId, index) => resourceId === current[index])
      ) {
        return current
      }
      if (retained.length) return retained

      const previous = (latestSession?.usedResourceIds || []).filter((resourceId) =>
        availableIds.has(resourceId),
      )
      return previous.length ? previous : resources.map((resource) => resource.id)
    })
  }, [resourceIdsKey, latestSession?.id, reuseSelection?.memoryId])

  const [phase, setPhase] = useState('preflight')
  const [startError, setStartError] = useState('')
  const [codeCopied, setCodeCopied] = useState(false)

  // Django can finish verifying class resources just before the selection
  // synchronization effect commits. Never launch an unintended whiteboard-only
  // lesson in that render gap. Preserve an *explicit* deselect-all by honoring
  // selectionEditedRef, and preserve Class Memory's proposed reuse order.
  const effectiveSelectedResources =
    !selectionEditedRef.current && resourcesVerified && resources.length &&
    !selectedResources.length
      ? (reuseSelection ? reuseSelection.selectedIds : resources.map((resource) => resource.id))
      : selectedResources
  const selectedInOrder = effectiveSelectedResources
    .map((id) => resources.find((resource) => resource.id === id))
    .filter(Boolean)
  const selectedMemoryExcludedCount = resources.filter(
    (resource) => effectiveSelectedResources.includes(resource.id) && !resource.memoryEligible,
  ).length

  const mode = getTeachingMode(teachingMode)
  const blockedClass = Boolean(item.operationalStatus &&
    item.operationalStatus !== 'active')
  const continueFrom = latestSession
    ? latestSession.lastResourceName +
      (latestSession.lastPosition
        ? ' · ' +
          (resources.find((resource) => resource.id === latestSession.lastResourceId)?.type === 'Slides'
            ? 'slide '
            : 'page ') +
          latestSession.lastPosition
        : '')
    : item.nextClass?.lastTaught || ''

  async function copyClassCode() {
    try {
      await navigator.clipboard.writeText(item.classCode)
      setCodeCopied(true)
      window.setTimeout(() => setCodeCopied(false), 1600)
    } catch {
      setCodeCopied(false)
    }
  }

  function toggleResource(resourceId) {
    const initialFallback = effectiveSelectedResources
    const wasEdited = selectionEditedRef.current
    selectionEditedRef.current = true
    setSelectedResources((current) => {
      // If the first click lands during the verification/effect boundary,
      // toggle the *visible* selection, not an invisible empty draft.
      const source = !wasEdited && !current.length ? initialFallback : current
      return source.includes(resourceId)
        ? source.filter((id) => id !== resourceId)
        : [...source, resourceId]
    })
  }

  function moveResource(resourceId, direction) {
    const initialFallback = effectiveSelectedResources
    const wasEdited = selectionEditedRef.current
    selectionEditedRef.current = true
    setSelectedResources((current) => {
      const source = !wasEdited && !current.length ? initialFallback : current
      return moveSelectedLessonResource(source, resourceId, direction)
    })
  }

  async function enterClass() {
    if (startLock.current || phase !== 'preflight') return
    if (blockedClass) { setStartError('This class is paused or archived. Return to your class overview.'); return }
    if (!resourcesVerified) { setStartError('Class materials are not verified yet. Retry loading resources.'); return }
    if (!isTeachingModeAvailable(teachingMode)) {
      setStartError('Online and Hybrid teaching are coming soon. Choose In classroom.')
      return
    }
    if (mode.requiresLiveConnection && !providerReady) return

    // Clean up preflight media streams before switching views
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }

    startLock.current = true
    setStartError('')
    setPhase('joining')

    try {
    let serverSession = null
    if (item.serverBacked) {
      const started = await startServerTeachingSession(item.id, teachingMode)
      if (!started.ok || !started.session) {
        setStartError(started.error || 'Kakshya could not start this teaching session.')
        setPhase('preflight')
        return
      }
      // Reusing Class Memory must create a *new* record; Django can otherwise
      // return an existing active session with HTTP 200. Never mix their work.
      if (reuseSelection && started.resumed) {
        setStartError('A teaching session is still active. End it before starting a new lesson from Class Memory.')
        setPhase('preflight')
        return
      }
      // Django may resume an existing Online/Hybrid session regardless of the
      // requested mode. Never relabel that remote session as an in-person class.
      if (started.session.teachingMode !== 'classroom') {
        setStartError('An Online or Hybrid session is still active. End that session before starting a new in-person class.')
        setPhase('preflight')
        return
      }
      serverSession = started.session
    }

    const teachingSession = recordTeachingSessionStarted(
      session?.userId,
      item.id,
      teachingMode,
      serverSession,
    )
    if (!teachingSession.ok) {
      setStartError(teachingSession.error || 'Teaching session is not available for this account.')
      setPhase('preflight')
      return
    }

    navigate('/classes/' + item.id + '/live', {
      state: {
        teachingMode,
        microphone: teachingMode === 'classroom' ? false : microphone,
        camera: teachingMode === 'classroom' ? false : camera,
        resources: effectiveSelectedResources,
        liveSessionId: teachingSession.access.activeSession?.id || '',
        serverBacked: Boolean(serverSession),
      },
    })
    } catch {
      setStartError('Teaching could not start. Check your connection and try again.')
      setPhase('preflight')
    } finally {
      startLock.current = false
    }
  }

  return (
    <WorkspaceShell>
      <main className="app-page-enter ui-container-wide ui-page">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
          <div className="min-w-0">
            <Link to={'/classes/' + item.id}
              className="focus-ring inline-flex items-center gap-1.5 text-[12px] font-medium text-[#526077] hover:text-brand">
              <ArrowLeft size={15} aria-hidden="true" /> {item.name}
            </Link>
            <h1 className="mt-2 text-[25px] font-semibold leading-[1.2] tracking-[-0.03em] text-ink">
              Prepare lesson
            </h1>
            <p className="mt-1 text-[12px] text-muted">In-person classroom · {item.name}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {item.serverBacked && !item.organizationId && (!item.operationalStatus || item.operationalStatus === 'active') &&
              <BoardPinButton key={item.id} item={item} />}
            <Link to={'/classes/' + item.id + '/memories'}
              className="focus-ring inline-flex h-10 items-center gap-2 rounded-[9px] border border-line bg-white px-3.5 text-[12px] font-semibold text-[#42516A] hover:bg-subtle">
              <NotebookTabs size={15} aria-hidden="true" /> Past lessons
            </Link>
          </div>
        </div>

        {reuseSelection ? (
          <div role="status" className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-brand/20 bg-brand-soft/50 px-4 py-3">
            <div className="flex min-w-0 items-center gap-2">
              <BookOpenText size={17} className="shrink-0 text-brand" aria-hidden="true" />
              <span className="text-[12px] font-semibold text-ink">Teaching again from Class Memory</span>
            </div>
            <span className="text-[12px] text-[#526077]">
              {reuseSelection.selectedIds.length} of {reuseSelection.requestedCount} materials available · New lesson, clean annotations
            </span>
            {reuseSelection.unavailableCount > 0 ? (
              <p className="w-full text-[12px] font-medium text-attention-strong">
                {reuseSelection.unavailableCount} former material(s) are no longer available in this class.
              </p>
            ) : null}
          </div>
        ) : continueFrom ? (
          <p className="mt-3 text-[12px] font-medium text-[#526077]">Previously taught: {continueFrom}</p>
        ) : null}

        {item.serverBacked && resourcesLoading ? (
          <p role="status" className="mt-4 ui-body-sm text-muted">Checking authorized class materials…</p>
        ) : null}
        {resourcesError ? (
          <div role="alert" className="mt-4 flex flex-wrap items-center gap-2 rounded-[10px] border border-danger/20 bg-danger-soft px-3 py-2.5 text-[12px] text-danger">
            <span>{resourcesError} Your previous material choices are not confirmed.</span>
            <button type="button" onClick={() => setResourceRetry((value) => value + 1)}
              className="focus-ring font-semibold underline">Retry class materials</button>
            <Link to={'/classes/' + item.id + '/resources'} className="focus-ring font-semibold underline">
              Manage materials
            </Link>
          </div>
        ) : null}
        {blockedClass ? (
          <p role="alert" className="mt-4 ui-body-sm text-attention-strong">
            This class is {item.operationalStatus}; teaching cannot start until it is active.
          </p>
        ) : null}
        {startError ? (
          <div role="alert" className="mt-4 rounded-[10px] border border-danger/20 bg-danger-soft px-3 py-2.5 text-[12px] text-danger">
            {startError}
          </div>
        ) : null}

        <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_290px] lg:items-start">
          <section className="overflow-hidden rounded-[14px] border border-line bg-white shadow-panel">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
              <div>
                <h2 className="text-[17px] font-semibold text-ink">Teaching materials</h2>
                <p className="mt-1 text-[12px] text-muted">
                  {selectedInOrder.length} selected · PDF, slides, images and whiteboard
                </p>
              </div>
              <Link to={'/classes/' + item.id + '/resources'}
                className="focus-ring inline-flex items-center gap-1.5 rounded-[8px] border border-line px-3 py-2 text-[12px] font-semibold text-brand hover:bg-brand-soft">
                Manage materials
              </Link>
            </div>
            {item.serverBacked && !resourcesVerified ? (
              <p role="status" className="px-5 py-8 text-[12px] text-muted">
                {resourcesError ? 'Class materials unavailable. Retry or manage the class above.' : 'Checking materials against your class access…'}
              </p>
            ) : resources.length ? (
              <div className="max-h-[440px] overflow-y-auto px-5">
                {resources.map((resource) => (
                  <ResourceRow
                    key={resource.id}
                    item={resource}
                    checked={effectiveSelectedResources.includes(resource.id)}
                    onToggle={() => toggleResource(resource.id)}
                  />
                ))}
              </div>
            ) : (
              <div className="px-5 py-8 text-center">
                <FileText size={22} className="mx-auto text-muted" aria-hidden="true" />
                <p className="mt-2 text-[13px] font-medium text-ink">No materials attached</p>
                <p className="mt-1 text-[12px] text-muted">Start with a blank whiteboard or add a resource.</p>
              </div>
            )}
            {resourcesVerified && selectedInOrder.length > 1 ? (
              <details className="group border-t border-line px-5 py-3">
                <summary className="focus-ring flex min-h-10 cursor-pointer list-none items-center justify-between gap-3 rounded-md text-left [&::-webkit-details-marker]:hidden">
                  <span>
                    <span className="block text-[13px] font-semibold text-brand">Teaching material order</span>
                    <span className="mt-0.5 block text-[12px] text-muted">
                      {selectedInOrder.length} selected · Open to rearrange
                    </span>
                  </span>
                  <ArrowDown size={16} aria-hidden="true" className="shrink-0 text-brand transition-transform group-open:rotate-180" />
                </summary>
                <p className="mt-2 text-[12px] text-muted">
                  Materials open in this order. Adjust only if you want to change it.
                </p>
                <ol aria-label="Selected material teaching order" className="mt-3 space-y-2">
                  {selectedInOrder.map((resource, index) => (
                    <li key={resource.id} className="flex min-w-0 items-center gap-2 rounded-[8px] border border-line bg-white px-3 py-2">
                      <span className="w-6 shrink-0 text-center text-[12px] font-semibold text-brand">{index + 1}</span>
                      <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-ink">{resource.name}</span>
                      <button type="button" onClick={() => moveResource(resource.id, 'up')}
                        disabled={index === 0} aria-label={'Move ' + resource.name + ' earlier'}
                        className="focus-ring grid h-9 w-9 shrink-0 place-items-center rounded-[8px] border border-line text-brand hover:bg-brand-soft disabled:cursor-not-allowed disabled:opacity-35">
                        <ArrowUp size={15} aria-hidden="true" />
                      </button>
                      <button type="button" onClick={() => moveResource(resource.id, 'down')}
                        disabled={index === selectedInOrder.length - 1} aria-label={'Move ' + resource.name + ' later'}
                        className="focus-ring grid h-9 w-9 shrink-0 place-items-center rounded-[8px] border border-line text-brand hover:bg-brand-soft disabled:cursor-not-allowed disabled:opacity-35">
                        <ArrowDown size={15} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ol>
              </details>
            ) : null}
            <div className="border-t border-line bg-[#FAFBFD] px-5 py-3 text-[12px] text-[#526077]">
              {item.serverBacked && !resourcesVerified ? (
                <p role="status">Checking class materials before teaching.</p>
              ) : selectedInOrder.length > 1 ? (
                <>
                  <p className="truncate font-medium text-ink"
                    title={selectedInOrder.map((resource) => resource.name).join(' → ')}>
                    Teaching order: {selectedInOrder[0].name} → {selectedInOrder[1].name}
                    {selectedInOrder.length > 2 ? ' → +' + (selectedInOrder.length - 2) + ' more' : ''}
                  </p>
                  <p className="mt-1">Open Teaching material order to rearrange your lesson.</p>
                </>
              ) : selectedInOrder.length === 1 ? (
                <p className="truncate" title={selectedInOrder[0].name}>
                  Start with: {selectedInOrder[0].name}
                </p>
              ) : (
                <p>No materials selected — start directly on a whiteboard.</p>
              )}
            </div>
          </section>

          <StartSummary
            teachingMode={teachingMode}
            providerReady={providerReady}
            microphone={microphone}
            camera={camera}
            selectedCount={selectedInOrder.length}
            excludedCount={selectedMemoryExcludedCount}
            phase={phase}
            resourcesVerified={resourcesVerified}
            blockedClass={blockedClass}
            onEnter={enterClass}
          />
        </div>
      </main>
    </WorkspaceShell>
  )
}

export default LivePreflightPage
