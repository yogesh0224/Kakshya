import { useMemo, useState } from 'react'
import {
  Check,
  Clock3,
  Database,
  FileText,
  Mic,
  Plus,
  Presentation,
  TriangleAlert,
  UsersRound,
  Video,
  Wifi,
} from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import AppShell from '../components/AppShell'
import { classOverviewData } from '../data/classOverview'
import { classesPage } from '../data/classesPage'
import { teacherHome } from '../data/teacherHome'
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

function StatusIcon({ ready, warning = false }) {
  if (warning) {
    return (
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-attention-soft text-attention">
        <TriangleAlert size={17} strokeWidth={1.9} aria-hidden="true" />
      </span>
    )
  }

  return (
    <span className={ready ? 'grid h-9 w-9 shrink-0 place-items-center rounded-full bg-success-soft text-success' : 'grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#F2F4F7] text-muted'}>
      <Check size={17} strokeWidth={2.1} aria-hidden="true" />
    </span>
  )
}

function DeviceRow({ icon: Icon, title, detail, enabled, onToggle }) {
  return (
    <div className="flex min-h-[64px] items-center gap-3 border-b border-line py-2.5 last:border-b-0">
      <span className={enabled ? 'grid h-9 w-9 shrink-0 place-items-center rounded-control bg-success-soft text-success' : 'grid h-9 w-9 shrink-0 place-items-center rounded-control bg-[#F2F4F7] text-muted'}>
        <Icon size={17} strokeWidth={1.9} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[11.5px] font-semibold text-ink">{title}</p>
        <p className="mt-0.5 text-[9.8px] leading-4 text-muted">{detail}</p>
      </div>
      <button
        type="button"
        onClick={onToggle}
        aria-pressed={enabled}
        className={
          'focus-ring relative h-7 w-12 rounded-full transition-colors ' +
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
        'focus-ring flex min-h-[66px] w-full items-center gap-3 border-b border-line px-1 py-2 text-left last:border-b-0 ' +
        (checked ? '' : 'opacity-60')
      }
    >
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-control bg-brand-soft text-brand">
        <FileText size={17} strokeWidth={1.8} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[11.5px] font-semibold text-ink">{item.name}</span>
        <span className="mt-0.5 block text-[9.8px] text-muted">{item.type} · {item.context}</span>
      </span>
      <span className={checked ? 'grid h-5 w-5 place-items-center rounded-full bg-brand text-white' : 'grid h-5 w-5 place-items-center rounded-full border border-line-strong text-transparent'}>
        <Check size={12} strokeWidth={2.2} aria-hidden="true" />
      </span>
    </button>
  )
}

function ReadySummary({ providerReady, microphone, camera, resourcesReady, phase, onEnter }) {
  const readyCount = [providerReady, microphone, resourcesReady].filter(Boolean).length
  const blockers = providerReady && microphone && resourcesReady ? 0 : 3 - readyCount
  const canEnter = blockers === 0 && phase === 'preflight'

  return (
    <section className="rounded-panel border border-line bg-surface p-4 shadow-panel xl:sticky xl:top-[84px]">
      <div className="flex items-start gap-3">
        <StatusIcon ready={blockers === 0} warning={blockers > 0} />
        <div>
          <h2 className="text-[15px] font-semibold text-ink">
            {blockers === 0 ? 'Ready to teach' : 'Resolve before starting'}
          </h2>
          <p className="mt-0.5 text-[10px] leading-4 text-muted">
            {blockers === 0
              ? 'Kakshya has the essentials needed to enter the live classroom.'
              : blockers + ' readiness item' + (blockers === 1 ? '' : 's') + ' need attention.'}
          </p>
        </div>
      </div>

      <div className="mt-4 space-y-2">
        {[
          ['Live provider', providerReady, providerReady ? 'Connected' : 'Setup required'],
          ['Microphone', microphone, microphone ? 'Ready' : 'Turn on to teach'],
          ['Camera', camera, camera ? 'Ready' : 'Optional'],
          ['Teaching resources', resourcesReady, resourcesReady ? 'Prepared' : 'Select at least one'],
        ].map(([label, ready, detail]) => (
          <div key={label} className="flex items-center justify-between gap-3 rounded-control bg-[#F8FAFD] px-3 py-2.5">
            <span className="text-[10.5px] font-medium text-[#42516A]">{label}</span>
            <span className={'inline-flex items-center gap-1.5 text-[9.8px] font-semibold ' + (ready ? 'text-success-strong' : label === 'Camera' ? 'text-muted' : 'text-attention-strong')}>
              <span className={'h-1.5 w-1.5 rounded-full ' + (ready ? 'bg-success' : label === 'Camera' ? 'bg-muted' : 'bg-attention')} />
              {detail}
            </span>
          </div>
        ))}
      </div>

      <button
        type="button"
        disabled={!canEnter}
        onClick={onEnter}
        className={
          'focus-ring mt-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-control px-4 text-[12.5px] font-semibold ' +
          (canEnter
            ? 'bg-success text-white shadow-start hover:bg-success-strong'
            : phase === 'joining'
              ? 'cursor-wait bg-success/70 text-white'
              : phase === 'connected'
                ? 'bg-success-soft text-success-strong'
                : 'cursor-not-allowed bg-[#E4E7EC] text-muted')
        }
      >
        <Video size={17} strokeWidth={2} aria-hidden="true" />
        {phase === 'joining' ? 'Connecting…' : phase === 'connected' ? 'Connected to classroom' : 'Enter Live Class'}
      </button>

      <div className="mt-3 rounded-control border border-brand/20 bg-brand-soft/40 px-3 py-2.5">
        <p className="text-[9.8px] leading-[15px] text-[#42516A]">
          <span className="font-semibold text-brand">Low-bandwidth priority:</span> teaching material stays synchronized first; camera quality can reduce before the document stage is affected.
        </p>
      </div>
    </section>
  )
}

