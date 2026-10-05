import { useMemo, useState } from 'react'
import {
  Check,
  Database,
  FileText,
  Mic,
  Plus,
  TriangleAlert,
  Video,
  Wifi,
} from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import { classOverviewData } from '../data/classOverview'
import { classesPage } from '../data/classesPage'
import { getLatestClassSession } from '../lib/localSessions'
import { getPreferences } from '../lib/localSettings'
import { getAuthSession } from '../lib/localAuth'
import { recordTeachingSessionStarted } from '../lib/localTeachingAccess'
import { resolveClassWorkspace } from '../lib/classWorkspace'

const fallbackResources = [
  { id: 'dbms-notes', name: 'DBMS Notes (Units 1–3).pdf', type: 'PDF', context: 'Resume at page 14' },
  { id: 'normalization-slides', name: 'Normalization Slides.pptx', type: 'Slides', context: 'Resume at slide 14' },
  { id: 'er-diagram', name: 'ER Diagram (Full).png', type: 'Image', context: 'Used in last class' },
]

function ToggleRow({ icon: Icon, title, detail, enabled, onToggle, optional = false }) {
  return (
    <div className="app-row-interactive flex min-h-[66px] items-center gap-3 border-b border-line py-3 last:border-b-0">
      <span className={enabled
        ? 'grid h-9 w-9 shrink-0 place-items-center rounded-control bg-success-soft text-success'
        : 'grid h-9 w-9 shrink-0 place-items-center rounded-control bg-[#F2F4F7] text-muted'}>
        <Icon size={17} strokeWidth={1.9} aria-hidden="true" />
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="text-[12px] font-semibold text-ink">{title}</p>
          {optional ? (
            <span className="rounded-full bg-[#F2F4F7] px-2 py-0.5 text-[10.5px] font-medium text-muted">Optional</span>
          ) : null}
        </div>
        <p className="mt-0.5 text-[11px] leading-[17px] text-muted">{detail}</p>
      </div>

      <button
        type="button"
        onClick={onToggle}
        aria-pressed={enabled}
        className={
          'focus-ring relative h-7 w-12 shrink-0 rounded-full transition-colors ' +
          (enabled ? 'bg-success' : 'bg-[#D0D5DD]')
        }
      >
        <span className={'absolute top-1 h-5 w-5 rounded-full bg-white shadow-sm transition-transform ' + (enabled ? 'left-6' : 'left-1')} />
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
      className={
        'app-row-interactive focus-ring flex min-h-[68px] w-full items-center gap-3 border-b border-line px-1 py-3 text-left last:border-b-0 ' +
        (checked ? '' : 'opacity-60')
      }
    >
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-control bg-brand-soft text-brand">
        <FileText size={17} strokeWidth={1.8} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[12px] font-semibold text-ink">{item.name}</span>
        <span className="mt-0.5 block text-[11px] text-muted">{item.type} · {item.context}</span>
      </span>
      <span className={checked
        ? 'grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand text-white'
        : 'grid h-5 w-5 shrink-0 place-items-center rounded-full border border-line-strong text-transparent'}>
        <Check size={12} strokeWidth={2.2} aria-hidden="true" />
      </span>
    </button>
  )
}

