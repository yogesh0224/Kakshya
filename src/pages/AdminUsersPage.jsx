import { useRef, useState, useSyncExternalStore } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, RefreshCw, Search, UserPlus } from 'lucide-react'
import { Link } from 'react-router-dom'
import FeedbackToast from '../components/FeedbackToast'
import { confirmAction } from '../lib/feedback.js'
import AdminShell from '../components/AdminShell'
import AdminListState from '../components/AdminListState'
import { useAdminDirectory } from '../lib/useAdminDirectory'
import { getAuthSession, getAuthRevision, subscribeToAuthChanges } from '../lib/localAuth'
import { fetchAdminUsers, updateAdminUser } from '../lib/adminApi'
import '../styles/TeachingRequests.css'
import '../styles/AdminAccounts.css'

const filters = { all: 'All', active: 'Active', inactive: 'Inactive', staff: 'Staff' }
const format = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'Asia/Kathmandu' })
function date(value) {
  return value && Number.isFinite(Date.parse(value)) ? format.format(new Date(value)) : '—'
}

function AccountRow({ user, expanded, toggle, busyId, patchUser }) {
  const locked = Boolean(busyId)
  const panel = 'account-' + user.id
  const name = user.name || user.username || user.email
  const canChangeStatus = !user.is_staff && user.id !== getAuthSession()?.userId
  return (
    <li className="request-row">
      <button className="request-summary" aria-expanded={expanded} aria-controls={panel} onClick={toggle} disabled={locked}>
        <span>
          <strong>{name}</strong>{user.is_staff && <span className="account-staff">Staff</span>}
          <small>{user.email || '@' + user.username}</small>
        </span>
        <span className="account-access"><small>Teaching</small>{user.teaching_enabled ? 'Enabled' : 'Disabled'}</span>
        <span className="account-login"><small>Last login</small>{user.last_login ? date(user.last_login) : 'Never'}</span>
        <span className="request-status" data-active={user.is_active}>{user.is_active ? 'Active' : 'Inactive'}</span>
        <ChevronDown size={17} aria-hidden="true" />
      </button>
      <section id={panel} hidden={!expanded} aria-label={'Account details for ' + name}>
        {expanded && <div className="request-details">
          <dl>
            <div><dt>Username</dt><dd>{user.username}</dd></div>
            <div><dt>Joined</dt><dd>{date(user.date_joined)}</dd></div>
            <div><dt>Classes created</dt><dd>{user.created_class_count}</dd></div>
            <div><dt>Teaching in</dt><dd>{user.teaching_class_count}</dd></div>
            <div><dt>Learning in</dt><dd>{user.learning_class_count}</dd></div>
          </dl>
          <div className="account-actions">
            <Link to={'/staff-console-9f3c2a71/users/' + user.id}>Manage account</Link>
            {busyId === user.id && <span role="status">Saving…</span>}
            <button disabled={locked} onClick={() => patchUser(user, { teaching_enabled: !user.teaching_enabled })}>
              {user.teaching_enabled ? 'Disable teaching' : 'Enable teaching'}
            </button>
            {canChangeStatus && <button disabled={locked} data-danger={user.is_active}
              onClick={() => patchUser(user, { is_active: !user.is_active })}>
              {user.is_active ? 'Deactivate' : 'Reactivate'}
            </button>}
          </div>
        </div>}
      </section>
    </li>
  )
}

