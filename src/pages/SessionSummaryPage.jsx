import { useEffect, useState } from 'react'
import { AlertCircle, ArrowRight, CheckCircle2, Clock3, FileText, NotebookTabs } from 'lucide-react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import { getLatestClassMemory, getLatestClassSession, getMemoryArtifactCount } from '../lib/localSessions'
import { resolveClassWorkspace } from '../lib/classWorkspace'
import { fetchClassMemorySummaryPage, fetchServerMemory } from '../lib/teachingApi'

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
    async function verifyCommittedLesson() {
      // The current end-session route already has an exact memory ID.
      // Verify that ID directly rather than downloading the whole history.
      let memoryId = routeMemory?.id || ''
      if (!memoryId) {
        const latest = await fetchClassMemorySummaryPage(classId)
        if (!active) return
        if (!latest.ok) {
          setVerification({ classId, status: 'error', memory: null,
            error: latest.error || 'Could not verify this lesson with Django.' })
          return
        }
        memoryId = latest.memories[0]?.id || ''
      }
      if (!memoryId) {
        setVerification({ classId, status: 'missing', memory: null,
          error: 'There is no server-confirmed saved lesson for this class yet.' })
        return
      }
      const detail = await fetchServerMemory(memoryId)
      if (!active) return
      const candidate = detail.ok && detail.memory?.id === memoryId &&
        detail.memory?.classId === classId ? detail.memory : null
      setVerification({
        classId,
        status: candidate ? 'ready' : detail.ok ? 'missing' : 'error',
        memory: candidate,
        error: candidate ? '' : detail.error || 'This saved lesson was not found in the class history.',
      })
    }
    void verifyCommittedLesson()
    return () => { active = false }
  }, [classId, item.serverBacked, routeMemory?.id, retryCount])

  const verifiedServer = verification.classId === classId && verification.status === 'ready'
  const source = item.serverBacked
    ? verifiedServer ? verification.memory : null
    : routeMemory || getLatestClassMemory(classId) || getLatestClassSession(classId)
  const saved = Boolean(source?.memoryVersion && (!item.serverBacked || verifiedServer))
  const pending = item.serverBacked && !saved && (verification.status === 'loading' || verification.classId !== classId)
  const artifactCount = saved ? getMemoryArtifactCount(source) : 0
  const resourceCount = Number(source?.resourcesUsed || 0)
  const savedAt = source?.endedAt || source?.createdAt || ''
  const savedDate = savedAt && Number.isFinite(new Date(savedAt).getTime())
    ? new Date(savedAt).toLocaleString() : ''

  return (
    <WorkspaceShell>
      <main className="app-page-enter ui-container-reading ui-page">
        <section aria-label="Lesson summary" className="mx-auto w-full max-w-[820px] rounded-panel border border-line bg-surface p-5 shadow-panel sm:p-7">
          <div className="flex items-start gap-3.5">
            <span className={'grid h-11 w-11 shrink-0 place-items-center rounded-full ' +
              (saved ? 'bg-success-soft text-success' : 'bg-attention-soft text-attention')}>
              {saved ? <CheckCircle2 size={24} aria-hidden="true" /> : <AlertCircle size={24} aria-hidden="true" />}
            </span>
            <div className="min-w-0 flex-1">
              <p role="status" className={'text-[14px] font-semibold ' + (saved ? 'text-success-strong' : 'text-attention-strong')}>
                {saved
                  ? item.serverBacked ? 'Lesson saved' : 'Demo saved on this device'
                  : pending ? 'Checking lesson save…' : 'Save not verified'}
              </p>
              <h1 className="mt-1 break-words text-[25px] font-semibold leading-tight text-ink sm:text-[30px]">
                {item.name}
              </h1>
              {saved ? (
                <p className="mt-1 text-[12px] text-muted">
                  {item.serverBacked ? 'Saved to Class Memory' : 'Local demo only'}
                  {savedDate ? ' · ' + savedDate : ''}
                </p>
              ) : null}
            </div>
          </div>

          {!saved && item.serverBacked ? (
            <div role={pending ? 'status' : 'alert'}
              className="mt-5 rounded-row border border-attention/25 bg-attention-soft px-4 py-3 text-[13px] text-attention-strong">
              <span>{pending ? 'Checking your class history…' :
                verification.error || 'Unable to verify the saved Class Memory.'}</span>
              {!pending ? (
                <button type="button" onClick={() => setRetryCount((count) => count + 1)}
                  className="focus-ring ml-3 font-semibold underline">Retry checking the save</button>
              ) : null}
            </div>
          ) : null}

          {saved ? (
            <>
              <div aria-label="Lesson facts"
                className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 border-y border-line py-4 text-[13px] text-[#42516A]">
                <span className="inline-flex items-center gap-1.5">
                  <Clock3 size={16} className="text-brand" aria-hidden="true" />
                  <strong className="font-semibold text-ink">{formatDuration(source?.durationSeconds || source?.elapsed || 0)}</strong> duration
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <FileText size={16} className="text-brand" aria-hidden="true" />
                  <strong className="font-semibold text-ink">{resourceCount}</strong> {resourceCount === 1 ? 'material' : 'materials'}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <NotebookTabs size={16} className="text-brand" aria-hidden="true" />
                  <strong className="font-semibold text-ink">{artifactCount}</strong> saved {artifactCount === 1 ? 'item' : 'items'}
                </span>
              </div>

              {source?.lastResourceName ? (
                <p className="mt-4 text-[13px] text-[#526077]">
                  Last taught: <span className="font-semibold text-ink">{source.lastResourceName}</span>
                  {source.lastPosition ? ' · Page / slide ' + source.lastPosition : ''}
                </p>
              ) : null}

              {item.serverBacked ? (
                <p className="mt-3 text-[12px] text-muted">
                  Students with class access can review the saved lesson.
                </p>
              ) : (
                <p className="mt-3 text-[12px] text-muted">
                  This local demonstration is not a server-confirmed lesson for other accounts.
                </p>
              )}
            </>
          ) : null}

          <div className="mt-6 flex flex-wrap gap-2">
            {saved && source.id ? (
              <button type="button" onClick={() => navigate('/classes/' + item.id + '/memory/' + source.id)}
                className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong">
                <NotebookTabs size={17} strokeWidth={1.8} aria-hidden="true" />
                Review Class Memory
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            ) : null}
            <button type="button" onClick={() => navigate('/classes/' + item.id)}
              className="ui-control ui-control-md ui-button focus-ring border-line bg-white text-brand">
              Go to class
            </button>
          </div>

          {saved && source.id ? (
            <details className="mt-5 text-[11px] text-muted">
              <summary className="focus-ring w-fit cursor-pointer">Lesson details</summary>
              <p className="mt-1 break-all">Lesson ID: {source.id}</p>
            </details>
          ) : null}
        </section>
      </main>
    </WorkspaceShell>
  )
}
