import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  BookOpenText,
  Check,
  Copy,
  FileText,
  Layers,
  NotebookTabs,
  Mic,
  MicOff,
  Monitor,
  School,
  TriangleAlert,
  UsersRound,
  Video,
  VideoOff,
} from 'lucide-react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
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
import { getTeachingMode, isTeachingModeAvailable, TEACHING_MODES } from '../lib/teachingSessionMode'
import { startServerTeachingSession } from '../lib/teachingApi'
import { resolveLessonReuseSelection } from '../lib/lessonReuse'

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

const modeIcons = {
  classroom: School,
  online: Monitor,
  hybrid: UsersRound,
}

function TeachingModeCard({ mode, selected, onSelect }) {
  const meta = getTeachingMode(mode)
  const Icon = modeIcons[mode]
  const available = isTeachingModeAvailable(mode)

  return (
    <button
      type="button"
      onClick={() => { if (available) onSelect(mode) }}
      disabled={!available}
      aria-pressed={selected}
      className={
        'focus-ring rounded-[12px] border p-3.5 text-left transition-colors ' +
        (!available
          ? 'cursor-not-allowed border-line bg-[#F8FAFC] opacity-75'
          : selected
            ? 'border-brand/35 bg-brand-soft/70 shadow-[0_6px_18px_rgba(21,94,239,0.08)]'
            : 'border-line bg-white hover:border-brand/25 hover:bg-[#FBFCFE]')
      }
    >
      <span className={
        'grid h-9 w-9 place-items-center rounded-[9px] ' +
        (selected ? 'bg-brand text-white' : 'bg-[#F2F4F7] text-[#526077]')
      }>
        <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
      </span>
      <span className="mt-2.5 flex items-center justify-between gap-2 ui-label text-ink">
        {meta.label}
        {!available ? (
          <span className="rounded-full border border-line-strong bg-white px-2 py-0.5 text-[10px] font-semibold text-muted">
            Coming soon
          </span>
        ) : null}
      </span>
      <span className="mt-1 block ui-meta font-medium text-muted">
        {available ? meta.description : 'Paused while we focus on reliable in-person teaching'}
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
  onEnter,
}) {
  const mode = getTeachingMode(teachingMode)
  const blockers = [
    !isTeachingModeAvailable(teachingMode) ? 'Online and Hybrid teaching are coming soon' : null,
    mode.requiresLiveConnection && !providerReady ? 'Connect the online classroom' : null,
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
          'ui-control ui-control-lg ui-button focus-ring mt-5 min-h-[48px] w-full text-[14px] font-semibold ' +
          (canEnter
            ? 'border-brand bg-brand text-white hover:bg-brand-strong'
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
  const item = resolveClassWorkspace(classId)

  useEffect(() => {
    let active = true
    const unsubscribe = subscribeToClassResourceChanges(() => {
      if (active) setResourceRevision((value) => value + 1)
    })

    if (item.serverBacked) {
      hydrateClassResources(classId)
    }

    return () => {
      active = false
      unsubscribe()
    }
  }, [classId, item.serverBacked])
  const liveDefaults = useMemo(() => getPreferences('account').live, [])
  const latestSession = useMemo(() => getLatestClassSession(classId), [classId])
  const classSummary = useMemo(
    () => classesPage.classes.find((entry) => entry.id === classId),
    [classId],
  )

  const providerInitiallyReady = classSummary?.state !== 'setup'
  const resources = useMemo(
    () =>
      (item.resources || []).map((resource) => {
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
      }),
    [item.resources, latestSession],
  )

  // Do not restore previously selected remote modes into a new session.
  // Older Online/Hybrid session records remain available for historical viewing.
  const [teachingMode, setTeachingMode] = useState('classroom')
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
  const reuseInitializedRef = useRef(Boolean(reuseSelection?.selectedIds.length))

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
    if (!resources.length) return

    setSelectedResources((current) => {
      const availableIds = new Set(resources.map((resource) => resource.id))
      const retained = current.filter((resourceId) => availableIds.has(resourceId))
      if (reuseSelection) {
        // Resource hydration may finish after navigation. Apply the saved
        // selection once; afterward respect teachers' manual checkbox changes.
        if (!reuseInitializedRef.current) {
          reuseInitializedRef.current = true
          return reuseSelection.selectedIds
        }
        return retained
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

  const selectedMemoryExcludedCount = resources.filter(
    (resource) => selectedResources.includes(resource.id) && !resource.memoryEligible,
  ).length

  const mode = getTeachingMode(teachingMode)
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
    setSelectedResources((current) =>
      current.includes(resourceId)
        ? current.filter((id) => id !== resourceId)
        : [...current, resourceId],
    )
  }

  async function enterClass() {
    if (phase !== 'preflight') return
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

    setStartError('')
    setPhase('joining')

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
        resources: selectedResources,
        liveSessionId: teachingSession.access.activeSession?.id || '',
        serverBacked: Boolean(serverSession),
      },
    })
  }

  return (
    <WorkspaceShell>
      <main className="app-page-enter ui-container-wide ui-page">
        <Link
          to={'/classes/' + item.id}
          className="focus-ring inline-flex items-center gap-2 rounded-[7px] ui-label text-[#42516A] hover:text-brand"
        >
          <ArrowLeft size={16} strokeWidth={1.8} aria-hidden="true" />
          <span>{item.name}</span>
        </Link>

        <div className="mt-5">
          <p className="text-[11px] font-bold uppercase tracking-[0.13em] text-brand">Prepare your classroom</p>
          <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="ui-page-title text-ink">Ready to teach {item.name}?</h1>
              <p className="mt-2 max-w-[760px] text-[14px] leading-6 text-muted">
                Choose your teaching materials, then open the presentation desk. Your new lesson will be saved as Class Memory.
              </p>
            </div>
            <Link to={'/classes/' + item.id + '/memories'}
              className="focus-ring inline-flex items-center gap-2 rounded-[10px] border border-line bg-white px-3.5 py-2.5 text-[12px] font-semibold text-[#46546D] hover:bg-subtle">
              <NotebookTabs size={15} aria-hidden="true" /> Browse past lessons
            </Link>
          </div>
          {reuseSelection ? (
            <div role="status" className="mt-3 rounded-[10px] border border-brand/20 bg-brand-soft/40 px-3 py-3">
              <p className="text-[13px] font-semibold text-brand">Teaching again from Class Memory</p>
              <p className="mt-1 text-[12px] leading-5 text-[#42516A]">
                {reuseSelection.selectedIds.length} of {reuseSelection.requestedCount} saved materials are
                currently available in this class. You can change the selection below.
                This starts a fresh lesson with new annotations and a separate Class Memory.
              </p>
              {reuseSelection.unavailableCount > 0 ? (
                <p className="mt-1 text-[12px] font-medium text-attention-strong">
                  {reuseSelection.unavailableCount} material(s) are no longer attached to this class and won't be included.
                </p>
              ) : null}
            </div>
          ) : continueFrom ? (
            <p className="mt-2 inline-flex rounded-full bg-brand-soft px-3 py-1.5 ui-meta font-semibold text-brand">
              Continue from {continueFrom}
            </p>
          ) : null}
        </div>

        {startError ? (
          <div role="alert" className="mt-4 rounded-row border border-danger/20 bg-danger-soft px-3 py-2.5 ui-body-sm text-danger">
            {startError}
          </div>
        ) : null}

        <div className="app-stagger mt-5 grid gap-4 xl:grid-cols-[minmax(0,1.45fr)_320px] xl:items-start">
          <div className="space-y-4">
            <section className="rounded-[18px] border border-line bg-white p-5 shadow-panel sm:p-6">
              <div className="flex flex-wrap items-start gap-3">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-[14px] bg-brand-soft text-brand">
                  <School size={23} strokeWidth={1.8} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="text-[19px] font-semibold tracking-[-0.02em] text-ink">In-person classroom</h2>
                  <p className="mt-1 text-[13px] leading-5 text-muted">
                    Designed for teaching on a laptop, classroom screen or projector. No call setup required.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-3 py-1.5 text-[11px] font-semibold text-success-strong">
                  <Check size={13} strokeWidth={2.2} aria-hidden="true" /> Ready
                </span>
              </div>
              <div className="mt-5 grid gap-3 border-t border-line pt-4 sm:grid-cols-3">
                <div className="flex items-start gap-2.5">
                  <FileText size={17} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
                  <div><p className="text-[12px] font-semibold text-ink">Present materials</p>
                  <p className="mt-1 text-[11px] leading-4 text-muted">PDF, PPTX and images</p></div>
                </div>
                <div className="flex items-start gap-2.5">
                  <Layers size={17} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
                  <div><p className="text-[12px] font-semibold text-ink">Explain naturally</p>
                  <p className="mt-1 text-[11px] leading-4 text-muted">Annotate and use whiteboards</p></div>
                </div>
                <div className="flex items-start gap-2.5">
                  <BookOpenText size={17} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
                  <div><p className="text-[12px] font-semibold text-ink">Keep the lesson</p>
                  <p className="mt-1 text-[11px] leading-4 text-muted">Review it in Past lessons</p></div>
                </div>
              </div>
            </section>

            {teachingMode === 'classroom' ? (
              <section className="app-panel-interactive rounded-panel border border-line bg-surface p-3.5 shadow-panel">
                <div className="flex items-start gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[9px] bg-brand-soft text-brand">
                    <UsersRound size={17} strokeWidth={1.8} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-[14px] font-semibold text-ink">Your lesson will be remembered</h2>
                    <p className="mt-1 text-[12px] leading-5 text-muted">
                      The pages you teach, your writing, and whiteboard work will become a separate saved lesson you can revisit later.
                    </p>
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      <span className="rounded-[7px] bg-brand-soft px-2.5 py-1.5 ui-meta font-semibold text-brand">
                        Class code {item.classCode}
                      </span>
                      <button
                        type="button"
                        onClick={copyClassCode}
                        className="focus-ring inline-flex items-center gap-1.5 rounded-[7px] px-2 py-1.5 ui-meta font-semibold text-[#42516A] hover:bg-subtle"
                      >
                        {codeCopied ? <Check size={13.5} strokeWidth={2} /> : <Copy size={13.5} strokeWidth={1.8} />}
                        {codeCopied ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  </div>
                </div>
              </section>
            ) : (
              <section className="app-panel-interactive rounded-panel border border-line bg-surface p-4 shadow-panel">
                <div className="border-b border-line pb-2.5">
                  <h2 className="ui-panel-title text-ink">Audio & video</h2>
                </div>

                {!providerReady ? (
                  <div className="mt-3 flex flex-col gap-3 rounded-row border border-attention/25 bg-attention-soft/45 p-3 sm:flex-row sm:items-center">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white text-attention">
                      <TriangleAlert size={17} strokeWidth={1.9} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="ui-label text-ink">Online classroom connection needed</p>
                      <p className="mt-0.5 ui-meta text-muted">Connect once before starting this session.</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setProviderReady(true)}
                      className="ui-control ui-control-sm ui-button focus-ring bg-white text-brand hover:bg-brand-soft"
                    >
                      Connect
                    </button>
                  </div>
                ) : null}

                {/* Live Camera Preview Card */}
                <div className="mt-3 overflow-hidden rounded-[12px] border border-line bg-[#0B1220]">
                  <div className="relative aspect-video w-full overflow-hidden bg-[#070D18]">
                    {camera ? (
                      <video
                        ref={videoPreviewRef}
                        autoPlay
                        playsInline
                        muted
                        className="h-full w-full object-cover scale-x-[-1]"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-white/50">
                        <span className="grid h-12 w-12 place-items-center rounded-full bg-white/10 text-white/70">
                          <VideoOff size={22} strokeWidth={1.8} />
                        </span>
                        <p className="text-[13px] font-medium text-white/70">Camera is turned off</p>
                        <p className="text-[11px] text-white/40">Remote students will view your screen and materials</p>
                      </div>
                    )}
                    <div className="absolute bottom-2.5 left-2.5 flex items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur">
                        {camera ? <Video size={12} className="text-success" /> : <VideoOff size={12} className="text-white/50" />}
                        {camera ? 'Camera preview' : 'Video off'}
                      </span>
                    </div>
                    <div className="absolute bottom-2.5 right-2.5">
                      <span className={'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium backdrop-blur ' + (microphone ? 'bg-success/80 text-white' : 'bg-black/60 text-white/70')}>
                        {microphone ? <Mic size={12} /> : <MicOff size={12} className="text-attention" />}
                        {microphone ? 'Mic ready' : 'Mic muted'}
                      </span>
                    </div>
                  </div>
                </div>

                {mediaError ? (
                  <div role="alert" className="mt-3 flex items-start gap-2.5 rounded-row border border-attention/30 bg-attention-soft/50 p-3 text-[12px] text-[#7A4A05]">
                    <TriangleAlert size={15} className="mt-0.5 shrink-0 text-attention" />
                    <p className="min-w-0 flex-1">{mediaError}</p>
                  </div>
                ) : null}

                <div className="mt-2 divide-y divide-line">
                  <ToggleRow
                    icon={microphone ? Mic : MicOff}
                    title="Microphone"
                    detail={microphone ? 'Microphone on · Students will hear you' : 'Microphone muted · You can unmute inside class'}
                    enabled={microphone}
                    onToggle={() => setMicrophone((value) => !value)}
                  />
                  <ToggleRow
                    icon={camera ? Video : VideoOff}
                    title="Camera"
                    detail={camera ? 'Camera video feed active' : 'Turn on to show your webcam video'}
                    enabled={camera}
                    optional
                    onToggle={() => setCamera((value) => !value)}
                  />
                </div>
              </section>
            )}

            <section className="app-panel-interactive rounded-panel border border-line bg-surface p-3.5 shadow-panel">
              <div className="flex items-center justify-between gap-3 border-b border-line pb-2.5">
                <div>
                  <div><h2 className="text-[17px] font-semibold text-ink">Choose teaching materials</h2>
                    <p className="mt-1 text-[12px] text-muted">Select what you need today. You can also teach using only the whiteboard.</p></div>
                </div>
                <Link
                  to={'/classes/' + item.id + '/resources'}
                  className="focus-ring rounded-[7px] ui-label text-brand hover:underline"
                >
                  Manage
                </Link>
              </div>

              {resources.length ? (
                <div>
                  {resources.map((resource) => (
                    <ResourceRow
                      key={resource.id}
                      item={resource}
                      checked={selectedResources.includes(resource.id)}
                      onToggle={() => toggleResource(resource.id)}
                    />
                  ))}
                </div>
              ) : (
                <div className="py-7 text-center">
                  <FileText size={22} strokeWidth={1.8} className="mx-auto text-muted" />
                  <p className="mt-2 ui-label text-ink">No class materials yet</p>
                  <p className="mt-1 ui-meta text-muted">You can still teach with the whiteboard.</p>
                  <Link
                    to={'/classes/' + item.id + '/resources'}
                    className="focus-ring mt-2 inline-flex rounded-[6px] ui-label text-brand hover:underline"
                  >
                    Add resources
                  </Link>
                </div>
              )}
            </section>
          </div>

          <StartSummary
            teachingMode={teachingMode}
            providerReady={providerReady}
            microphone={microphone}
            camera={camera}
            selectedCount={selectedResources.length}
            excludedCount={selectedMemoryExcludedCount}
            phase={phase}
            onEnter={enterClass}
          />
        </div>
      </main>
    </WorkspaceShell>
  )
}

export default LivePreflightPage