function AccountDirectory() {
  const [filter, setFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [teaching, setTeaching] = useState('all')
  const [order, setOrder] = useState('newest')
  const [page, setPage] = useState(1)
  const [expanded, setExpanded] = useState(null)
  const [actionError, setActionError] = useState('')
  const [success, setSuccess] = useState('')
  const [busyId, setBusyId] = useState('')
  const queue = useRef(null)
  const term = query.trim()
  const { payload, state, error, reload } = useAdminDirectory({
    queryKey: JSON.stringify([filter, term, teaching, order, page]),
    delayMs: term ? 180 : 0,
    fetchRecords: () => fetchAdminUsers({ status: filter, query: term, teaching, order, page, limit: 20 }),
  })
  const ready = state === 'ready'
  const locked = Boolean(busyId)
  const current = payload.page || 1
  const limit = payload.limit || 200
  const start = (current - 1) * limit
  const end = start + payload.results.length
  const filtered = Boolean(term) || teaching !== 'all'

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

  async function patchUser(user, patch) {
    if (locked) return
    const revision = getAuthRevision()
    const identity = (user.name || user.username) + ' (' + (user.email || '@' + user.username) + ')'
    const message = patch.is_active === false ? 'Deactivate ' + identity + '? They will lose access to Kakshya and their institution teaching PINs will be revoked.'
      : patch.is_active === true ? 'Reactivate ' + identity + '?'
      : patch.teaching_enabled ? 'Enable teaching access for ' + identity + '?'
      : 'Disable teaching access for ' + identity + '? Institution teaching PINs will be revoked.'
    if (!await confirmAction(message) || revision !== getAuthRevision() || !queue.current) return
    setBusyId(user.id)
    setActionError('')
    setSuccess('')
    try {
      const updated = await updateAdminUser(user.id, patch)
      if (revision !== getAuthRevision()) return
      setSuccess('Account access change saved for ' + (updated.name || updated.username || user.email) + '.')
      queue.current?.focus({ preventScroll: true })
      reload()
    } catch (err) {
      setActionError(err.message || 'Could not update this account.')
    } finally {
      setBusyId('')
    }
  }

  return (
    <AdminShell title="Accounts" actions={
      <div className="ops-refresh account-header">
        <button disabled={!ready || locked} onClick={() => { setActionError(''); reload() }}>
          <RefreshCw size={15} aria-hidden="true" /> Refresh
        </button>
        <Link to="/staff-console-9f3c2a71/users/new"><UserPlus size={16} aria-hidden="true" />Create account</Link>
      </div>
    }>
      {actionError && <FeedbackToast message={actionError} tone="error" onDismiss={() => setActionError('')} />}
      {success && <FeedbackToast message={success} tone="success" onDismiss={() => setSuccess('')} />}
      <section className="requests account-directory" aria-label="Account directory" tabIndex={-1} ref={queue}>
        <div className="request-filters" role="group" aria-label="Filter accounts">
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
              aria-label="Search accounts" placeholder="Search accounts"
              onChange={event => { setQuery(event.target.value); resetPage() }} />
          </label>
          <select aria-label="Filter by teaching" disabled={locked} value={teaching}
            onChange={event => { setTeaching(event.target.value); resetPage() }}>
            <option value="all">All teaching access</option>
            <option value="enabled">Teaching enabled</option>
            <option value="disabled">Teaching disabled</option>
          </select>
          <select aria-label="Sort accounts" disabled={locked} value={order}
            onChange={event => { setOrder(event.target.value); resetPage() }}>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="login">Latest login</option>
            <option value="username">Username A–Z</option>
          </select>
          {ready && <span role="status">
            {payload.count > limit && (start + 1) + '–' + end + ' of '}
            {payload.count} {payload.count === 1 ? 'account' : 'accounts'}
          </span>}
        </div>
        {ready && payload.results.length > 0 ? (
          <ul>
            {payload.results.map(item => (
              <AccountRow key={item.id} user={item} busyId={busyId} patchUser={patchUser}
                expanded={expanded === item.id} toggle={() => setExpanded(expanded === item.id ? null : item.id)} />
            ))}
          </ul>
        ) : ready ? (
          <div className="request-empty" role="status">
            <p>{filtered ? 'No matching accounts' : 'No accounts in this view'}</p>
            {(filtered || filter !== 'all') && <button onClick={() => {
              setQuery(''); setTeaching('all'); setFilter('all'); resetPage()
            }}>Clear filters</button>}
          </div>
        ) : <AdminListState state={state} error={error} onRetry={reload} />}
        {ready && payload.count > limit && (
          <nav aria-label="Account pages" className="request-pages">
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

export default function AdminUsersPage() {
  const revision = useSyncExternalStore(subscribeToAuthChanges, getAuthRevision, getAuthRevision)
  return <AccountDirectory key={revision} />
}
