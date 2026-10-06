import { useMemo, useState } from 'react'
import {
  Check,
  FileText,
  Mic,
  TriangleAlert,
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
      className={
        'app-row-interactive focus-ring flex min-h-[68px] w-full items-center gap-3 border-b border-line px-1 py-3 text-left last:border-b-0 ' +
        (checked ? '' : 'opacity-55')
      }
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
          ? 'grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand text-white'
          : 'grid h-5 w-5 shrink-0 place-items-center rounded-full border border-line-strong text-transparent'
      }>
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
  phase,
  onEnter,
}) {
  const blockers = [
    !providerReady ? 'Connect the live classroom' : null,
    !microphone ? 'Turn on your microphone' : null,
  ].filter(Boolean)
  const canEnter = blockers.length === 0 && phase === 'preflight'

  return (
    <section className="app-panel-enter rounded-panel border border-line bg-surface p-5 shadow-panel xl:sticky xl:top-[84px]">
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
            {blockers.length ? blockers[0] : 'Everything required is ready.'}
          </p>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2">
        <div className="rounded-control bg-[#F8FAFD] px-2.5 py-2.5 text-center">
          <p className={'ui-label ' + (microphone ? 'text-success-strong' : 'text-attention-strong')}>
            {microphone ? 'On' : 'Off'}
          </p>
          <p className="mt-0.5 ui-meta text-muted">Mic</p>
        </div>
        <div className="rounded-control bg-[#F8FAFD] px-2.5 py-2.5 text-center">
          <p className="ui-label text-[#42516A]">{camera ? 'On' : 'Off'}</p>
          <p className="mt-0.5 ui-meta text-muted">Camera</p>
        </div>
        <div className="rounded-control bg-[#F8FAFD] px-2.5 py-2.5 text-center">
          <p className="ui-label text-brand">{selectedCount}</p>
          <p className="mt-0.5 ui-meta text-muted">Materials</p>
        </div>
      </div>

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
            ? 'border-success bg-success text-white shadow-start hover:-translate-y-0.5 hover:bg-success-strong'
            : phase === 'joining'
              ? 'cursor-wait border-success/50 bg-success/70 text-white'
              : 'cursor-not-allowed border-[#E4E7EC] bg-[#E4E7EC] text-muted')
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

  const [providerReady, setProviderReady] = useState(providerInitiallyReady)
  const [microphone, setMicrophone] = useState(liveDefaults.microphoneOn)
  const [camera, setCamera] = useState(liveDefaults.cameraOn)
  const [selectedResources, setSelectedResources] = useState(() => {
    const availableIds = new Set(resources.map((resource) => resource.id))
    const previous = (latestSession?.usedResourceIds || []).filter((resourceId) => availableIds.has(resourceId))
    return previous.length ? previous : resources.map((resource) => resource.id)
  })
  const [phase, setPhase] = useState('preflight')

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

  function toggleResource(resourceId) {
    setSelectedResources((current) =>
      current.includes(resourceId)
        ? current.filter((id) => id !== resourceId)
        : [...current, resourceId],
    )
  }

  function enterClass() {
    if (!providerReady || !microphone || phase !== 'preflight') return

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
          <p className="ui-label text-muted">Live class</p>
          <h1 className="mt-1 ui-page-title text-ink">Ready to teach?</h1>
          <p className="mt-1 ui-body text-muted">
            Check your microphone, camera, and teaching materials before entering {item.name}.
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
              <div className="border-b border-line pb-3">
                <h2 className="ui-panel-title text-ink">Audio & video</h2>
                <p className="mt-0.5 ui-meta text-muted">Microphone is required. Camera is optional.</p>
              </div>

              {!providerReady ? (
                <div className="mt-3 flex flex-col gap-3 rounded-row border border-attention/25 bg-attention-soft/45 p-3 sm:flex-row sm:items-center">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white text-attention">
                    <TriangleAlert size={17} strokeWidth={1.9} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="ui-label text-ink">Live classroom connection needed</p>
                    <p className="mt-0.5 ui-meta text-muted">Connect once before starting this class.</p>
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
                  <h2 className="ui-panel-title text-ink">Teaching materials</h2>
                  <p className="mt-0.5 ui-meta text-muted">
                    Choose what should be ready when the classroom opens.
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
                  <p className="mt-1 ui-meta text-muted">You can still teach without materials.</p>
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
