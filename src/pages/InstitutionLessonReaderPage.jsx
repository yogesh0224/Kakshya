import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, Eye, RefreshCw } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import StudentClassMemoryView from '../components/StudentClassMemoryView'
import { getInstitutionMemoryReplay, fetchInstitutionResourcePreview } from '../lib/institutionApi'

/**
 * Exactly the student Class Memory reading surface, with institution-scoped
 * server permissions. The institution principal is not enrolled as a student
 * or teacher, and viewing this lesson cannot write learner study progress.
 */
export default function InstitutionLessonReaderPage() {
  const { orgId, memoryId } = useParams()
  const [state, setState] = useState({ loading: true, data: null, error: '' })
  const [revision, setRevision] = useState(0)

  const previewLoader = useCallback(
    (resourceId) => fetchInstitutionResourcePreview(orgId, memoryId, resourceId),
    [orgId, memoryId],
  )

  useEffect(() => {
    let active = true
    setState({ loading: true, data: null, error: '' })
    getInstitutionMemoryReplay(orgId, memoryId).then((result) => {
      if (!active) return
      if (result.ok) setState({ loading: false, data: result, error: '' })
      else setState({ loading: false, data: null, error: result.error ||
        'This lesson is not available to your institution account.' })
    })
    return () => { active = false }
  }, [orgId, memoryId, revision])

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
        <div className="min-h-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-white px-4 py-2 text-[12px] sm:px-6">
            <span className="flex items-center gap-1.5 font-semibold text-[#42516A]">
              <Eye size={15} className="text-brand" /> Institution oversight · Read-only Class Memory
            </span>
            <span className="text-muted">{data.teacherName} · {data.className}</span>
          </div>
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
          />
        </div>
      )}
    </>
  )
}
