import { useEffect, useState } from 'react'
import { AlertCircle, ArrowRight, CheckCircle2, ChevronDown } from 'lucide-react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import './WorkspaceHome.css'
import '../styles/SessionSummary.css'
import { lastTeachingPositionLabel } from '../lib/classMemoryPresentation'
import { getLatestClassMemory, getLatestClassSession, getMemoryArtifactCount } from '../lib/localSessions'
import { resolveClassWorkspace } from '../lib/classWorkspace'
import { fetchServerMemory, fetchTeacherMemorySummaryPage } from '../lib/teachingApi'

function formatDuration(seconds) {
  const total = Math.floor(Math.max(0, Number(seconds) || 0))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor(total / 60) % 60
  const remaining = total % 60
  if (hours) return hours + ' hr ' + minutes + ' min ' + remaining + ' sec'
  return minutes ? minutes + ' min ' + remaining + ' sec' : remaining + ' sec'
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
  const requestedId = routeMemory?.id
  const [verification, setVerification] = useState({
    classId: '', status: item.serverBacked ? 'loading' : 'ready', memory: null, error: '',
  })
  const [retryCount, setRetryCount] = useState(0)

  useEffect(() => {
    if (!item.serverBacked) return undefined
    let active = true
    setVerification({ requestedId, classId, status: 'loading', memory: null, error: '' })
    async function verify() {
      let memoryId = requestedId
      if (!memoryId) {
        const index = await fetchTeacherMemorySummaryPage(classId, 1, 1)
        if (!active) return
        if (!index.ok) { setVerification({ requestedId, classId, status: 'error', memory: null, error: index.error }); return }
        memoryId = index.memories[0]?.id
      }
      const result = memoryId ? await fetchServerMemory(memoryId) : { ok: true, memory: null }
      if (!active) return
      if (!result.ok) {
        setVerification({
          requestedId, classId, status: 'error', memory: null,
          error: result.error || 'Could not check the lesson history.',
        })
        return
      }
      const candidate = result.memory?.id === memoryId && result.memory?.classId === classId
        ? result.memory : null
      setVerification({
        requestedId, classId, status: candidate ? 'ready' : 'missing', memory: candidate || null,
        error: candidate ? '' : requestedId
          ? 'This lesson isn’t in the class history.'
          : 'No saved lessons found for this class.',
      })
    }
    void verify()
    return () => { active = false }
  }, [classId, item.serverBacked, requestedId, retryCount])

  const current = verification.classId === classId && verification.requestedId === requestedId
  const verifiedServer = current && verification.status === 'ready'
  const source = item.serverBacked
    ? verifiedServer ? verification.memory : null
    : routeMemory || getLatestClassMemory(classId) || getLatestClassSession(classId)
  const saved = Boolean(source?.memoryVersion && (!item.serverBacked || verifiedServer))
  const pending = item.serverBacked && !saved && (verification.status === 'loading' || !current)
  const artifactCount = saved ? getMemoryArtifactCount(source) : 0
  const resourceCount = Number(source?.resourcesUsed || 0)
  const savedAt = source?.endedAt || source?.createdAt || ''
  const date = savedAt ? new Date(savedAt) : null
  const lastName = source?.lastResourceName
  const position = source?.lastPosition ? (/\.pptx?$/i.test(lastName) ? 'Slide ' : 'Page ') + source.lastPosition : ''
  const lastTaught = saved && (lastTeachingPositionLabel(source.teachingTrace) ||
    (lastName && lastName !== 'Class session' && [lastName, position].filter(Boolean).join(' · ')))

  return (
    <WorkspaceShell mode="home" hideClassShortcuts>
      <div className="ui-container-reading ui-page session-summary">
        <section aria-label="Lesson summary" className="summary-panel">
          <header className="summary-header">
            <p role="status" className={'summary-status ' + (saved ? 'text-success-strong' : pending ? 'text-muted' : 'text-attention-strong')}>
              {saved ? <CheckCircle2 size={17} aria-hidden="true" /> : !pending && <AlertCircle size={17} aria-hidden="true" />}
              {saved
                ? item.serverBacked ? 'Lesson saved' : 'Demo saved on this device'
                : pending ? 'Checking lesson save…' : 'Save not verified'}
            </p>
            {saved && date && Number.isFinite(date.getTime()) && (
              <time dateTime={date.toISOString()}>
                {date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
              </time>
            )}
          </header>
          <h1 className="ui-page-title">{item.name}</h1>

          {saved ? (
            <>
              <dl aria-label="Lesson facts" className="summary-facts">
                <div><dt>Duration</dt><dd>{formatDuration(source.durationSeconds ?? source.elapsed)}</dd></div>
                <div><dt>Materials used</dt><dd>{resourceCount}</dd></div>
                <div><dt>Saved items</dt><dd>{artifactCount}</dd></div>
              </dl>
              {lastTaught && (
                <p className="summary-position">Last taught <span>{lastTaught}</span></p>
              )}
            </>
          ) : !pending && item.serverBacked ? (
            <p role="alert" className="summary-error">
              {verification.error || 'Could not check the lesson history.'}
            </p>
          ) : null}

          <div className="summary-actions">
            {saved && source.id ? (
              <button type="button" onClick={() => navigate('/classes/' + item.id + '/memory/' + source.id)}
                className="summary-primary">
                Review Class Memory <ArrowRight size={16} aria-hidden="true" />
              </button>
            ) : !pending && item.serverBacked ? (
              <button type="button" onClick={() => setRetryCount(count => count + 1)}
                className="summary-primary">Retry checking the save</button>
            ) : null}
            <button type="button" onClick={() => navigate('/classes/' + item.id)}>
              Go to class
            </button>
          </div>

          {saved && source.id ? (
            <details className="mt-5 summary-details">
              <summary><ChevronDown size={16} aria-hidden="true" /> Lesson details</summary>
              <div>
                <p>{item.serverBacked
                  ? 'Students with class access can review the saved lesson.'
                  : 'This local demonstration is not a server-confirmed lesson.'}</p>
                <p>Lesson ID: {source.id}</p>
              </div>
            </details>
          ) : null}
        </section>
      </div>
    </WorkspaceShell>
  )
}
