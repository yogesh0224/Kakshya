import { useEffect, useState } from 'react'
import { AlertCircle, CheckCircle2, Clock3, FileText, Monitor, NotebookTabs } from 'lucide-react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import { getLatestClassMemory, getLatestClassSession, getMemoryArtifactCount } from '../lib/localSessions'
import { resolveClassWorkspace } from '../lib/classWorkspace'
import { getTeachingMode } from '../lib/teachingSessionMode'
import { hydrateClassMemories } from '../lib/teachingApi'

function formatDuration(seconds) {
  const total = Math.max(0, Number(seconds || 0))
  const minutes = Math.floor(total / 60)
  const remaining = Math.floor(total % 60)
  return String(minutes).padStart(2, '0') + ':' + String(remaining).padStart(2, '0')
}

export default function SessionSummaryPage() {
  const { classId } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const item = resolveClassWorkspace(classId)

  // A cached session is not confirmation that Django saved this lesson.
  // Revalidate the exact memory ID from a successful end-session response.
  const routeMemory = location.state?.classId === classId &&
    location.state?.memoryVersion && location.state?.id ? location.state : null
  const [verification, setVerification] = useState({
    classId: '', status: item.serverBacked ? 'loading' : 'ready', memory: null, error: '',
  })
  const [retryCount, setRetryCount] = useState(0)

  useEffect(() => {
    if (!item.serverBacked) return undefined
    let active = true
    setVerification({ classId, status: 'loading', memory: null, error: '' })
    hydrateClassMemories(classId).then((result) => {
      if (!active) return
      if (!result.ok) {
        setVerification({
          classId, status: 'error', memory: null,
          error: result.error || 'Could not verify this lesson with Django.',
        })
        return
      }
      const candidate = routeMemory
        ? result.memories.find((memory) => memory.id === routeMemory.id)
        : result.memories[0]
      setVerification({
        classId, status: candidate ? 'ready' : 'missing', memory: candidate || null,
        error: candidate ? '' : routeMemory
          ? 'This lesson was not found in the class history. Retry or return to class.'
          : 'There is no server-confirmed saved lesson for this class yet.',
      })
    })
    return () => { active = false }
  }, [classId, item.serverBacked, routeMemory?.id, retryCount])

  const verifiedServer = verification.classId === classId && verification.status === 'ready'
  const source = item.serverBacked
    ? verifiedServer ? verification.memory : null
    : routeMemory || getLatestClassMemory(classId) || getLatestClassSession(classId)
  const saved = Boolean(source?.memoryVersion && (!item.serverBacked || verifiedServer))
  const teachingMode = getTeachingMode(source?.teachingMode || 'classroom')
  const elapsed = source?.durationSeconds || source?.elapsed || 0
  const metrics = [
    { label: 'Duration', value: formatDuration(elapsed), icon: Clock3 },
    { label: 'Mode', value: teachingMode.shortLabel, icon: Monitor },
    { label: 'Resources', value: Number(source?.resourcesUsed || 0), icon: FileText },
  ]
  const savedAt = source?.endedAt || source?.createdAt || ''
  const savedDate = savedAt && Number.isFinite(new Date(savedAt).getTime())
    ? new Date(savedAt).toLocaleString() : ''

  return (
    <WorkspaceShell>
      <main className="app-page-enter ui-container-wide ui-page">
        <section aria-labelledby="session-summary-title" className="rounded-panel border border-line bg-surface p-4 shadow-panel sm:p-6">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
            <div className="flex min-w-0 items-start gap-3.5">
              <span className={'grid h-11 w-11 shrink-0 place-items-center rounded-full ' +
                (saved ? 'bg-success-soft text-success' : 'bg-attention-soft text-attention')}>
                {saved ? <CheckCircle2 size={22} aria-hidden="true" /> : <AlertCircle size={22} aria-hidden="true" />}
              </span>
              <div className="min-w-0">
                <p role="status" className={'ui-label ' + (saved ? 'text-success-strong' : 'text-attention-strong')}>
                  {saved
                    ? item.serverBacked ? 'Class Memory confirmed in Django' : 'Demo lesson saved locally'
                    : item.serverBacked && verification.status === 'loading'
                      ? 'Checking lesson save…' : 'Lesson save not confirmed'}
                </p>
                <h1 id="session-summary-title" className="mt-1 break-words ui-page-title text-ink">{item.name}</h1>
                <p className="mt-1 max-w-[660px] ui-body text-muted">
                  {saved
                    ? item.serverBacked
                      ? 'Your lesson is saved. Review the Class Memory students are permitted to access, or return to your class.'
                      : 'This local demonstration is not a server-confirmed lesson for other accounts.'
                    : 'Do not assume this lesson was saved. Check the result below before leaving this page.'}
                </p>
              </div>
            </div>

            <div aria-label="Next steps" className="flex w-full shrink-0 flex-col gap-2 sm:w-auto sm:flex-row lg:pt-1">
              {saved && source.id ? (
                <button type="button" onClick={() => navigate('/classes/' + item.id + '/memory/' + source.id)}
                  className="ui-control ui-control-md ui-button focus-ring w-full justify-center border-brand bg-brand text-white hover:bg-brand-strong sm:w-auto">
                  <NotebookTabs size={16} strokeWidth={1.8} aria-hidden="true" />
                  Review Class Memory
                </button>
              ) : null}
              <button type="button" onClick={() => navigate('/classes/' + item.id)}
                className="ui-control ui-control-md ui-button focus-ring w-full justify-center border-line bg-white text-brand sm:w-auto">
                Go to class
              </button>
            </div>
          </div>

          {item.serverBacked && !saved ? (
            <div role={verification.status === 'loading' ? 'status' : 'alert'}
              className="mt-5 rounded-row border border-attention/25 bg-attention-soft px-4 py-3 ui-body-sm text-attention-strong">
              {verification.status === 'loading'
                ? 'Checking the saved lesson against your class history…'
                : verification.error || 'Unable to verify the saved Class Memory.'}
              {verification.status !== 'loading' ? (
                <button type="button" onClick={() => setRetryCount((count) => count + 1)}
                  className="focus-ring ml-3 font-semibold underline">Retry checking the save</button>
              ) : null}
            </div>
          ) : null}

          {saved ? (
            <>
              <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(260px,1fr)]">
                <section aria-labelledby="lesson-recap-title" className="min-w-0 rounded-row border border-line p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 id="lesson-recap-title" className="ui-label font-semibold text-ink">Lesson recap</h2>
                    <span className="rounded-full bg-success-soft px-2.5 py-1 text-[11px] font-semibold text-success-strong">
                      Added to the class notebook
                    </span>
                  </div>
                  <p className="mt-1.5 ui-body-sm text-muted">
                    {getMemoryArtifactCount(source)} teaching artifacts preserved with material context, writing and whiteboards.
                  </p>
                  <dl className="mt-4 grid grid-cols-3 gap-2 rounded-row bg-[#F8FAFD] p-3">
                    {metrics.map(({ label, value, icon: Icon }) => (
                      <div key={label} className="min-w-0 px-1 text-center">
                        <dt className="flex items-center justify-center gap-1 text-[11px] font-medium text-muted sm:text-[12px]">
                          <Icon size={14} strokeWidth={1.8} className="shrink-0 text-brand" aria-hidden="true" />
                          {label}
                        </dt>
                        <dd className="mt-1.5 break-words text-[15px] font-semibold tabular-nums text-ink sm:text-[18px]">{value}</dd>
                      </div>
                    ))}
                  </dl>
                  {Number(source.liveFollowerCount || 0) > 0 ? (
                    <p className="mt-3 ui-meta text-muted">
                      {source.liveFollowerCount} students followed this session in Kakshya. This is not physical attendance.
                    </p>
                  ) : null}
                </section>

                <section aria-labelledby="next-lesson-title" className="min-w-0 rounded-row border border-brand/20 bg-brand-soft/40 p-4">
                  <h2 id="next-lesson-title" className="ui-label text-brand">Continue next time</h2>
                  <p className="mt-2 break-words ui-section-title text-ink">{source.lastResourceName || 'Class lesson'}</p>
                  <p className="mt-1 ui-body-sm text-[#42516A]">
                    {source.lastPosition
                      ? 'Last position: page or slide ' + source.lastPosition + '.'
                      : 'Return to your class to prepare the next lesson.'}
                  </p>
                </section>
              </div>

              <div className="mt-5 flex flex-wrap items-start justify-between gap-3 border-t border-line pt-4">
                {savedDate ? <p className="ui-meta text-muted">Saved {savedDate}</p> : <span />}
                <details className="max-w-full text-right">
                  <summary className="focus-ring cursor-pointer text-[12px] font-semibold text-[#42516A] hover:text-brand">
                    Lesson details
                  </summary>
                  <p className="mt-2 max-w-[min(100%,480px)] break-all text-left ui-meta text-muted">
                    Lesson ID: {source.id}
                  </p>
                </details>
              </div>
            </>
          ) : null}
        </section>
      </main>
    </WorkspaceShell>
  )
}
