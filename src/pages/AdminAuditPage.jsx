import { useRef, useState, useSyncExternalStore } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, RefreshCw, Search } from 'lucide-react'
import AdminShell from '../components/AdminShell'
import { useAdminDirectory } from '../lib/useAdminDirectory'
import { getAuthRevision, subscribeToAuthChanges } from '../lib/localAuth'
import { fetchAdminAudit } from '../lib/adminApi'
import '../styles/TeachingRequests.css'
import '../styles/AdminAudit.css'

const day = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'Asia/Kathmandu' })
const time = new Intl.DateTimeFormat('en-GB', { timeStyle: 'medium', timeZone: 'Asia/Kathmandu' })
const periods = { all: 'All time', today: 'Today', week: 'Last 7 days', month: 'Last 30 days' }
const days = { all: 'all', today: '1', week: '7', month: '30' }
const fields = {
  is_active: 'Account active', teaching_enabled: 'Teaching access', active: 'Active',
  status: 'Status', plan: 'Plan', teacher_seats: 'Teacher seats', operational_status: 'Class status',
}

function label(value) {
  const text = String(value || '').replace(/[._]/g, ' ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function display(value) {
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  return typeof value === 'string' || typeof value === 'number' ? label(value) : '—'
}

function Changes({ data }) {
  // Only show known operational fields. Other metadata can contain private notes.
  return Object.entries(fields).map(([key, name]) => {
    const change = data?.changes?.[key] || (key === 'operational_status' ? data : null)
    const before = change?.from ?? data?.before?.[key]
    const after = change?.to ?? data?.after?.[key]
    if (before === undefined || after === undefined || before === after) return null
    return <div key={key}><dt>{name}</dt><dd>{display(before)} → {display(after)}</dd></div>
  })
}

function AuditRow({ event, expanded, toggle }) {
  const panel = 'event-' + event.id
  const stamp = Date.parse(event.created_at)
  return (
    <li className="request-row">
      <button className="request-summary" aria-expanded={expanded} aria-controls={panel} onClick={toggle}>
        <span><strong>{event.summary || label(event.action)}</strong><small>{label(event.action)}</small></span>
        <span>{event.actor.name || event.actor.email}
          {event.actor.name && <small>{event.actor.email}</small>}
        </span>
        <time dateTime={event.created_at}>
          {Number.isFinite(stamp) ? <>{day.format(stamp)}<small>{time.format(stamp)}</small></> : '—'}
        </time>
        <ChevronDown size={17} aria-hidden="true" />
      </button>
      <div id={panel} hidden={!expanded}>
        {expanded && <div className="request-details">
          <dl>
            <Changes data={event.metadata} />
            <div><dt>Target</dt><dd>{label(event.target_type)}</dd></div>
            <div><dt>Action</dt><dd>{event.action}</dd></div>
            {event.target_id && <div className="audit-id"><dt>Target ID</dt><dd>{event.target_id}</dd></div>}
            <div className="audit-id"><dt>Event ID</dt><dd>{event.id}</dd></div>
          </dl>
        </div>}
      </div>
    </li>
  )
}

function AuditLog() {
  const [query, setQuery] = useState('')
  const [action, setAction] = useState('')
  const [actions, setActions] = useState([])
  const [period, setPeriod] = useState('all')
  const [page, setPage] = useState(1)
  const [expanded, setExpanded] = useState(null)
  const log = useRef(null)
  const term = query.trim()
  const { payload, state, error, reload } = useAdminDirectory({
    queryKey: JSON.stringify([term, action, period, page]),
    delayMs: term ? 180 : 0,
    fetchRecords: () => fetchAdminAudit({ query: term, action, period: days[period], page, limit: 25 }),
    onPayload: result => setActions(result.actions || []),
  })
  const loading = state === 'loading'
  const current = payload.page || 1
  const limit = payload.limit || 300
  const pages = Math.ceil(payload.count / limit)
  const start = (current - 1) * limit
  const filtered = Boolean(term || action || period !== 'all')

  function changePage(next = 1) {
    setExpanded(null)
    setPage(next)
  }

  function navigate(next) {
    changePage(next)
    log.current.focus({ preventScroll: true })
    log.current.scrollIntoView({ block: 'start' })
  }

  function clear() {
    setQuery('')
    setPeriod('all')
    setAction('')
    changePage()
  }

  return (
    <AdminShell title="Audit log" actions={
      <div className="ops-refresh">
        <span>Nepal time</span>
        <button disabled={loading} onClick={reload}><RefreshCw size={15} aria-hidden="true" /> Refresh</button>
      </div>
    }>
      <section className="requests audit-log" aria-label="Audit history" ref={log} tabIndex={-1}>
        <div className="request-filters" role="group" aria-label="Event period">
          {Object.entries(periods).map(([key, title]) => (
            <button key={key} aria-pressed={period === key} onClick={() => { setPeriod(key); changePage() }}>
              {title}
            </button>
          ))}
        </div>
        <div className="request-tools">
          <label>
            <Search size={17} aria-hidden="true" />
            <input type="search" aria-label="Search audit log by operator, action, target or ID" placeholder="Search events or IDs"
              value={query} onChange={e => { setQuery(e.target.value); changePage() }} />
          </label>
          <select aria-label="Filter by action" value={action} onChange={e => { setAction(e.target.value); changePage() }}>
            <option value="">All actions</option>
            {actions.map(value => <option key={value} value={value}>{label(value)}</option>)}
          </select>
          {filtered && <button className="audit-clear" onClick={clear}>Clear filters</button>}
          {state === 'ready' && <span role="status">
            {pages > 1 && (start + 1) + '–' + (start + payload.results.length) + ' of '}
            {payload.count} {payload.count === 1 ? 'event' : 'events'}
          </span>}
        </div>
        {loading ? (
          <p className="request-empty" role="status">Loading audit events…</p>
        ) : error ? (
          <div role="alert" className="request-empty">
            <p>Could not verify the audit log. {error}</p>
            <button onClick={reload}>Retry audit log</button>
          </div>
        ) : payload.results.length ? (
          <ul>
            {payload.results.map(event => (
              <AuditRow key={event.id} event={event} expanded={expanded === event.id}
                toggle={() => setExpanded(expanded === event.id ? null : event.id)} />
            ))}
          </ul>
        ) : (
          <p className="request-empty" role="status">{filtered ? 'No matching events' : 'No audit events yet'}</p>
        )}
        {pages > 1 && <nav className="request-pages" aria-label="Audit pages">
          <button disabled={current === 1} onClick={() => navigate(current - 1)}><ChevronLeft size={16} /> Previous</button>
          <span>{current} / {pages}</span>
          <button disabled={current === pages} onClick={() => navigate(current + 1)}>Next <ChevronRight size={16} /></button>
        </nav>}
      </section>
    </AdminShell>
  )
}

export default function AdminAuditPage() {
  const revision = useSyncExternalStore(subscribeToAuthChanges, getAuthRevision, getAuthRevision)
  return <AuditLog key={revision} />
}
