import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { BookOpenText, ExternalLink, Search } from 'lucide-react'
import WorkspaceShell from '../components/WorkspaceShell'
import ClassWorkspaceHeader from '../components/ClassWorkspaceHeader'
import { resolveClassWorkspace } from '../lib/classWorkspace'
import { NEB_CS_COURSES, NEB_CS_SOURCE, getNebCourse, searchNebUnits } from '../lib/nebCurriculum'

function CurriculumOutline({ course }) {
  const [query, setQuery] = useState('')
  const units = searchNebUnits(course, query)
  return <>
    <section className="mt-5 rounded-xl border border-line bg-white p-4 sm:p-5" aria-label="Course details">
      <p className="text-[12px] font-semibold text-brand">NEB · Grade {course.grade} · {course.code}</p>
      <h3 className="mt-1 text-[20px] font-semibold text-ink">{course.subject}</h3>
      <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ['Units', course.units.length], ['Credit hours', course.creditHours],
          ['Working hours', course.workingHours], ['Practical hours', course.practicalHours],
        ].map(([label, value]) => <div key={label} className="rounded-lg bg-subtle p-3">
          <dt className="text-[12px] text-muted">{label}</dt>
          <dd className="mt-1 text-[20px] font-semibold tabular-nums text-ink">{value}</dd>
        </div>)}
      </dl>
    </section>
    <section className="mt-5 rounded-xl border border-line bg-white" aria-labelledby="curriculum-units">
      <div className="flex flex-col gap-3 border-b border-line p-4 sm:flex-row sm:items-end sm:justify-between sm:p-5">
        <div>
          <h3 id="curriculum-units" className="text-[17px] font-semibold text-ink">Units and topics</h3>
          <p className="mt-1 text-[12px] text-muted">Abbreviated topic outline. Unit hours are theory allocations where confirmed.</p>
        </div>
        <label className="block w-full sm:max-w-[320px]">
          <span className="text-[12px] font-semibold text-ink">Search syllabus</span>
          <span className="mt-1 flex items-center gap-2 rounded-lg border border-line px-3">
            <Search size={16} className="shrink-0 text-muted" aria-hidden="true"/>
            <input type="search" value={query} onChange={event => setQuery(event.target.value)}
              className="focus-ring h-10 min-w-0 flex-1 rounded bg-transparent text-[13px] text-ink"
              placeholder="e.g. networking or arrays"/>
          </span>
        </label>
      </div>
      <p role="status" className="px-4 pt-3 text-[12px] text-muted sm:px-5">{units.length} of {course.units.length} units</p>
      {units.length ? <ol className="divide-y divide-line px-4 sm:px-5">
        {units.map(entry => <li key={entry.number} className="py-4">
          <details className="group">
            <summary className="focus-ring flex cursor-pointer list-none flex-wrap items-center gap-3 rounded-lg [&::-webkit-details-marker]:hidden">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-brand-soft text-[13px] font-semibold text-brand">{entry.number}</span>
              <span className="min-w-0 flex-1 text-[14px] font-semibold text-ink">{entry.title}</span>
              <span className="text-[12px] text-muted">{entry.hours === null ? 'Hours unconfirmed' : entry.hours + ' hours'}</span>
              <span aria-hidden="true" className="text-brand group-open:rotate-180">⌄</span>
            </summary>
            <ul className="ml-12 mt-3 list-disc space-y-1.5 pl-4 text-[13px] leading-5 text-muted">
              {entry.topics.map(topic => <li key={topic}>{topic}</li>)}
            </ul>
          </details>
        </li>)}
      </ol> : <div className="p-5 text-[13px] text-muted">
        No units match this search. <button type="button" onClick={() => setQuery('')} className="focus-ring rounded font-semibold text-brand">Clear search</button>
      </div>}
    </section>
  </>
}

export default function ClassCurriculumPage() {
  const { classId } = useParams()
  const [params, setParams] = useSearchParams()
  const item = resolveClassWorkspace(classId)
  const course = getNebCourse(params.get('grade'))
  if (!item) return <WorkspaceShell><main className="ui-container-wide ui-page">
    <p role="alert" className="text-[14px] text-muted">Class unavailable.</p>
    <Link to="/classes" className="focus-ring text-brand">Back to classes</Link>
  </main></WorkspaceShell>

  return <WorkspaceShell>
    <ClassWorkspaceHeader item={item} />
    <main className="app-page-enter ui-container-wide ui-page pb-8">
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand"><BookOpenText size={22} aria-hidden="true"/></span>
        <div>
          <p className="ui-label text-muted">Class workspace</p>
          <h2 className="mt-1 ui-section-title text-ink">Curriculum</h2>
          <p className="mt-1 ui-body text-muted">Browse a reference syllabus when preparing lessons.</p>
        </div>
      </div>
      <section className="mt-5 rounded-xl border border-line bg-white p-4 sm:p-5" aria-labelledby="choose-curriculum">
        <h3 id="choose-curriculum" className="text-[16px] font-semibold text-ink">Choose a reference course</h3>
        <p className="mt-1 text-[13px] text-muted">NEB Computer Science is the first available subject. Choose a grade explicitly; this does not assign a curriculum to the class or save teaching progress.</p>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {NEB_CS_COURSES.map(entry => <button key={entry.grade} type="button"
            aria-pressed={course?.grade === entry.grade}
            onClick={() => setParams({ grade: String(entry.grade) }, { replace: true })}
            className={'focus-ring rounded-xl border p-3 text-left ' + (course?.grade === entry.grade ? 'border-brand bg-brand-soft' : 'border-line bg-white hover:bg-subtle')}>
            <span className="block text-[14px] font-semibold text-ink">Grade {entry.grade} · {entry.subject}</span>
            <span className="mt-1 block text-[12px] text-muted">{entry.code} · {entry.units.length} units</span>
          </button>)}
        </div>
      </section>
      {course && <CurriculumOutline key={classId + ':' + course.grade} course={course}/>}
      <footer className="mt-5 rounded-xl border border-line bg-subtle p-4 text-[12px] leading-5 text-muted">
        <p><strong className="text-ink">Source:</strong> {NEB_CS_SOURCE.framework}; Campus Book, 21 August 2022. {NEB_CS_SOURCE.status}</p>
        <p>Some unit allocations are not clear in the available source, so they are not estimated. No class progress is recorded in this version.</p>
        <a href={NEB_CS_SOURCE.url} target="_blank" rel="noopener noreferrer" className="focus-ring mt-2 inline-flex items-center gap-1 rounded font-semibold text-brand">Read syllabus source <ExternalLink size={13} aria-hidden="true"/></a>
      </footer>
    </main>
  </WorkspaceShell>
}
