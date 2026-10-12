import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  Copy,
  FileText,
  Mic,
  Monitor,
  School,
  TriangleAlert,
  UsersRound,
  Video,
} from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import { classesPage } from '../data/classesPage'
import { getLatestClassSession } from '../lib/localSessions'
import { getPreferences } from '../lib/localSettings'
import { getAuthSession } from '../lib/localAuth'
import { recordTeachingSessionStarted } from '../lib/localTeachingAccess'
import { resolveClassWorkspace } from '../lib/classWorkspace'
import { hydrateClassResources } from '../lib/classResourcesApi'
import { getMediaStatus } from '../lib/realtimeClassApi'
import { subscribeToClassResourceChanges } from '../lib/localClassResources'
import { isResourceEligibleForClassMemory } from '../lib/classMemoryContext'
import { getTeachingMode, normalizeTeachingMode, TEACHING_MODES } from '../lib/teachingSessionMode'
import { startServerTeachingSession } from '../lib/teachingApi'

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

  return (
    <button
      type="button"
      onClick={() => onSelect(mode)}
      aria-pressed={selected}
      className={
        'focus-ring rounded-[12px] border p-3.5 text-left transition-colors ' +
        (selected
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
      <span className="mt-2.5 block ui-label text-ink">{meta.label}</span>
      <span className="mt-1 block ui-meta font-medium text-muted">{meta.description}</span>
    </button>
  )
}

function StartSummary({
  teachingMode,
  providerReady,
  microphone,
  selectedCount,
  excludedCount,
  phase,
  onEnter,
}) {
  const mode = getTeachingMode(teachingMode)
  const blockers = [
    mode.requiresLiveConnection && !providerReady ? 'Connect the online classroom' : null,
    mode.requiresMicrophone && !microphone ? 'Turn on your microphone' : null,
  ].filter(Boolean)
  const canEnter = blockers.length === 0 && phase === 'preflight'
  const classroom = teachingMode === 'classroom'

  return (
    <section className="app-panel-enter rounded-panel border border-line bg-surface p-4 shadow-panel xl:sticky xl:top-[84px]">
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
          <h2 className="ui-panel-title text-ink">{blockers.length ? 'Almost ready' : 'Ready'}</h2>
          <p className="mt-0.5 ui-meta text-muted">
            {blockers.length ? blockers[0] : mode.shortLabel + ' · ' + selectedCount + ' ' + (selectedCount === 1 ? 'material' : 'materials')}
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
              Screen sharing available in class
            </span>
          </>
        ) : null}
      </div>

      <button
        type="button"
        disabled={!canEnter}
        onClick={onEnter}
        className={
          'ui-control ui-control-lg ui-button focus-ring mt-4 w-full ' +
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

  const [teachingMode, setTeachingMode] = useState(() =>
    normalizeTeachingMode(latestSession?.teachingMode || 'classroom'),
  )
  const [providerReady, setProviderReady] = useState(item.serverBacked ? false : providerInitiallyReady)
  const [microphone, setMicrophone] = useState(liveDefaults.microphoneOn)
  const microphoneTestCleanup = useRef(null)
  const [micLevel, setMicLevel] = useState(0)
  const [microphoneTest, setMicrophoneTest] = useState('')
  const [mediaStatusLoading, setMediaStatusLoading] = useState(false)
  useEffect(() => {
    if (!item.serverBacked) return undefined
    let active = true
    getMediaStatus()
      .then((result) => { if (active) setProviderReady(Boolean(result.available)) })
      .catch(() => { if (active) setProviderReady(false) })
    return () => { active = false }
  }, [item.serverBacked])

  async function checkMediaProvider() {
    setMediaStatusLoading(true)
    try {
      const response = await getMediaStatus()
      setProviderReady(Boolean(response.available))
      if (!response.available) setStartError('LiveKit is not configured on Django. Add LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET to the backend environment.')
    } finally {
      setMediaStatusLoading(false)
    }
  }

  useEffect(() => () => microphoneTestCleanup.current?.(), [])

  async function testMicrophone() {
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicrophoneTest('Microphone testing requires localhost or HTTPS.')
      return
    }
    microphoneTestCleanup.current?.()
    setMicLevel(0)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false })
      const AudioContextClass = window.AudioContext || window.webkitAudioContext
      if (!AudioContextClass) {
        stream.getTracks().forEach((track) => track.stop())
        setMicrophoneTest('Microphone permission granted. Audio level meter is unavailable in this browser.')
        return
      }
      const context = new AudioContextClass()
      const source = context.createMediaStreamSource(stream)
      const analyser = context.createAnalyser()
      analyser.fftSize = 256
      source.connect(analyser)
      const samples = new Uint8Array(analyser.fftSize)
      let frame = null
      let timer = null
      let stopped = false
      const cleanup = () => {
        if (stopped) return
        stopped = true
        if (frame !== null) window.cancelAnimationFrame(frame)
        if (timer !== null) window.clearTimeout(timer)
        stream.getTracks().forEach((track) => track.stop())
        context.close().catch(() => undefined)
        setMicLevel(0)
      }
      microphoneTestCleanup.current = cleanup
      const measure = () => {
        analyser.getByteTimeDomainData(samples)
        let energy = 0
        for (const value of samples) {
          const sample = (value - 128) / 128
          energy += sample * sample
        }
        const volume = Math.sqrt(energy / samples.length)
        setMicLevel(Math.min(Math.round(volume * 320), 100))
        frame = window.requestAnimationFrame(measure)
      }
      measure()
      setMicrophoneTest('Speak normally. The input meter will run for five seconds.')
      timer = window.setTimeout(() => {
        cleanup()
        setMicrophoneTest('Microphone test finished. Enable the mic when the class starts.')
      }, 5000)
    } catch {
      setMicrophoneTest('Microphone permission denied or no microphone detected. Check your browser settings.')
    }
  }

  const resourceIdsKey = resources.map((resource) => resource.id).join('|')

  const [selectedResources, setSelectedResources] = useState(() => {
    const availableIds = new Set(resources.map((resource) => resource.id))
    const previous = (latestSession?.usedResourceIds || []).filter((resourceId) => availableIds.has(resourceId))
    return previous.length ? previous : resources.map((resource) => resource.id)
  })

  useEffect(() => {
    if (!resources.length) return

    setSelectedResources((current) => {
      const availableIds = new Set(resources.map((resource) => resource.id))
      const retained = current.filter((resourceId) => availableIds.has(resourceId))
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
  }, [resourceIdsKey, latestSession?.id])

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
    if (mode.requiresLiveConnection && !providerReady) return
    if (mode.requiresMicrophone && !microphone) return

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
        resources: selectedResources,
        liveSessionId: teachingSession.access.activeSession?.id || '',
        serverBacked: Boolean(serverSession),
      },
    })
  }

  return (
    <WorkspaceShell>
      <main className="app-page-enter ui-container-standard ui-page">
        <Link
          to={'/classes/' + item.id}
          className="focus-ring inline-flex items-center gap-2 rounded-[7px] ui-label text-[#42516A] hover:text-brand"
        >
          <span aria-hidden="true">←</span>
          {item.name}
        </Link>

        <div className="mt-4">
          <p className="ui-label text-muted">Teaching session</p>
          <h1 className="mt-1 ui-page-title text-ink">Start teaching</h1>
          <p className="mt-1 max-w-[760px] ui-body text-muted">
            Choose a mode, pick your materials, and start.
          </p>
          {continueFrom ? (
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
            <section className="app-panel-interactive rounded-panel border border-line bg-surface p-4 shadow-panel">
              <div>
                <h2 className="ui-panel-title text-ink">Where are your students?</h2>
              </div>

              <div className="mt-3 grid gap-2 md:grid-cols-3">
                {Object.keys(TEACHING_MODES).map((modeId) => (
                  <TeachingModeCard
                    key={modeId}
                    mode={modeId}
                    selected={teachingMode === modeId}
                    onSelect={setTeachingMode}
                  />
                ))}
              </div>
            </section>

            {teachingMode === 'classroom' ? (
              <section className="app-panel-interactive rounded-panel border border-line bg-surface p-3.5 shadow-panel">
                <div className="flex items-start gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[9px] bg-brand-soft text-brand">
                    <UsersRound size={17} strokeWidth={1.8} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="ui-label text-ink">Class Memory saves automatically</h2>
                    <p className="mt-0.5 ui-meta text-muted">
                      Enrolled students receive it after class. Following live is optional.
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
                  <h2 className="ui-panel-title text-ink">Audio & screen sharing</h2>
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
                      onClick={checkMediaProvider}
                      disabled={mediaStatusLoading}
                      className="ui-control ui-control-sm ui-button focus-ring bg-white text-brand hover:bg-brand-soft"
                    >
                      {mediaStatusLoading ? 'Checking…' : 'Check connection'}
                    </button>
                  </div>
                ) : null}

                <div className="divide-y divide-line">
                  <ToggleRow
                    icon={Mic}
                    title="Microphone"
                    detail={microphone ? 'Required for remote students' : 'Turn on to start'}
                    enabled={microphone}
                    onToggle={() => setMicrophone((value) => !value)}
                  />
                  <div className="py-3">
                    <button type="button" onClick={testMicrophone} className="ui-control ui-control-sm ui-button focus-ring border border-line bg-white text-brand">
                      Test microphone permission
                    </button>
                    {microphoneTest ? <p role="status" className="mt-2 text-[12px] text-muted">{microphoneTest}</p> : null}
                    <div aria-label="Microphone input level" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={micLevel}
                      className="mt-2 h-2 overflow-hidden rounded-full bg-[#E4E7EC]">
                      <div className="h-full rounded-full bg-brand transition-[width] duration-75" style={{ width: micLevel + '%' }} />
                    </div>
                  </div>
                </div>
              </section>
            )}

            <section className="app-panel-interactive rounded-panel border border-line bg-surface p-3.5 shadow-panel">
              <div className="flex items-center justify-between gap-3 border-b border-line pb-2.5">
                <div>
                  <h2 className="ui-panel-title text-ink">Teaching materials</h2>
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
