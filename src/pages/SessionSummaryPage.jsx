import {
  Check,
  Clock3,
  FileText,
  UsersRound,
} from 'lucide-react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import AppShell from '../components/AppShell'
import { teacherHome } from '../data/teacherHome'
import { getLatestClassSession } from '../lib/localSessions'
import { resolveClassWorkspace } from '../lib/classWorkspace'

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
  const source = location.state?.classId ? location.state : latestSession || {}

  const summary = {
    elapsed: source.durationSeconds || source.elapsed || 0,
    participantCount: source.participantCount || item.students || 0,
    resourcesUsed: source.resourcesUsed || 1,
    lastResource: source.lastResourceName || source.lastResource || 'Class resource',
    lastPosition: source.lastPosition || null,
    annotationCount: source.annotationCount || 0,
  }

  return (
    <AppShell teacher={teacherHome.teacher} dateLabel={teacherHome.topBarDate}>
      <div className="mx-auto max-w-[1040px] px-4 pb-8 pt-6 sm:px-5 lg:px-6">
        <section className="rounded-panel border border-line bg-surface p-5 shadow-panel">
          <div className="flex items-start gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-success-soft text-success">
              <Check size={21} strokeWidth={2.1} aria-hidden="true" />
            </span>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.05em] text-success-strong">Session ended</p>
              <h1 className="mt-1 text-[25px] font-semibold tracking-[-0.03em] text-ink">{item.name} class summary</h1>
              <p className="mt-1 text-[11px] text-muted">Review what happened before returning to the class workspace.</p>
            </div>
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <div className="rounded-row border border-line bg-[#FCFDFE] p-4">
              <Clock3 size={17} strokeWidth={1.8} className="text-brand" aria-hidden="true" />
              <p className="mt-3 text-[20px] font-semibold text-ink tabular-nums">{formatDuration(summary.elapsed)}</p>
              <p className="mt-0.5 text-[9.5px] text-muted">Live duration</p>
            </div>
            <div className="rounded-row border border-line bg-[#FCFDFE] p-4">
              <UsersRound size={17} strokeWidth={1.8} className="text-brand" aria-hidden="true" />
              <p className="mt-3 text-[20px] font-semibold text-ink">{summary.participantCount}</p>
              <p className="mt-0.5 text-[9.5px] text-muted">Students present</p>
            </div>
            <div className="rounded-row border border-line bg-[#FCFDFE] p-4">
              <FileText size={17} strokeWidth={1.8} className="text-brand" aria-hidden="true" />
              <p className="mt-3 text-[20px] font-semibold text-ink">{summary.resourcesUsed}</p>
              <p className="mt-0.5 text-[9.5px] text-muted">Resources used</p>
            </div>
          </div>

          <div className="mt-4 rounded-row border border-line bg-[#F8FAFD] p-4">
            <p className="text-[9.5px] font-semibold uppercase tracking-[0.05em] text-muted">Teaching continuation point</p>
            <p className="mt-2 text-[12px] font-semibold text-ink">{summary.lastResource}</p>
            <p className="mt-1 text-[10px] text-muted">
              {summary.lastPosition
                ? 'Stopped at page / slide ' + summary.lastPosition + '.'
                : 'The last teaching stage has been saved.'}
              {summary.annotationCount ? ' ' + summary.annotationCount + ' annotation' + (summary.annotationCount === 1 ? '' : 's') + ' were used during the session.' : ''}
            </p>
          </div>

          <div className="mt-4 rounded-row border border-brand/20 bg-brand-soft/40 p-4">
            <p className="text-[11px] font-semibold text-brand">Session context saved</p>
            <p className="mt-1 text-[9.8px] leading-[15px] text-[#42516A]">
              Kakshya can use this resource position, attendance context and resource history to prepare the next class.
            </p>
          </div>

          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => navigate('/classes/' + item.id + '/resources')}
              className="focus-ring h-10 rounded-control border border-line bg-surface px-4 text-[11px] font-semibold text-brand hover:bg-subtle"
            >
              Review resources
            </button>
            <button
              type="button"
              onClick={() => navigate('/classes/' + item.id)}
              className="focus-ring h-10 rounded-control bg-brand px-5 text-[11px] font-semibold text-white hover:bg-brand-strong"
            >
              Finish & return to class
            </button>
          </div>
        </section>
      </div>
    </AppShell>
  )
}

export default SessionSummaryPage