function LivePreflightPage() {
  const { classId } = useParams()
  const navigate = useNavigate()
  const session = getAuthSession()
  const item = resolveClassWorkspace(classId)
  const liveDefaults = useMemo(() => getPreferences('teacher').live, [])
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
    }, 650)
  }

  return (
    <AppShell teacher={teacherHome.teacher} dateLabel={teacherHome.topBarDate}>
      <div className="mx-auto max-w-[1380px] px-4 pb-8 pt-4 sm:px-5 lg:px-6 xl:px-7">
        <Link
          to={'/classes/' + item.id}
          className="focus-ring inline-flex items-center gap-2 rounded-[7px] text-[11.5px] font-medium text-[#42516A] hover:text-brand"
        >
          <span aria-hidden="true">←</span>
          Back to {item.name}
        </Link>

        <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[11px] font-medium text-muted">Live class preflight</p>
            <h1 className="mt-0.5 text-[28px] font-semibold leading-[35px] tracking-[-0.035em] text-ink">
              Ready to start {item.name}?
            </h1>
            <p className="mt-0.5 text-[11.5px] leading-5 text-muted">
              Check the essentials, keep your teaching material ready, then enter the classroom.
            </p>
          </div>

          <div className="flex items-center gap-2 rounded-full bg-success-soft px-3 py-1.5 text-[10px] font-semibold text-success-strong">
            <span className="h-2 w-2 rounded-full bg-success" />
            Session context loaded
          </div>
        </div>

        {phase === 'connected' ? (
          <div role="status" className="mt-4 flex items-center gap-3 rounded-row border border-success/25 bg-success-soft px-4 py-3">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-success text-white">
              <Check size={17} strokeWidth={2.1} aria-hidden="true" />
            </span>
            <div>
              <p className="text-[11.5px] font-semibold text-success-strong">Live classroom connection established</p>
              <p className="mt-0.5 text-[9.8px] text-[#426A55]">Your device and teaching context have been preserved for the live workspace.</p>
            </div>
          </div>
        ) : null}

        <div className="mt-4 grid gap-3.5 xl:grid-cols-[minmax(0,1.45fr)_minmax(330px,.65fr)] xl:items-start">
          <div className="space-y-3.5">
            <section className="rounded-panel border border-line bg-surface p-4 shadow-panel">
              <div className="flex items-center gap-3">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-[11px] bg-brand-soft text-brand">
                  <Database size={22} strokeWidth={1.75} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-[16px] font-semibold text-ink">{item.name}</h2>
                  <p className="mt-0.5 text-[10.5px] text-muted">{item.subject} · {item.students} students</p>
                </div>
                <div className="hidden text-right sm:block">
                  <p className="text-[10px] font-semibold text-ink">Today</p>
                  <p className="mt-0.5 text-[11px] font-medium text-[#42516A]">{item.nextClass?.time || 'Start when ready'}</p>
                </div>
              </div>

              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                <div className="rounded-control bg-[#F8FAFD] px-3 py-2.5">
                  <p className="text-[9px] uppercase tracking-[0.04em] text-muted">Continue from</p>
                  <p className="mt-1 text-[10.5px] font-semibold text-ink">{continueFrom}</p>
                </div>
                <div className="rounded-control bg-[#F8FAFD] px-3 py-2.5">
                  <p className="text-[9px] uppercase tracking-[0.04em] text-muted">Class code</p>
                  <p className="mt-1 text-[10.5px] font-semibold tracking-[0.05em] text-ink">{item.classCode}</p>
                </div>
                <div className="rounded-control bg-[#F8FAFD] px-3 py-2.5">
                  <p className="text-[9px] uppercase tracking-[0.04em] text-muted">Prepared material</p>
                  <p className="mt-1 text-[10.5px] font-semibold text-ink">{selectedResources.length} selected</p>
                </div>
              </div>
            </section>

            <section className="rounded-panel border border-line bg-surface p-4 shadow-panel">
              <div className="flex items-center justify-between gap-3 border-b border-line pb-3">
                <div>
                  <h2 className="text-[14px] font-semibold text-ink">Classroom readiness</h2>
                  <p className="mt-0.5 text-[10px] text-muted">Provider, microphone and camera checks stay separate from the teaching stage.</p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-2.5 py-1 text-[9.5px] font-semibold text-success-strong">
                  <Wifi size={12.5} strokeWidth={1.9} aria-hidden="true" />
                  Network good
                </span>
              </div>

              <div className="divide-y divide-line">
                <div className="flex min-h-[64px] items-center gap-3 py-2.5">
                  <StatusIcon ready={providerReady} warning={!providerReady} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[11.5px] font-semibold text-ink">Live classroom provider</p>
                    <p className="mt-0.5 text-[9.8px] leading-4 text-muted">
                      {providerReady
                        ? 'Provider connection is ready. Kakshya will start the session without asking for a meeting link.'
                        : 'Provider setup is incomplete for this class.'}
                    </p>
                  </div>
                  {!providerReady ? (
                    <button
                      type="button"
                      onClick={() => setProviderReady(true)}
                      className="focus-ring h-8 rounded-control border border-brand/20 bg-brand-soft px-3 text-[10px] font-semibold text-brand hover:bg-brand-soft"
                    >
                      Configure
                    </button>
                  ) : (
                    <span className="text-[9.5px] font-semibold text-success-strong">Ready</span>
                  )}
                </div>

                <DeviceRow
                  icon={Mic}
                  title="Microphone"
                  detail={microphone ? 'Microphone access is ready for teaching.' : 'Turn on microphone before entering the class.'}
                  enabled={microphone}
                  onToggle={() => setMicrophone((value) => !value)}
                />
                <DeviceRow
                  icon={Video}
                  title="Camera"
                  detail={camera ? 'Camera is ready. Video remains secondary to the teaching material.' : 'Camera is off. You can still teach with audio and material.'}
                  enabled={camera}
                  onToggle={() => setCamera((value) => !value)}
                />
              </div>
            </section>

            <section className="rounded-panel border border-line bg-surface p-4 shadow-panel">
              <div className="flex items-center justify-between gap-3 border-b border-line pb-3">
                <div>
                  <h2 className="text-[14px] font-semibold text-ink">Prepared teaching resources</h2>
                  <p className="mt-0.5 text-[10px] text-muted">These will be pinned to Today’s Desk when the live class opens.</p>
                </div>
                <button
                  type="button"
                  className="focus-ring inline-flex h-8 items-center gap-1.5 rounded-control border border-line px-3 text-[10px] font-semibold text-brand hover:bg-subtle"
                >
                  <Plus size={13.5} strokeWidth={2} aria-hidden="true" />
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

          <ReadySummary
            providerReady={providerReady}
            microphone={microphone}
            camera={camera}
            resourcesReady={resourcesReady}
            phase={phase}
            onEnter={enterClass}
          />
        </div>
      </div>
    </AppShell>
  )
}

export default LivePreflightPage
