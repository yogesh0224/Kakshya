import { useRef, useState, useSyncExternalStore } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, RefreshCw, Search } from 'lucide-react'
import { Link } from 'react-router-dom'
import FeedbackToast from '../components/FeedbackToast'
import { confirmAction } from '../lib/feedback.js'
import AdminShell from '../components/AdminShell'
import AdminListState from '../components/AdminListState'
import { useAdminDirectory } from '../lib/useAdminDirectory'
import { getAuthRevision, subscribeToAuthChanges } from '../lib/localAuth'
import { fetchAdminTeachingRequests, resolveAdminTeachingRequest } from '../lib/adminApi'
import '../styles/TeachingRequests.css'

const filters = { pending: 'Pending', approved: 'Approved', declined: 'Declined', all: 'All' }
const formatter = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kathmandu',
})
function formatDate(value) {
  return value && Number.isFinite(Date.parse(value)) ? formatter.format(new Date(value)) : '—'
}
function applicant(user) {
  return user.name || user.username || user.email
}

function RequestRow({ item, expanded, toggle, busyId, resolve }) {
  const { user, status } = item
  const pending = status === 'pending'
  const busy = busyId === item.id
  const name = applicant(user)
  const panelId = 'review-' + item.id
  return (
    <li className="request-row">
      <button className="request-summary" aria-expanded={expanded} aria-controls={panelId}
        disabled={Boolean(busyId)} onClick={toggle}>
        <span>
          <strong>{name}</strong>
          <small>{user.email || '@' + user.username}</small>
          {!user.is_active && <small className="request-inactive">Inactive account</small>}
        </span>
        <span>
          <strong>{item.is_extension ? 'Extend Class Memory and Library' : item.subjects}</strong>
          <small>{item.teaching_context}</small>
        </span>
        <span className="request-date">
          <small>Requested</small>
          {formatDate(item.requested_at)}
        </span>
        <span className="request-status" data-status={status}>{filters[status]}</span>
        <ChevronDown size={17} aria-hidden="true" />
      </button>
      <section id={panelId} hidden={!expanded} aria-label={'Request from ' + name}>
        {expanded && <div className="request-details">
          <dl>
            <div><dt>Account</dt><dd><Link to={'/staff-console-9f3c2a71/users/' + user.id}>@{user.username}</Link></dd></div>
            <div><dt>Students per class</dt><dd>{item.student_count || 'Not specified'}</dd></div>
            {item.phone && <div><dt>Contact</dt><dd>{item.phone}</dd></div>}
            {!pending && <div><dt>Resolved</dt><dd>{formatDate(item.resolved_at)}</dd></div>}
            {item.note && <div className="request-note"><dt>Applicant note</dt><dd>{item.note}</dd></div>}
          </dl>
          {pending && <div className="request-actions">
            {!user.is_active && <span>Approval requires an active account.</span>}
            <button disabled={Boolean(busyId)} onClick={() => resolve(item, 'declined')}>Decline</button>
            <button disabled={Boolean(busyId) || !user.is_active} onClick={() => resolve(item, 'approved')}>Approve</button>
          </div>}
          {busy && <p role="status">Saving decision…</p>}
        </div>}
      </section>
    </li>
  )
}