function StartSummary({
  providerReady,
  microphone,
  camera,
  selectedCount,
  resourcesReady,
  phase,
  onEnter,
}) {
  const blockers = [
    !providerReady ? 'Finish classroom setup' : null,
    !microphone ? 'Turn on your microphone' : null,
    !resourcesReady ? 'Select at least one material' : null,
  ].filter(Boolean)
  const canEnter = blockers.length === 0 && phase === 'preflight'

  return (
    <section className="app-panel-enter rounded-panel border border-line bg-surface p-5 shadow-panel xl:sticky xl:top-[84px]">
      <div className="flex items-start gap-3">
        <span className={blockers.length
          ? 'grid h-10 w-10 shrink-0 place-items-center rounded-full bg-attention-soft text-attention'
          : 'grid h-10 w-10 shrink-0 place-items-center rounded-full bg-success-soft text-success'}>
          {blockers.length
            ? <TriangleAlert size={18} strokeWidth={1.9} aria-hidden="true" />
            : <Check size={18} strokeWidth={2.1} aria-hidden="true" />}
        </span>
        <div>
          <h2 className="text-[16px] font-semibold text-ink">
            {blockers.length ? 'Almost ready' : 'Ready to go live'}
          </h2>
          <p className="mt-1 text-[11px] leading-[17px] text-muted">
            {blockers.length
              ? blockers[0]
              : 'Your audio and teaching materials are ready.'}
          </p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <span className={'rounded-full px-2.5 py-1 text-[10.5px] font-semibold ' + (microphone ? 'bg-success-soft text-success-strong' : 'bg-attention-soft text-attention-strong')}>
          Mic {microphone ? 'on' : 'off'}
        </span>
        <span className="rounded-full bg-[#F2F4F7] px-2.5 py-1 text-[10.5px] font-semibold text-[#42516A]">
          Camera {camera ? 'on' : 'off'}
        </span>
        <span className={'rounded-full px-2.5 py-1 text-[10.5px] font-semibold ' + (resourcesReady ? 'bg-brand-soft text-brand' : 'bg-attention-soft text-attention-strong')}>
          {selectedCount} {selectedCount === 1 ? 'material' : 'materials'}
        </span>
      </div>

      {blockers.length > 1 ? (
        <div className="mt-4 rounded-control bg-[#F8FAFD] px-3 py-3">
          {blockers.map((blocker) => (
            <p key={blocker} className="flex items-center gap-2 text-[11px] leading-5 text-[#42516A]">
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
          'focus-ring mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-control px-4 text-[12.5px] font-semibold transition-all ' +
          (canEnter
            ? 'bg-success text-white shadow-start hover:-translate-y-0.5 hover:bg-success-strong'
            : phase === 'joining'
              ? 'cursor-wait bg-success/70 text-white'
              : 'cursor-not-allowed bg-[#E4E7EC] text-muted')
        }
      >
        <Video size={17} strokeWidth={2} aria-hidden="true" />
        {phase === 'joining' ? 'Connecting…' : 'Start live class'}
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
  const detailed = classOverviewData[classId]

  const providerInitiallyReady = classSummary?.state !== 'setup'
  const resources = detailed?.resources?.length
    ? detailed.resources.map((resource, index) => {
        const savedPosition = latestSession?.resourcePositions?.[resource.id]
        const isLastResource = latestSession?.lastResourceId === resource.id
        const resourceType = resource.type === 'slides' ? 'Slides' : resource.type === 'image' ? 'Image' : 'PDF'

        return {
          id: resource.id,
          name: resource.name,
          type: resourceType,
          context:
            savedPosition && resource.type !== 'image'
              ? 'Resume at ' + (resource.type === 'slides' ? 'slide ' : 'page ') + savedPosition
              : isLastResource
                ? 'Used in your last class'
                : fallbackResources[index]?.context || 'Prepared for class',
        }
      })
    : fallbackResources

  const [providerReady, setProviderReady] = useState(providerInitiallyReady)
  const [microphone, setMicrophone] = useState(liveDefaults.microphoneOn)
  const [camera, setCamera] = useState(liveDefaults.cameraOn)
  const [selectedResources, setSelectedResources] = useState(() => {
    const availableIds = new Set(resources.map((resource) => resource.id))
    const previous = (latestSession?.usedResourceIds || []).filter((resourceId) => availableIds.has(resourceId))
    return previous.length ? previous : resources.map((resource) => resource.id)
  })
  const [phase, setPhase] = useState('preflight')

  const resourcesReady = selectedResources.length > 0
  const continueFrom = latestSession
    ? latestSession.lastResourceName +
      (latestSession.lastPosition
        ? ' · ' +
          (resources.find((resource) => resource.id === latestSession.lastResourceId)?.type === 'Slides'
            ? 'slide '
            : 'page ') +
          latestSession.lastPosition
        : '')
    : item.nextClass?.lastTaught || 'New session'

  function toggleResource(resourceId) {
    setSelectedResources((current) =>
      current.includes(resourceId)
        ? current.filter((id) => id !== resourceId)
        : [...current, resourceId],
    )
  }

  function enterClass() {
    if (!providerReady || !microphone || !resourcesReady || phase !== 'preflight') return

    const teachingSession = recordTeachingSessionStarted(session?.userId, item.id)
    if (!teachingSession.ok) {
      navigate('/teach', { replace: true })
      return
    }

    setPhase('joining')
    window.setTimeout(() => {
      navigate('/classes/' + item.id + '/live', {
        state: {
          microphone,
          camera,
          resources: selectedResources,
        },
      })
    }, 450)
  }

  return (
    <WorkspaceShell>
      <div className="app-page-enter mx-auto max-w-[1240px] px-4 pb-8 pt-5 sm:px-5 lg:px-6 xl:px-7">
        <Link
          to={'/classes/' + item.id}
          className="focus-ring inline-flex items-center gap-2 rounded-[7px] text-[11.5px] font-medium text-[#42516A] hover:text-brand"
        >
          <span aria-hidden="true">←</span>
          Back to {item.name}
        </Link>

        <div className="mt-3">
          <p className="text-[11.5px] font-medium text-muted">Before you go live</p>
          <h1 className="mt-0.5 text-[27px] font-semibold leading-[34px] tracking-[-0.035em] text-ink">
            Start {item.name}
          </h1>
          <p className="mt-1 text-[12px] leading-5 text-muted">
            Check your audio and choose the materials you want at hand.
          </p>
        </div>

        <div className="app-stagger mt-5 grid gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(320px,.6fr)] xl:items-start">
          <div className="space-y-4">
            <section className="app-panel-interactive rounded-panel border border-line bg-surface p-4 shadow-panel">
              <div className="flex items-center gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[11px] bg-brand-soft text-brand">
                  <Database size={20} strokeWidth={1.8} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-[15px] font-semibold text-ink">{item.name}</h2>
                  <p className="mt-0.5 text-[11px] text-muted">
                    {item.subject} · {item.students} students · {item.nextClass?.time || 'Start when ready'}
                  </p>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-3 text-[11px]">
                <span className="text-muted">
                  Continue from <strong className="font-semibold text-[#42516A]">{continueFrom}</strong>
                </span>
                <span className="text-muted">
                  <strong className="font-semibold text-[#42516A]">{selectedResources.length}</strong> materials selected
                </span>
              </div>
            </section>

            <section className="app-panel-interactive rounded-panel border border-line bg-surface p-4 shadow-panel">
              <div className="flex items-center justify-between gap-3 border-b border-line pb-3">
                <div>
                  <h2 className="text-[14.5px] font-semibold text-ink">Audio & video</h2>
                  <p className="mt-0.5 text-[11px] text-muted">Microphone is required. Camera is optional.</p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-2.5 py-1 text-[10.5px] font-semibold text-success-strong">
                  <Wifi size={13} strokeWidth={1.9} aria-hidden="true" />
                  Network good
                </span>
              </div>

              {!providerReady ? (
                <div className="mt-3 flex items-center gap-3 rounded-row border border-attention/25 bg-attention-soft/45 p-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white text-attention">
                    <TriangleAlert size={17} strokeWidth={1.9} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11.5px] font-semibold text-ink">Live classroom setup required</p>
                    <p className="mt-0.5 text-[11px] text-muted">Finish the classroom connection before starting.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setProviderReady(true)}
                    className="focus-ring h-8 rounded-control border border-brand/20 bg-white px-3 text-[10.5px] font-semibold text-brand hover:bg-brand-soft"
                  >
                    Configure
                  </button>
                </div>
              ) : null}

              <div className="divide-y divide-line">
                <ToggleRow
                  icon={Mic}
                  title="Microphone"
                  detail={microphone ? 'Ready for class.' : 'Turn it on before starting.'}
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

            <section className="app-panel-interactive rounded-panel border border-line bg-surface p-4 shadow-panel">
              <div className="flex items-center justify-between gap-3 border-b border-line pb-3">
                <div>
                  <h2 className="text-[14.5px] font-semibold text-ink">Materials</h2>
                  <p className="mt-0.5 text-[11px] text-muted">Choose what you want ready when class opens.</p>
                </div>
                <button
                  type="button"
                  className="focus-ring inline-flex h-8 items-center gap-1.5 rounded-control border border-line bg-white px-3 text-[10.5px] font-semibold text-brand hover:bg-subtle"
                >
                  <Plus size={14} strokeWidth={2} aria-hidden="true" />
                  Add from Library
                </button>
              </div>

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
            </section>
          </div>

          <StartSummary
            providerReady={providerReady}
            microphone={microphone}
            camera={camera}
            selectedCount={selectedResources.length}
            resourcesReady={resourcesReady}
            phase={phase}
            onEnter={enterClass}
          />
        </div>
      </div>
    </WorkspaceShell>
  )
}

export default LivePreflightPage
