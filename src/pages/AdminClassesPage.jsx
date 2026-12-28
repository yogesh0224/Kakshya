import TutorDetail from '../components/TutorDetail'
import { useRef, useState, useSyncExternalStore } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, RefreshCw, Search } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import ProviderDirectory from '../components/ProviderDirectory'
import FeedbackToast from '../components/FeedbackToast'
import { confirmAction } from '../lib/feedback.js'
import AdminShell from '../components/AdminShell'
import AdminListState from '../components/AdminListState'
import { useAdminDirectory } from '../lib/useAdminDirectory'
import { getAuthRevision, subscribeToAuthChanges } from '../lib/localAuth'
import { describeAdminImpact } from '../lib/adminImpactReview'
import { fetchAdminClasses, moderateAdminClass } from '../lib/adminApi'
import '../styles/TeachingRequests.css'
import '../styles/AdminClasses.css'

const statuses = { active: 'Active', suspended: 'Suspended', archived: 'Archived' }
const filters = { all: 'All', live: 'Live', ...statuses }
const format = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kathmandu' })
function date(value) {
  return value && Number.isFinite(Date.parse(value)) ? format.format(new Date(value)) : '—'
}

function ClassRow({ item, expanded, toggle, locked, save, setActionError }) {
  const current = item.operational_status
  const [status, setStatus] = useState('')
  const [reason, setReason] = useState('')
  const panel = 'class-' + item.id

  function reset() {
    setReason('')
    setStatus('')
    setActionError('')
  }

  return (
    <li className="request-row">
      <button className="request-summary" aria-controls={panel} aria-expanded={expanded}
        disabled={locked} onClick={toggle}>
        <span>
          <strong>{item.name}</strong>
          {!!item.active_session_count && <span className="class-live">Live</span>}
          <small>{[item.subject, item.class_code].filter(Boolean).join(' · ')}</small>
        </span>
        <span>{item.teachers?.slice(0, 2).join(', ') || 'No assigned teacher'}
          {item.teachers?.length > 2 && <small>+{item.teachers.length - 2} more</small>}</span>
        <span className="class-members">{item.student_count} {item.student_count === 1 ? 'student' : 'students'}
          <small>{item.teacher_count} {item.teacher_count === 1 ? 'teacher' : 'teachers'}</small>
        </span>
        <span className="request-status" data-status={current}>{statuses[current] || current}</span>
        <ChevronDown size={17} aria-hidden="true" />
      </button>
      <section id={panel} hidden={!expanded} aria-label={'Details for ' + item.name}>
        {expanded && <div className="request-details">
          <dl>
            <div><dt>Teachers</dt><dd>{item.teachers?.join(', ') || 'None assigned'}</dd></div>
            <div><dt>Created by</dt><dd><Link to={'/staff-console-9f3c2a71/users/' + item.created_by.id}>
              {item.created_by.email || item.created_by.name}</Link></dd></div>
            <div><dt>Last session</dt><dd>{date(item.latest_session_started_at)}</dd></div>
            <div><dt>Sessions</dt><dd>{item.session_count}</dd></div>
            <div><dt>Resources</dt><dd>{item.resource_count}</dd></div>
            <div><dt>Class memories</dt><dd>{item.memory_count}</dd></div>
            {item.moderation_reason && <div className="request-note">
              <dt>Last status change · {date(item.moderated_at)} {item.moderated_by?.name}</dt>
              <dd>{item.moderation_reason}</dd>
            </div>}
          </dl>
          {status ? <form onSubmit={event => {
            event.preventDefault()
            if (reason.trim() && status !== current) save(item, status, reason.trim())
          }}>
            <label>New status
              <select value={status} disabled={locked}
                onChange={event => { setStatus(event.target.value); setActionError('') }}>
                {Object.entries(statuses).filter(([key]) => key !== current).map(([key, label]) =>
                  <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            <label>Reason for the audit log
              <textarea rows={2} required maxLength={5000} disabled={locked} value={reason}
                onChange={(event) => { setReason(event.target.value); setActionError('') }} />
            </label>
            <div className="class-controls">
              {status !== 'active' && !!item.active_session_count && <p>This will end live teaching.</p>}
              <button type="button" disabled={locked} onClick={reset}>Cancel</button>
              <button type="submit" disabled={locked || !reason.trim()}>{locked ? 'Saving…' : 'Review change'}</button>
            </div>
          </form> : <div className="class-controls">
            <button disabled={locked} onClick={() => setStatus(current === 'active' ? 'suspended' : 'active')}>
              Change status
            </button>
          </div>}
        </div>}
      </section>
    </li>
  )
}

export function ClassDirectory({ org, tutor, back, embedded, member, unstaffed, student, enrollment, initialQuery, initialFilter, onChanged, revision }) {
  const { state: routeState } = useLocation()
  const [filter, setFilter] = useState(() => initialFilter || routeState?.classFilter || 'all')
  const [query, setQuery] = useState(() => initialQuery ?? routeState?.classCode ?? '')
  const [order, setOrder] = useState('newest')
  const [page, setPage] = useState(1)
  const [expanded, setExpanded] = useState(null)
  const [actionError, setActionError] = useState('')
  const [success, setSuccess] = useState('')
  const [busyId, setBusyId] = useState('')
  const [name, setName] = useState('')
  const queue = useRef(null)
  const term = query.trim()
  const { payload, state, error, reload } = useAdminDirectory({
    queryKey: JSON.stringify([org, tutor, member, unstaffed, student, enrollment, revision, filter, term, order, page]),
    delayMs: term ? 180 : 0,
    fetchRecords: () => fetchAdminClasses({ org, tutor, member, unstaffed, student, enrollment, status: filter, query: term, order, page, limit: 20 }).then(data => {
      if (data.scope?.id !== (org ?? tutor)) throw new Error('Could not verify the class owner.')
      return data
    }),
    onPayload: data => setName(data.scope.name),
  })
  const ready = state === 'ready'
  const locked = Boolean(busyId)
  const current = payload.page || 1
  const limit = payload.limit || 200
  const start = (current - 1) * limit
  const end = start + payload.results.length
  const filtered = Boolean(term)

  function resetPage() {
    setExpanded(null)
    setActionError('')
    setPage(1)
  }

  function changePage(next) {
    setExpanded(null)
    setPage(next)
    queue.current.focus({ preventScroll: true })
    queue.current.scrollIntoView({ block: 'start' })
  }

  async function save(item, status, reason) {
    if (locked) return
    const revision = getAuthRevision()
    if (!await confirmAction(describeAdminImpact('class-moderation', {
      subject: item.name + ' (' + item.class_code + ')', before: item.operational_status, after: status,
    }))) return
    if (!queue.current || revision !== getAuthRevision()) return
    setBusyId(item.id)
    setActionError('')
    setSuccess('')
    try {
      await moderateAdminClass(item.id, status, reason)
      if (revision !== getAuthRevision()) return
      setSuccess(item.name + ' · ' + statuses[status])
      queue.current?.focus({ preventScroll: true })
      if (onChanged) onChanged()
      else reload()
    } catch (err) {
      setActionError(err.message || 'Could not change class status.')
    } finally {
      setBusyId('')
    }
  }

  const content = <>
      {actionError && <FeedbackToast message={actionError} tone="error" onDismiss={() => setActionError('')} />}
      {success && <FeedbackToast message={success} tone="success" onDismiss={() => setSuccess('')} />}
      <section className="requests class-directory" aria-label="Class directory" tabIndex={-1} ref={queue}>
        <div className="request-filters" role="group" aria-label="Filter classes">
          {Object.entries(filters).map(([key, label]) => (
            <button key={key} disabled={locked} aria-pressed={filter === key}
              onClick={() => {
                if (key === filter) return
                setFilter(key)
                resetPage()
              }}>
              {label}<span>{ready ? payload.counts?.[key] : null}</span>
            </button>
          ))}
        </div>
        <div className="request-tools">
          <label>
            <Search size={17} aria-hidden="true" />
            <input type="search" value={query} maxLength={160} disabled={locked}
              aria-label="Search classes" placeholder="Class, code or teacher"
              onChange={event => { setQuery(event.target.value); resetPage() }} />
          </label>
          <select aria-label="Sort classes" disabled={locked} value={order}
            onChange={event => { setOrder(event.target.value); resetPage() }}>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="name">Class name A–Z</option>
          </select>
          {ready && <span role="status">
            {payload.count > limit && (start + 1) + '–' + end + ' of '}
            {payload.count} {payload.count === 1 ? 'class' : 'classes'}
          </span>}
        </div>
        {ready && payload.results.length > 0 ? (
          <ul>
            {payload.results.map(item => (
              <ClassRow key={item.id} item={item} locked={locked} save={save} setActionError={setActionError}
                expanded={expanded === item.id} toggle={() => setExpanded(expanded === item.id ? null : item.id)} />
            ))}
          </ul>
        ) : ready ? (
          <div className="request-empty" role="status">
            <p>{filtered ? 'No matching classes' : 'No classes in this view'}</p>
            {(filtered || filter !== 'all') && <button onClick={() => {
              setQuery(''); setFilter('all'); resetPage()
            }}>Clear filters</button>}
          </div>
        ) : <AdminListState state={state} error={error} onRetry={reload} />}
        {ready && payload.count > limit && (
          <nav aria-label="Class pages" className="request-pages">
            <button disabled={locked || current === 1} onClick={() => changePage(current - 1)}>
              <ChevronLeft size={16} /> Previous
            </button>
            <span>{current} / {Math.ceil(payload.count / limit)}</span>
            <button disabled={locked || end >= payload.count} onClick={() => changePage(current + 1)}>
              Next <ChevronRight size={16} />
            </button>
          </nav>
        )}
      </section>
  </>
  if (embedded) return content
  return (
    <AdminShell title={name || 'Classes'} actions={
      <div className="ops-refresh">
        <span>Nepal time</span>
        <button disabled={!ready || locked} onClick={() => { setActionError(''); reload() }}>
          <RefreshCw size={15} aria-hidden="true" /> Refresh
        </button>
      </div>
    }>
      <Link className="portfolio-back" to={back}><ChevronLeft size={16} /> {org ? 'Institutions' : 'Independent Tutors'}</Link>
      {content}
    </AdminShell>
  )
}

export default function AdminClassesPage() {
  const revision = useSyncExternalStore(subscribeToAuthChanges, getAuthRevision, getAuthRevision)
  const { search } = useLocation()
  const [version, setVersion] = useState(0)
  const params = new URLSearchParams(search)
  const tutor = params.get('tutor')
  params.delete('tutor')
  if (tutor !== null) return <TutorDetail key={revision + search} ClassDirectory={ClassDirectory} tutor={tutor} back={'/staff-console-9f3c2a71/classes?' + params} />
  return <AdminShell title="Independent tutors and classes" actions={<div className="ops-refresh">
    <Link className="portfolio-back" to="/staff-console-9f3c2a71/classes/plans">Teacher plans</Link>
    <button onClick={() => setVersion(n => n + 1)}><RefreshCw size={15} /> Refresh</button>
  </div>}>
    <ProviderDirectory key={revision} revision={version} />
  </AdminShell>
}