function TeachingQueue() {
  const [filter, setFilter] = useState('pending')
  const [query, setQuery] = useState('')
  const [order, setOrder] = useState('oldest')
  const [page, setPage] = useState(1)
  const [expanded, setExpanded] = useState(null)
  const [busyId, setBusyId] = useState('')
  const [notice, setNotice] = useState(null)
  const search = useRef(null)
  const queue = useRef(null)
  const term = query.trim()
  const { payload, state, error, reload } = useAdminDirectory({
    queryKey: JSON.stringify([filter, term, order, page]),
    delayMs: term ? 200 : 0,
    fetchRecords: () => fetchAdminTeachingRequests({ status: filter, query: term, order, page, limit: 20 }),
  })
  const ready = state === 'ready'
  const current = payload.page || 1
  const limit = payload.limit || 200
  const start = (current - 1) * limit
  const end = start + payload.results.length
  const locked = Boolean(busyId)

  function resetPage() {
    setExpanded(null)
    setPage(1)
  }
  function changePage(next) {
    setExpanded(null)
    setPage(next)
    queue.current.focus({ preventScroll: true })
    queue.current.scrollIntoView({ block: 'start' })
  }
  async function resolve(item, decision) {
    if (locked || item.status !== 'pending' || (decision === 'approved' && !item.user.is_active)) return
    const revision = getAuthRevision()
    const name = applicant(item.user)
    const identity = name + ' (' + (item.user.email || '@' + item.user.username) + ')'
    if (decision === 'declined' && !await confirmAction('Decline the teaching request from ' + identity + '?')) return
    if (decision === 'approved') {
      const confirmed = item.is_extension
        ? await confirmAction('Extend ' + identity + ' to 90 days of Class Memory and 100 Library files? This restores lessons that expired less than 7 days ago.')
        : await confirmAction('Approve teaching access for ' + identity + '? This enables teacher-only class operations.')
      if (!confirmed) return
    }
    if (revision !== getAuthRevision()) return
    setBusyId(item.id)
    setNotice(null)
    try {
      await resolveAdminTeachingRequest(item.id, decision)
      if (revision !== getAuthRevision()) return
      setNotice({ message: 'Teaching request ' + decision + ' for ' + name + '.', tone: 'success' })
      setExpanded(null)
      queue.current?.focus({ preventScroll: true })
      reload()
    } catch (err) {
      setNotice({ message: err.message || 'Could not save this decision.', tone: 'error' })
    } finally {
      setBusyId('')
    }
  }

  return (
    <AdminShell title="Teaching requests" actions={
      <div className="ops-refresh">
        <span>Nepal time</span>
        <button disabled={locked || !ready} onClick={() => { setExpanded(null); reload() }}>
          <RefreshCw size={15} aria-hidden="true" /> Refresh
        </button>
      </div>
    }>
      {notice && <FeedbackToast {...notice} onDismiss={() => setNotice(null)} />}
      <section className="requests" aria-label="Teaching access requests" ref={queue} tabIndex={-1}>
        <div className="request-filters" role="group" aria-label="Filter teaching requests">
          {Object.entries(filters).map(([key, label]) => (
            <button key={key} disabled={locked} aria-pressed={filter === key}
              onClick={() => {
                if (filter === key) return
                setFilter(key)
                setOrder(key === 'pending' ? 'oldest' : 'newest')
                resetPage()
              }}>
              {label}<span>{ready ? payload.counts?.[key] : null}</span>
            </button>
          ))}
        </div>
        <div className="request-tools">
          <label>
            <Search size={17} aria-hidden="true" />
            <input type="search" ref={search} value={query} maxLength={160} disabled={locked}
              placeholder="Search requests" aria-label="Search teaching requests"
              onChange={event => { setQuery(event.target.value); resetPage() }} />
          </label>
          <select value={order} disabled={locked} aria-label="Sort by request date"
            onChange={event => { setOrder(event.target.value); resetPage() }}>
            <option value="oldest">Oldest first</option>
            <option value="newest">Newest first</option>
          </select>
          {ready && <span role="status">
            {payload.count > limit && (start + 1) + '–' + end + ' of '}
            {payload.count} {term ? payload.count === 1 ? 'match' : 'matches' : payload.count === 1 ? 'request' : 'requests'}
          </span>}
        </div>
        {ready && payload.results.length > 0 ? (
          <ul>
            {payload.results.map(item => (
              <RequestRow key={item.id} item={item} busyId={busyId} resolve={resolve}
                expanded={expanded === item.id}
                toggle={() => setExpanded(expanded === item.id ? null : item.id)} />
            ))}
          </ul>
        ) : ready ? (
          <div className="request-empty" role="status">
            <p>{term ? 'No matching requests' : filter === 'pending' ? 'No requests awaiting review'
              : filter === 'all' ? 'No teaching requests yet' : 'No ' + filter + ' requests'}</p>
            {term && <button onClick={() => { setQuery(''); resetPage(); search.current.focus() }}>Clear search</button>}
          </div>
        ) : <AdminListState state={state} error={error} onRetry={reload} />}
        {ready && payload.count > limit && (
          <nav aria-label="Request pages" className="request-pages">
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
    </AdminShell>
  )
}

export default function AdminTeachingRequestsPage() {
  const revision = useSyncExternalStore(subscribeToAuthChanges, getAuthRevision, getAuthRevision)
  return <TeachingQueue key={revision} />
}
