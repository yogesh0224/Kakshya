import {
  Check,
  Clock3,
  FileText,
  Monitor,
  NotebookTabs,
} from 'lucide-react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import { getLatestClassMemory, getLatestClassSession, getMemoryArtifactCount } from '../lib/localSessions'
import { resolveClassWorkspace } from '../lib/classWorkspace'
import { getTeachingMode } from '../lib/teachingSessionMode'

function formatDuration(seconds) {
  const total = Number(seconds || 0)
  const minutes = Math.floor(total / 60)
  const remaining = total % 60
  return String(minutes).padStart(2, '0') + ':' + String(remaining).padStart(2, '0')
}

function SessionSummaryPage() {
  const { classId } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const item = resolveClassWorkspace(classId)
  const latestSession = getLatestClassSession(classId)
  const latestMemory = getLatestClassMemory(classId)
  const source = location.state?.classId ? location.state : latestMemory || latestSession || {}
  const teachingMode = getTeachingMode(source.teachingMode || 'online')
  const memoryId = source.memoryVersion ? source.id : latestSession?.memoryVersion ? latestSession.id : null

  const summary = {
    elapsed: source.durationSeconds || source.elapsed || 0,
    resourcesUsed: source.resourcesUsed || 0,
    liveFollowerCount: Number(source.liveFollowerCount ?? source.participantCount ?? 0),
    lastResource: source.lastResourceName || source.lastResource || 'Class resource',
    lastPosition: source.lastPosition || null,
    memoryArtifactCount: getMemoryArtifactCount(source),
  }

  const metrics = [
    { label: 'Duration', value: formatDuration(summary.elapsed), icon: Clock3 },
    { label: 'Mode', value: teachingMode.shortLabel, icon: Monitor },
    { label: 'Resources', value: summary.resourcesUsed, icon: FileText },
  ]

  return (
    <WorkspaceShell>
      <main className="app-page-enter ui-container-reading ui-page">
        <section className="app-panel-interactive rounded-panel border border-line bg-surface p-5 shadow-panel sm:p-6">
          <div className="flex items-start gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-success-soft text-success">
              <Check size={21} strokeWidth={2.1} aria-hidden="true" />
            </span>
            <div>
              <p className="ui-label text-success-strong">Teaching session finished</p>
              <h1 className="mt-1 ui-page-title text-ink">{item.name}</h1>
              <p className="mt-1 ui-body text-muted">
                The class memory is preserved for enrolled students, and your teaching position is ready for next time.
              </p>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-3 divide-x divide-line rounded-row border border-line bg-[#FBFCFE]">
            {metrics.map(({ label, value, icon: Icon }) => (
              <div key={label} className="px-3 py-4 text-center sm:px-4">
                <Icon size={16} strokeWidth={1.8} className="mx-auto text-brand" aria-hidden="true" />
                <p className="mt-2 text-[17px] font-semibold tracking-[-0.02em] text-ink tabular-nums sm:text-[19px]">{value}</p>
                <p className="mt-0.5 ui-meta text-muted">{label}</p>
              </div>
            ))}
          </div>

          {summary.liveFollowerCount ? (
            <p className="mt-3 ui-meta text-muted">
              {summary.liveFollowerCount} student{summary.liveFollowerCount === 1 ? '' : 's'} followed this session live in Kakshya. This is not used as physical attendance.
            </p>
          ) : null}

          {source.memoryVersion ? (
            <div className="mt-4 rounded-row border border-success/20 bg-success-soft/45 p-4">
              <p className="ui-label text-success-strong">Added to the class notebook</p>
              <p className="mt-1 ui-body-sm text-[#426A55]">
                {summary.memoryArtifactCount} teaching artifact{summary.memoryArtifactCount === 1 ? '' : 's'} saved as today’s classroom copy, keeping the material context, teacher writing, and whiteboards together.
              </p>
            </div>
          ) : null}

          <div className="mt-4 rounded-row border border-brand/20 bg-brand-soft/40 p-4">
            <p className="ui-label text-brand">Continue next time</p>
            <p className="mt-1.5 text-[16px] font-semibold tracking-[-0.015em] text-ink">{summary.lastResource}</p>
            <p className="mt-1 ui-body-sm text-[#42516A]">
              {summary.lastPosition
                ? 'Resume from page / slide ' + summary.lastPosition + '.'
                : 'Resume from the last teaching stage.'}
            </p>
          </div>

          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => navigate('/classes/' + item.id)}
              className="ui-control ui-control-md ui-button focus-ring bg-white text-[#42516A] hover:bg-subtle"
            >
              Return to class
            </button>
            {memoryId ? (
              <button
                type="button"
                onClick={() => navigate('/classes/' + item.id + '/memory/' + memoryId)}
                className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong"
              >
                <NotebookTabs size={15} strokeWidth={1.8} />
                View Class Memory
              </button>
            ) : null}
          </div>
        </section>
      </main>
    </WorkspaceShell>
  )
}

export default SessionSummaryPage
