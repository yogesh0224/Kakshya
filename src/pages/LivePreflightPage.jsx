import { useMemo, useState } from 'react'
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
import { getTeachingMode, normalizeTeachingMode, TEACHING_MODES } from '../lib/teachingSessionMode'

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
      <span className="mt-1 block ui-meta leading-[18px] text-muted">{meta.description}</span>
    </button>
  )
}

function StartSummary({
  teachingMode,
  providerReady,
  microphone,
  camera,
  selectedCount,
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
      <div className="flex items-start gap-3">
        <span className={
          blockers.length
            ? 'grid h-10 w-10 shrink-0 place-items-center rounded-full bg-attention-soft text-attention'
            : 'grid h-10 w-10 shrink-0 place-items-center rounded-full bg-success-soft text-success'
        }>
          {blockers.length
            ? <TriangleAlert size={18} strokeWidth={1.9} aria-hidden="true" />
            : <Check size={18} strokeWidth={2.1} aria-hidden="true" />}
        </span>
        <div>
          <h2 className="ui-panel-title text-ink">
            {blockers.length ? 'Almost ready' : 'Ready to teach'}
          </h2>
          <p className="mt-1 ui-meta text-muted">
            {blockers.length
              ? blockers[0]
              : classroom
                ? 'Kakshya will save this lesson to the Class Notebook.'
                : 'The teaching desk is ready.'}
          </p>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2">
        <div className="rounded-control bg-[#F8FAFD] px-2.5 py-2.5 text-center">
          <p className="ui-label text-[#42516A]">{mode.shortLabel}</p>
          <p className="mt-0.5 ui-meta text-muted">Mode</p>
        </div>
        <div className="rounded-control bg-[#F8FAFD] px-2.5 py-2.5 text-center">
          <p className="ui-label text-brand">{selectedCount}</p>
          <p className="mt-0.5 ui-meta text-muted">{selectedCount === 1 ? 'Material' : 'Materials'}</p>
        </div>
        <div className="rounded-control bg-[#F8FAFD] px-2.5 py-2.5 text-center">
          <p className="text-[12px] font-semibold text-success-strong">Will save</p>
          <p className="mt-0.5 ui-meta text-muted">Memory</p>
        </div>
      </div>

      {!classroom ? (
        <p className="mt-3 ui-meta text-muted">
          Microphone {microphone ? 'on' : 'off'} · Camera {camera ? 'on' : 'off'}
        </p>
      ) : null}

      {blockers.length > 1 ? (
        <div className="mt-4 rounded-control bg-attention-soft/45 px-3 py-3">
          {blockers.map((blocker) => (
            <p key={blocker} className="flex items-center gap-2 ui-meta text-[#42516A]">
              <span className="h-1.5 w-1.5 rounded-full bg-attention" />
              {blocker}
            </p>
          ))}
        </div>
      ) : null}

      <button
        type="button"
        disabled={!canEnter}
        onClick={onEnter}
        className={
          'ui-control ui-control-lg ui-button focus-ring mt-5 w-full ' +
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
  const item = resolveClassWorkspace(classId)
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
  const [providerReady, setProviderReady] = useState(providerInitiallyReady)
  const [microphone, setMicrophone] = useState(liveDefaults.microphoneOn)
  const [camera, setCamera] = useState(liveDefaults.cameraOn)
  const [selectedResources, setSelectedResources] = useState(() => {
    const availableIds = new Set(resources.map((resource) => resource.id))
    const previous = (latestSession?.usedResourceIds || []).filter((resourceId) => availableIds.has(resourceId))
    return previous.length ? previous : resources.map((resource) => resource.id)
  })
  const [phase, setPhase] = useState('preflight')
  const [codeCopied, setCodeCopied] = useState(false)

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

  function enterClass() {
    if (phase !== 'preflight') return
    if (mode.requiresLiveConnection && !providerReady) return
    if (mode.requiresMicrophone && !microphone) return

    const teachingSession = recordTeachingSessionStarted(session?.userId, item.id, teachingMode)
    if (!teachingSession.ok) {
      navigate('/teach', { replace: true })
      return
    }

    setPhase('joining')
    window.setTimeout(() => {
      navigate('/classes/' + item.id + '/live', {
        state: {
          teachingMode,
          microphone: teachingMode === 'classroom' ? false : microphone,
          camera: teachingMode === 'classroom' ? false : camera,
          resources: selectedResources,
          liveSessionId: teachingSession.access.activeSession?.id || '',
        },
      })
    }, 300)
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
            Teach in the room, online, or both. Students get the same Class Notebook afterward.
          </p>
          {continueFrom ? (
            <p className="mt-2 inline-flex rounded-full bg-brand-soft px-3 py-1.5 ui-meta font-semibold text-brand">
              Continue from {continueFrom}
            </p>
          ) : null}
        </div>

        <div className="app-stagger mt-5 grid gap-4 xl:grid-cols-[minmax(0,1.45fr)_320px] xl:items-start">
          <div className="space-y-4">
            <section className="app-panel-interactive rounded-panel border border-line bg-surface p-4 shadow-panel">
              <div>
                <h2 className="ui-panel-title text-ink">How are you teaching today?</h2>
                <p className="mt-0.5 ui-meta text-muted">Choose where your students are today.</p>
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
                    <h2 className="ui-panel-title text-ink">Students don’t need to join</h2>
                    <p className="mt-1 ui-meta leading-[18px] text-muted">
                      Everyone enrolled receives the Class Memory after the lesson. Students can optionally follow the current material on their own device.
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
                <div className="border-b border-line pb-3">
                  <h2 className="ui-panel-title text-ink">Audio & video</h2>
                  <p className="mt-0.5 ui-meta text-muted">Microphone is required for remote students. Camera is optional.</p>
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

                <div className="divide-y divide-line">
                  <ToggleRow
                    icon={Mic}
                    title="Microphone"
                    detail={microphone ? 'Ready for remote students.' : 'Turn it on before starting.'}
                    enabled={microphone}
                    onToggle={() => setMicrophone((value) => !value)}
                  />
                  <ToggleRow
                    icon={Video}
                    title="Camera"
                    detail={camera ? 'Camera is on.' : 'You can teach without camera.'}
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
                  <h2 className="ui-panel-title text-ink">Teaching materials</h2>
                  <p className="mt-0.5 ui-meta text-muted">
                    Choose what should be ready on the teaching desk.
                  </p>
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
            phase={phase}
            onEnter={enterClass}
          />
        </div>
      </main>
    </WorkspaceShell>
  )
}

export default LivePreflightPage
