import { useRef, useState, useSyncExternalStore } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, RefreshCw, Search } from 'lucide-react'
import { Link } from 'react-router-dom'
import FeedbackToast from '../components/FeedbackToast'
import { confirmAction } from '../lib/feedback.js'
import AdminShell from '../components/AdminShell'
import AdminListState from '../components/AdminListState'
import { useAdminDirectory } from '../lib/useAdminDirectory'
import { getAuthRevision, subscribeToAuthChanges } from '../lib/localAuth'
import { fetchAdminSupportCases, updateAdminSupportCase } from '../lib/adminApi'
import '../styles/TeachingRequests.css'
import '../styles/SupportCases.css'

const filters = { active: 'Active', open: 'Open', in_progress: 'In progress', resolved: 'Resolved', all: 'All' }
const format = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kathmandu',
})
function date(value) {
  return value && Number.isFinite(Date.parse(value)) ? format.format(new Date(value)) : '—'
}

function CaseRow({ item, expanded, toggle, busyId, note, changeNote, updateCase, order }) {
  const resolved = item.status === 'resolved'
  const busy = Boolean(busyId)
  const reporter = item.created_by
  const panel = 'case-' + item.id
  const updated = order === 'updated'
  return (
    <li className="request-row">
      <button className="request-summary" aria-expanded={expanded} aria-controls={panel} onClick={toggle} disabled={busy}>
        <span>
          <strong>{item.subject}</strong>
          <small>{reporter.name || reporter.email} · <span className="case-category">{item.category}</span></small>
          {note !== undefined && !resolved && <small className="case-draft">Unsaved draft</small>}
        </span>
        <span className="case-owner"><small>Owner</small>{item.assigned_to?.name || 'Unassigned'}</span>
        <span className="request-date">
          <small>{updated ? 'Updated' : 'Opened'}</small>{date(updated ? item.updated_at : item.created_at)}
        </span>
        <span className="request-status" data-status={item.status}>{filters[item.status]}</span>
        <ChevronDown size={17} aria-hidden="true" />
      </button>
      <section id={panel} hidden={!expanded} aria-label={'Case details for ' + item.subject}>
        {expanded && <div className="request-details case-details">
          <div>
            <h2>Reported issue</h2>
            <p className="case-body">{item.message}</p>
            <dl>
              <div><dt>Reported by</dt><dd>
                <Link to={'/staff-console-9f3c2a71/users/' + reporter.id}>{reporter.email || reporter.name}</Link>
              </dd></div>
              {item.classroom && <div><dt>Class</dt><dd>{item.classroom.name}</dd></div>}
              <div><dt>{updated ? 'Opened' : 'Last updated'}</dt>
                <dd>{date(updated ? item.created_at : item.updated_at)}</dd>
              </div>
              {item.resolved_at && <div><dt>Resolved</dt><dd>{date(item.resolved_at)}</dd></div>}
            </dl>
          </div>
          <div>
            {resolved ? (
              <>
                <h2>Resolution sent to user</h2>
                <p className="case-body">{item.resolution_note || 'No resolution recorded'}</p>
                {note !== undefined && <details><summary>Unsaved draft</summary><p className="case-body">{note}</p></details>}
              </>
            ) : (
              <>
                {item.resolution_note && <details>
                  <summary>Previous resolution</summary>
                  <p className="case-body">{item.resolution_note}</p>
                </details>}
                <label className="case-editor">
                  Resolution note
                  <textarea rows={4} maxLength={5000} value={note ?? ''} disabled={busy}
                    placeholder="Visible to the user when resolved"
                    onChange={event => changeNote(event.target.value)} />
                </label>
              </>
            )}
            <div className="request-actions case-actions">
              {busyId === item.id && <span role="status">Saving…</span>}
              {resolved ? (
                <button disabled={busy} onClick={() => updateCase(item, 'open')}>Reopen case</button>
              ) : (
                <>
                  {item.status === 'open' && (
                    <button disabled={busy} onClick={() => updateCase(item, 'in_progress')}>Take case</button>
                  )}
                  <button className="case-resolve" disabled={busy || !note?.trim()}
                    onClick={() => updateCase(item, 'resolved')}>Resolve case</button>
                </>
              )}
            </div>
          </div>
        </div>}
      </section>
    </li>
  )
}

