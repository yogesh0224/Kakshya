import { useEffect, useState } from 'react'
import { AlertCircle, ArrowRight, CheckCircle2, Clock3, FileText, Monitor, NotebookTabs } from 'lucide-react'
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

function readableMaterialName(value) {
  const raw = String(value || '').trim()
  if (!raw) return 'Your class materials'
  const friendly = raw
    .replace(/\.(pptx?|pdf|docx?|xlsx?|png|jpe?g)$/i, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
  return friendly || raw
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

  const artifactCount = saved ? getMemoryArtifactCount(source) : 0

  return (
    <WorkspaceShell>
      <main className="app-page-enter ui-container-standard ui-page">
        <section aria-labelledby="session-summary-title"
          className="mx-auto max-w-[1030px] overflow-hidden rounded-[18px] border border-line bg-white shadow-[0_14px_42px_rgba(16,24,40,0.06)]">
          <div className="px-5 pb-7 pt-6 sm:px-9 sm:pb-8 sm:pt-8">
            <div className="flex items-start gap-4 sm:gap-5">
              <span className={'mt-0.5 grid h-12 w-12 shrink-0 place-items-center rounded-[14px] ' +
                (saved ? 'bg-success-soft text-success' : 'bg-attention-soft text-attention')}>
                {saved
                  ? <CheckCircle2 size={26} strokeWidth={1.8} aria-hidden="true" />
                  : <AlertCircle size={26} strokeWidth={1.8} aria-hidden="true" />}
              </span>
              <div className="min-w-0 flex-1">
                <p role="status" className={'text-[12px] font-semibold tracking-[0.01em] ' +
                  (saved ? 'text-success-strong' : 'text-attention-strong')}>
                  {saved
                    ? item.serverBacked ? 'Saved to Class Memory' : 'Demo lesson saved locally'
                    : item.serverBacked && verification.status === 'loading'
                      ? 'Checking lesson save…' : 'Lesson save not confirmed'}
                </p>
                <h1 id="session-summary-title" className="mt-1.5 text-[29px] font-bold leading-tight tracking-[-0.04em] text-ink sm:text-[34px]">
                  {saved ? 'Lesson saved' : 'Save not confirmed'}
                </h1>
                <p className="mt-1.5 break-words text-[15px] font-semibold text-[#344054]">
                  {item.name}
                </p>
                <p className="mt-3 max-w-[610px] text-[13px] leading-6 text-muted sm:text-[14px]">
                  {saved
                    ? item.serverBacked
                      ? 'Your class has ended. The saved lesson is ready for you to review; students can see only the content they are permitted to access.'
                      : 'This local demonstration is not a server-confirmed lesson for other accounts.'
                    : 'Do not assume this lesson was saved. Check the result below before leaving this page.'}
                </p>

                <div aria-label="Next steps" className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
                  {saved && source.id ? (
                    <button type="button" onClick={() => navigate('/classes/' + item.id + '/memory/' + source.id)}
                      className="focus-ring inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-[9px] border border-[#155EEF] bg-[#155EEF] px-5 py-2.5 text-[13px] font-bold text-white shadow-[0_5px_12px_rgba(21,94,239,0.18)] transition-colors hover:border-[#0F4DD1] hover:bg-[#0F4DD1] sm:w-auto">
                      <NotebookTabs size={16} strokeWidth={1.8} aria-hidden="true" />
                      Review Class Memory
                      <ArrowRight size={15} strokeWidth={2} aria-hidden="true" />
                    </button>
                  ) : null}
                  <button type="button" onClick={() => navigate('/classes/' + item.id)}
                    className="focus-ring inline-flex min-h-11 w-full items-center justify-center rounded-[9px] border border-line bg-white px-5 py-2.5 text-[13px] font-semibold text-[#344054] transition-colors hover:border-[#C5CFDE] hover:bg-[#F8FAFC] sm:w-auto">
                    Go to class
                  </button>
                </div>
              </div>
            </div>

            {item.serverBacked && !saved ? (
              <div role={verification.status === 'loading' ? 'status' : 'alert'}
                className="mt-6 rounded-row border border-attention/25 bg-attention-soft px-4 py-3 text-[13px] leading-5 text-attention-strong">
                {verification.status === 'loading'
                  ? 'Checking the saved lesson against your class history…'
                  : verification.error || 'Unable to verify the saved Class Memory.'}
                {verification.status !== 'loading' ? (
                  <button type="button" onClick={() => setRetryCount((count) => count + 1)}
                    className="focus-ring ml-3 font-semibold underline">Retry checking the save</button>
                ) : null}
              </div>
            ) : null}
          </div>

          {saved ? (
            <div className="border-t border-line bg-[#FCFDFE] px-5 pb-5 pt-5 sm:px-9 sm:pb-6">
              <div className="grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-8">
                <section aria-labelledby="lesson-recap-title" className="min-w-0">
                  <h2 id="lesson-recap-title" className="text-[13px] font-bold text-ink">Saved lesson at a glance</h2>
                  <p className="mt-1 text-[12px] leading-5 text-muted">
                    {artifactCount} {artifactCount === 1 ? 'teaching item' : 'teaching items'} preserved, including any captured writing or whiteboards.
                  </p>
                  <dl className="mt-4 grid grid-cols-3 gap-3">
                    {metrics.map(({ label, value, icon: Icon }) => (
                      <div key={label} className="min-w-0">
                        <dt className="flex items-center gap-1.5 text-[11px] font-semibold text-muted sm:text-[12px]">
                          <Icon size={14} strokeWidth={1.8} className="shrink-0 text-brand" aria-hidden="true" />
                          {label}
                        </dt>
                        <dd className="mt-1 break-words text-[15px] font-bold tabular-nums text-ink sm:text-[17px]">{value}</dd>
                      </div>
                    ))}
                  </dl>
                  {Number(source.liveFollowerCount || 0) > 0 ? (
                    <p className="mt-3 text-[11px] leading-4 text-muted">
                      {source.liveFollowerCount} students followed online. This does not represent physical attendance.
                    </p>
                  ) : null}
                </section>

                <section aria-labelledby="next-lesson-title" className="min-w-0 border-t border-line pt-5 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
                  <h2 id="next-lesson-title" className="text-[13px] font-bold text-ink">Pick up next time</h2>
                  <p title={source.lastResourceName || 'Class lesson'}
                    className="mt-2 line-clamp-2 break-words text-[15px] font-semibold leading-6 text-[#344054]">
                    {readableMaterialName(source.lastResourceName)}
                  </p>
                  <p className="mt-1 text-[12px] leading-5 text-muted">
                    {source.lastPosition
                      ? 'Last visited page or slide: ' + source.lastPosition
                      : 'Open the class when you are ready to prepare your next lesson.'}
                  </p>
                </section>
              </div>

              <div className="mt-6 flex flex-wrap items-start justify-between gap-3 border-t border-line pt-4">
                <p className="text-[11px] leading-5 text-muted">{savedDate ? 'Saved ' + savedDate : 'Lesson saved'}</p>
                <details className="min-w-0 max-w-full text-right">
                  <summary className="focus-ring cursor-pointer text-[11px] font-semibold text-[#475467] hover:text-brand">
                    Lesson details
                  </summary>
                  <p className="mt-2 max-w-[min(100%,480px)] break-all text-left text-[11px] leading-5 text-muted">
                    Lesson ID: {source.id}
                  </p>
                </details>
              </div>
            </div>
          ) : null}
        </section>
      </main>
    </WorkspaceShell>
  )
}
