import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ArrowLeft, Eye, RefreshCw } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import StudentClassMemoryView from '../components/StudentClassMemoryView'
import { getInstitutionMemoryReplay, fetchInstitutionResourcePreview } from '../lib/institutionApi'
import { getAuthRevision, subscribeToAuthChanges } from '../lib/localAuth'
import { createInstitutionRequestScope, institutionAccessRequiresRecheck } from '../lib/institutionRequestScope'

/**
 * Exactly the student Class Memory reading surface, with institution-scoped
 * server permissions. The institution principal is not enrolled as a student
 * or teacher, and viewing this lesson cannot write learner study progress.
 */
export default function InstitutionLessonReaderPage() {
  const { orgId, memoryId } = useParams()
  // Remount the complete reader (including loaded ink and preview state) on
  // verified identity changes, even if the same URL/account is reused.
  const authRevision = useSyncExternalStore(subscribeToAuthChanges, getAuthRevision, getAuthRevision)
  return <InstitutionLessonReader key={orgId + ':' + memoryId + ':' + authRevision}
    orgId={orgId} memoryId={memoryId} authRevision={authRevision}/>
}

function InstitutionLessonReader({ orgId, memoryId, authRevision }) {
  const [state, setState] = useState({ loading: true, data: null, error: '' })
  const [revision, setRevision] = useState(0)
  const scopeRef = useRef(null)
  const lessonKey = orgId + ':' + memoryId

  const previewLoader = useCallback(async (resourceId) => {
    const scope = scopeRef.current
    const current = () => scope && scopeRef.current === scope &&
      scope.isActive(getAuthRevision(), lessonKey)
    const stale = { ok: false, error: 'Lesson access changed. Reopen the lesson.' }
    if (!current()) return stale
    const result = await fetchInstitutionResourcePreview(orgId, memoryId, resourceId)
    if (!current()) return stale
    if (institutionAccessRequiresRecheck(result.status, { includeMissing: false })) {
      // A permission denial is not a broken image. Unmount the private replay
      // and discard other in-flight previews; a manual retry verifies access.
      scope.invalidate()
      setState({ loading: false, data: null, error: 'Lesson access could not be verified. Retry to check your current permissions.' })
    }
    return result
  }, [orgId, memoryId, lessonKey])

  useLayoutEffect(() => {
    const scope = createInstitutionRequestScope(authRevision, lessonKey)
    scopeRef.current = scope
    setState({ loading: true, data: null, error: '' })
    getInstitutionMemoryReplay(orgId, memoryId).then((result) => {
      if (scopeRef.current !== scope || !scope.isActive(getAuthRevision(), lessonKey)) return
      if (result.ok) setState({ loading: false, data: result, error: '' })
      else setState({ loading: false, data: null, error: result.error ||
        'This lesson is not available to your institution account.' })
    })
    return () => { scope.invalidate() }
  }, [orgId, memoryId, lessonKey, revision, authRevision])

  // Reverify when a previously hidden tab becomes visible; do not continuously
  // poll large replay payloads or claim real-time remote permission revocation.
  useEffect(() => {
    const recheck = () => {
      if (document.visibilityState !== 'visible') return
      scopeRef.current?.invalidate()
      setState({ loading: true, data: null, error: '' })
      setRevision((value) => value + 1)
    }
    document.addEventListener('visibilitychange', recheck)
    return () => document.removeEventListener('visibilitychange', recheck)
  }, [])

  const backTo = '/institutions?org=' + encodeURIComponent(orgId)
  const data = state.data
  const memory = data?.memory
  const trace = memory?.teachingTrace || []
  const classItem = data && {
    id: data.classId, title: data.className, name: data.className,
    subject: data.subject, teacher: data.teacherName,
  }
  return (
    <>
      {state.loading || !memory || !trace.length ? (
        <WorkspaceShell mode="study" label="Institution Class Memory">
          <main className="app-page-enter ui-container-standard ui-page">
            <Link to={backTo} className="focus-ring inline-flex items-center gap-2 text-[13px] font-medium text-brand">
              <ArrowLeft size={16} /> Back to institution
            </Link>
            <div className="mt-5 rounded-[12px] border border-line bg-white p-6">
              <div className="flex items-center gap-2 text-[13px] font-semibold">
                <Eye size={17} /> Teacher's Class Memory · Institution read-only view
              </div>
              {state.loading ? <p role="status" className="mt-3 text-[13px] text-muted">
                Loading the saved lesson, annotations and materials…
              </p> : (
                <>
                  <p role="alert" className="mt-3 text-[13px] text-muted">
                    {state.error || 'This saved lesson has no reviewable moments. The materials may be private, unavailable, or no longer attached to the class.'}
                  </p>
                  <button type="button" className="focus-ring mt-4 inline-flex items-center gap-2 rounded-[8px] border border-line px-3 py-2 text-[12px] font-semibold text-brand"
                    onClick={() => setRevision((value) => value + 1)}>
                    <RefreshCw size={14} /> Retry
                  </button>
                </>
              )}
            </div>
          </main>
        </WorkspaceShell>
      ) : (
          <StudentClassMemoryView
            key={orgId + ':' + memoryId}
            classItem={classItem}
            classId={data.classId}
            memory={memory}
            trace={trace}
            lessonTitle={memory.topic || 'Saved lesson'}
            backTo={backTo}
            backLabel="Institution teaching activity"
            previewLoader={previewLoader}
            rememberPosition={false}
            readerContext="Institution oversight · Read-only Class Memory"
          />
      )}
    </>
  )
}
