import { BookOpen, ChevronRight, Clock3, FileText, Radio } from 'lucide-react'
import { Link } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import { ClassroomLoadNotice } from '../components/ClassroomLoadNotice'
import ClassRequestList from '../components/ClassRequestList'
import { useClassroomDirectory, retryClassroomDirectory } from '../lib/useClassroomDirectory'
import { getStudentClasses, getStudentVisibleResources } from '../data/studentExperience'
import { getTeachingClassIds } from '../lib/localMemberships'
import { getAuthSession } from '../lib/localAuth'
import { studentClassStatus } from '../lib/studentClassStatus'

function StudentClassesPage() {
  const directory = useClassroomDirectory()
  const session = getAuthSession()
  const isDjango = session?.authSource === 'django'
  const verified = !isDjango || directory.status === 'ready' && directory.userId === session?.userId
  const teachingCount = getTeachingClassIds(session?.userId).length
  const classes = [...getStudentClasses()].sort((a, b) => {
    const aState = studentClassStatus(a, verified ? 'ready' : directory.status)
    const bState = studentClassStatus(b, verified ? 'ready' : directory.status)
    return aState.order - bState.order
  })

  return (
    <WorkspaceShell>
      <div className="app-page-enter ui-container-standard ui-page">
        <ClassroomLoadNotice directory={directory} />
        <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="ui-meta font-medium text-muted">Learning</p>
            <h1 className="mt-0.5 text-[25px] font-semibold leading-[31px] tracking-[-0.035em] text-ink">Your classes</h1>
            <p className="mt-1 ui-body-sm text-muted">
              Open your joined classes to study saved lessons or check whether the teacher is live.
            </p>
            {teachingCount > 0 ? (
              <Link to="/classes?view=teaching"
                className="focus-ring mt-2 inline-flex items-center gap-1 text-[12px] font-semibold text-brand hover:underline">
                You also teach {teachingCount} {teachingCount === 1 ? 'class' : 'classes'} · View teaching classes
                <ChevronRight size={14} aria-hidden="true" />
              </Link>
            ) : null}
          </div>
          <Link to="/join"
            className="focus-ring inline-flex min-h-10 items-center justify-center gap-2 rounded-control bg-brand px-4 text-[12.5px] font-semibold text-white hover:bg-brand-strong">
            <BookOpen size={15} aria-hidden="true" /> Join another class
          </Link>
        </header>

        {isDjango && !verified && classes.length ? (
          <p role="status" className="mt-4 ui-body-sm text-muted">
            These are your previously loaded classes. Membership and live status have not been confirmed yet.
          </p>
        ) : null}

        {classes.length ? (
          <section aria-label="Joined learning classes" className="mt-5 overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
            <div className="divide-y divide-line">
              {classes.map((item) => {
                const status = studentClassStatus(item, verified ? 'ready' : directory.status)
                const demoLive = !item.serverBacked && item.state === 'live' &&
                  (!item.operationalStatus || item.operationalStatus === 'active')
                const paused = item.operationalStatus && item.operationalStatus !== 'active'
                const resources = item.serverBacked ? null : getStudentVisibleResources(item.id)
                return (
                  <div key={item.id} className="grid min-w-0 gap-3 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,210px)] sm:items-center">
                    <Link to={'/student/classes/' + item.id}
                      className="focus-ring group flex min-w-0 items-start gap-3 rounded-[8px]">
                      <span className={'grid h-11 w-11 shrink-0 place-items-center rounded-[10px] ' +
                        (demoLive ? 'bg-success-soft text-success' : 'bg-brand-soft text-brand')}>
                        {demoLive ? <Radio size={19} aria-hidden="true" /> : <BookOpen size={19} aria-hidden="true" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block break-words text-[14px] font-semibold text-ink group-hover:text-brand">{item.title}</span>
                        <span className="mt-0.5 block break-words text-[12px] text-muted">{item.subject}</span>
                        <span className={'mt-1 inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ' +
                          (status.tone === 'success' ? 'bg-success-soft text-success-strong' :
                            status.tone === 'muted' ? 'bg-subtle text-muted' : 'bg-brand-soft text-brand')}>
                          {status.label}
                        </span>
                      </span>
                    </Link>
                    <div className="ml-[56px] min-w-0 space-y-2 sm:ml-0">
                      <p className="flex items-start gap-1.5 text-[12px] text-muted">
                        <Clock3 size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
                        <span className="break-words">{paused ? 'Teaching is unavailable right now'
                          : demoLive ? (item.liveTopic || 'Teacher session in progress')
                            : item.nextLabel || 'No session scheduled'}</span>
                      </p>
                      <Link to={'/student/classes/' + item.id + '/resources'}
                        className="focus-ring inline-flex items-center gap-1.5 text-[12px] font-semibold text-brand hover:underline">
                        <FileText size={13} aria-hidden="true" />
                        {resources === null ? 'Check shared materials' :
                          resources.length + (resources.length === 1 ? ' shared material' : ' shared materials')}
                        <ChevronRight size={13} aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                )
              })}
            </div>
          </section>
        ) : isDjango && !verified ? (
          <section role={directory.status === 'error' ? 'alert' : 'status'}
            className="mt-5 rounded-panel border border-line bg-surface px-5 py-10 text-center ui-body-sm text-muted shadow-panel">
            {directory.status === 'error'
              ? 'Could not verify your joined classes. This is not proof that you have no classes.'
              : 'Fetching your joined classes…'}
            {directory.status === 'error' ? (
              <button type="button" onClick={() => { void retryClassroomDirectory() }}
                className="focus-ring mx-auto mt-3 block font-semibold text-brand underline">Retry class list</button>
            ) : null}
          </section>
        ) : (
          <section className="mt-5 rounded-panel border border-line bg-surface px-5 py-10 text-center shadow-panel">
            <BookOpen size={25} className="mx-auto text-muted" aria-hidden="true" />
            <p className="mt-2 ui-body-sm font-semibold text-ink">No joined classes yet</p>
            <p className="mx-auto mt-1 max-w-[380px] ui-body-sm text-muted">
              Join with a class code or invitation link. Your requests will appear separately below.
            </p>
            <Link to="/join" className="ui-control ui-control-md ui-button focus-ring mt-4 bg-brand text-white">
              Join a class
            </Link>
          </section>
        )}
        <ClassRequestList directory={directory} showEmpty />
      </div>
    </WorkspaceShell>
  )
}

export default StudentClassesPage