function SupportQueue() {
  const [filter, setFilter] = useState('active')
  const [query, setQuery] = useState('')
  const [owner, setOwner] = useState('all')
  const [order, setOrder] = useState('oldest')
  const [page, setPage] = useState(1)
  const [expanded, setExpanded] = useState(null)
  const [notes, setNotes] = useState({})
  const [actionError, setActionError] = useState('')
  const [success, setSuccess] = useState('')
  const [busyId, setBusyId] = useState('')
  const queue = useRef(null)
  const term = query.trim()
  const { payload, state, error, reload } = useAdminDirectory({
    queryKey: JSON.stringify([filter, term, owner, order, page]),
    delayMs: term ? 180 : 0,
    fetchRecords: () => fetchAdminSupportCases({ status: filter, query: term, owner, order, page, limit: 20 }),
  })
  const ready = state === 'ready'
  const locked = Boolean(busyId)
  const current = payload.page || 1
  const limit = payload.limit || 200
  const start = (current - 1) * limit
  const end = start + payload.results.length
  const filtered = Boolean(term) || owner !== 'all'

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

  function changeNote(id, value) {
    setNotes((current) => {
      const next = { ...current }
      if (value) next[id] = value
      else delete next[id]
      return next
    })
    setActionError('')
  }

  async function updateCase(item, status) {
    if (locked) return
    const revision = getAuthRevision()
    const resolving = status === 'resolved'
    if (resolving && !notes[item.id]?.trim()) return
    if (resolving && !await confirmAction('Mark this support case resolved? ' +
      (item.created_by.email || item.created_by.name) + ' will see your resolution note for “' + item.subject + '”.')) return
    if (status === 'open' && !await confirmAction('Reopen “' + item.subject + '” and return it to the unassigned queue?')) return
    if (revision !== getAuthRevision() || !queue.current) return
    setBusyId(item.id)
    setActionError('')
    setSuccess('')
    try {
      // Taking or reopening a case must never publish the operator’s draft.
      await updateAdminSupportCase(item.id, {
        status, expected_updated_at: item.updated_at,
        ...(resolving ? { resolution_note: notes[item.id].trim() } : {}),
      })
      if (revision !== getAuthRevision()) return
      if (resolving) changeNote(item.id, '')
      setSuccess(resolving ? 'Case resolved.' : status === 'open' ? 'Case reopened.' : 'Case assigned to you.')
      if (status !== 'in_progress') setExpanded(null)
      queue.current?.focus({ preventScroll: true })
      reload()
    } catch (err) {
      setActionError(err.message || 'Could not update this case.')
    } finally {
      setBusyId('')
    }
  }

  return (
    <AdminShell title="Support cases" actions={
      <div className="ops-refresh">
        <span>Nepal time</span>
        <button disabled={!ready || locked} onClick={() => { setActionError(''); reload() }}>
          <RefreshCw size={15} aria-hidden="true" /> Refresh
        </button>
      </div>
    }>
      {actionError && <FeedbackToast message={actionError} tone="error" onDismiss={() => setActionError('')} />}
      {success && <FeedbackToast message={success} tone="success" onDismiss={() => setSuccess('')} />}
      <section className="requests support-queue" aria-label="Support queue" tabIndex={-1} ref={queue}>
        <div className="request-filters" role="group" aria-label="Filter support cases">
          {Object.entries(filters).map(([key, label]) => (
            <button key={key} disabled={locked} aria-pressed={filter === key}
              onClick={() => {
                if (key === filter) return
                setFilter(key)
                if (key === 'resolved' || key === 'all') setOrder('updated')
                else setOrder('oldest')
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
              aria-label="Search support cases" placeholder="Search cases, people or classes"
              onChange={event => { setQuery(event.target.value); resetPage() }} />
          </label>
          <select aria-label="Filter by owner" disabled={locked} value={owner}
            onChange={event => { setOwner(event.target.value); resetPage() }}>
            <option value="all">All owners</option>
            <option value="mine">Assigned to me</option>
            <option value="unassigned">Unassigned</option>
          </select>
          <select aria-label="Sort support cases" disabled={locked} value={order}
            onChange={event => { setOrder(event.target.value); resetPage() }}>
            <option value="oldest">Oldest first</option>
            <option value="newest">Newest first</option>
            <option value="updated">Recently updated</option>
          </select>
          {ready && <span role="status">
            {payload.count > limit && (start + 1) + '–' + end + ' of '}
            {payload.count} {payload.count === 1 ? 'case' : 'cases'}
          </span>}
        </div>
        {ready && payload.results.length > 0 ? (
          <ul>
            {payload.results.map(item => (
              <CaseRow key={item.id} item={item} busyId={busyId} note={notes[item.id]}
                changeNote={value => changeNote(item.id, value)} updateCase={updateCase} order={order}
                expanded={expanded === item.id} toggle={() => setExpanded(expanded === item.id ? null : item.id)} />
            ))}
          </ul>
        ) : ready ? (
          <div className="request-empty" role="status">
            <p>{filtered ? 'No matching cases' : filter === 'active' ? 'No active cases' : 'No cases in this view'}</p>
            {filtered && <button onClick={() => { setQuery(''); setOwner('all'); resetPage() }}>Clear filters</button>}
          </div>
        ) : <AdminListState state={state} error={error} onRetry={reload} />}
        {ready && payload.count > limit && (
          <nav aria-label="Support case pages" className="request-pages">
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

export default function AdminSupportCasesPage() {
  const revision = useSyncExternalStore(subscribeToAuthChanges, getAuthRevision, getAuthRevision)
  return <SupportQueue key={revision} />
}
