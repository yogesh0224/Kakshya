import { ArrowLeft, BookOpen, FileText } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'

// Retain old bookmarked URLs without pretending the retired local-only
// assignment workflow is available or sending people to an unrelated page.
export default function RetiredAssignmentsPage({ audience = 'student' }) {
  const { classId } = useParams()
  const teacherClass = audience === 'teacher' && classId
  const classHref = teacherClass ? '/classes/' + encodeURIComponent(classId) : '/student/classes'
  const classLabel = teacherClass ? 'Back to this class' : 'Open your classes'

  return (
    <WorkspaceShell>
      <main className="app-page-enter ui-container-reading ui-page">
        <section role="status"
          className="rounded-panel border border-line bg-surface p-6 text-center shadow-panel sm:p-8">
          <h1 className="ui-section-title text-ink">Assignments are not available here</h1>
          <p className="mx-auto mt-2 max-w-[500px] ui-body-sm text-muted">
            This is an older Kakshya link. The assignment and task-submission screens are not
            available in the current classroom experience. No work can be submitted from this page.
            You can still open your classes and teacher-shared materials.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Link to={classHref}
              className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong">
              <BookOpen size={15} aria-hidden="true" /> {classLabel}
            </Link>
            <Link to="/materials"
              className="ui-control ui-control-md ui-button focus-ring border-line bg-white text-brand hover:bg-subtle">
              <FileText size={15} aria-hidden="true" /> Shared materials
            </Link>
            <Link to="/app"
              className="ui-control ui-control-md ui-button focus-ring border-line bg-white text-brand hover:bg-subtle">
              <ArrowLeft size={15} aria-hidden="true" /> Workspace
            </Link>
          </div>
        </section>
      </main>
    </WorkspaceShell>
  )
}
