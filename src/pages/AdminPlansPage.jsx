import { useRef, useState, useSyncExternalStore } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ChevronDown, ChevronRight, Plus, RefreshCw, Search } from 'lucide-react'
import AdminShell from '../components/AdminShell'
import AdminListState from '../components/AdminListState'
import FeedbackToast from '../components/FeedbackToast'
import { fetchPlanDirectory, fetchAdminClasses, updateAdminSubscription } from '../lib/adminApi'
import { adminDate, adminDay, endOfAdminDay } from '../lib/adminDates'
import { useAdminDirectory } from '../lib/useAdminDirectory'
import { confirmAction } from '../lib/feedback'
import { getAuthRevision, subscribeToAuthChanges } from '../lib/localAuth'
import '../styles/TeachingRequests.css'
import '../styles/AdminPlans.css'

const root = '/staff-console-9f3c2a71'
const names = { pilot: 'Pilot', teacher_monthly: 'Monthly', teacher_annual: 'Annual', institution: 'Institution' }
const statuses = { active: 'Active', trialing: 'Trial', paused: 'Paused', expired: 'Expired', canceled: 'Canceled' }
const metrics = { all: 'All plans', current: 'Current', expiring: 'Ending within 30 days', paused: 'Paused' }
const filters = { ...metrics, trial: 'Current trials', scheduled: 'Scheduled', expired: 'Expired', canceled: 'Canceled' }
const profile = (org, id) => root + (org ? '/subscriptions?manage=' : '/classes?tutor=') + id
const title = target => target.name || target.username || target.email
function effective(item, now) {
  if (!['active', 'trialing'].includes(item.status)) return statuses[item.status]
  if (Date.parse(item.starts_at) > now) return 'Scheduled'
  if (Date.parse(item.ends_at) <= now) return 'Term ended'
  return statuses[item.status]
}

function EditTerms({ item, busy, save, cancel }) {
  const org = item.target_type === 'institution'
  const [status, setStatus] = useState(item.status)
  const [end, setEnd] = useState(adminDay(item.ends_at))
  const [seats, setSeats] = useState(String(item.teacher_seats))
  const patch = {}
  const changes = []
  if (item.status !== status) {
    patch.status = status
    changes.push(statuses[item.status] + ' → ' + statuses[status])
  }
  if (end !== adminDay(item.ends_at)) {
    patch.ends_at = endOfAdminDay(end)
    changes.push(adminDate(item.ends_at) + ' → ' + adminDate(patch.ends_at))
  }
  if (org && Number(seats) !== item.teacher_seats) {
    patch.teacher_seats = Number(seats)
    changes.push(item.teacher_seats + ' → ' + seats + ' teacher seats')
  }
  return <form className="terms-form" onSubmit={event => {
    event.preventDefault()
    if (changes.length) save(item, patch, changes)
  }}>
    <label>Record status
      <select value={status} onChange={e => setStatus(e.target.value)} disabled={busy}>
        {Object.entries(statuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
    </label>
    <label>End date · Nepal time
      <input type="date" min={adminDay(item.starts_at)} value={end} disabled={busy} onChange={e => setEnd(e.target.value)} />
    </label>
    {org && <label>Teacher seats · {item.used} in use
      <input required type="number" min={Math.max(item.used, 1)} max="500" value={seats} disabled={busy} onChange={e => setSeats(e.target.value)} />
    </label>}
    <div>
      <button type="button" disabled={busy} onClick={cancel}>Cancel</button>
      <button className="plan-primary" disabled={busy || !changes.length}>{busy ? 'Saving…' : 'Review changes'}</button>
    </div>
  </form>
}

function PlanRow({ item, now, expanded, toggle, busy, save }) {
  const org = item.target_type === 'institution'
  const label = effective(item, now)
  const near = ['Active', 'Trial'].includes(label) && Date.parse(item.ends_at) <= now + 30 * 86400000
  const detail = 'terms-' + item.id
  return <li className="plan-row">
    <button className="plan-summary" aria-expanded={expanded} aria-controls={detail} disabled={busy} onClick={toggle}>
      <span><strong>{title(item.target)}</strong><small>{item.target.code || item.target.email || item.target.username}</small></span>
      <span>{names[item.plan] || item.plan}
        {org && <small className={item.used >= item.teacher_seats ? 'plan-warning' : ''}>{item.used} / {item.teacher_seats} seats</small>}
      </span>
      <span><b data-state={label}>{label}</b>{item.overlap && <small className="plan-warning">Overlapping plans</small>}</span>
      <span className={near ? 'plan-warning' : ''}>{item.ends_at ? 'Ends ' + adminDate(item.ends_at) : 'No end date'}
        <small>{label === 'Scheduled' ? 'Starts' : 'Started'} {adminDate(item.starts_at)}</small>
      </span>
      <ChevronDown size={16} aria-hidden="true" />
    </button>
    <div hidden={!expanded} id={detail}>
      {expanded && <section className="terms-panel" aria-label={'Manage plan for ' + title(item.target)}>
        <header><Link to={profile(org, item.target.id)} state={{ showPlans: true }}>Plan history <ChevronRight size={15} /></Link>
          <small>Updated {adminDate(item.updated_at)}</small></header>
        <EditTerms item={item} busy={busy} save={save} cancel={toggle} />
      </section>}
    </div>
  </li>
}

function Register() {
  const [params, update] = useSearchParams()
  const org = params.get('group') === 'institutions'
  const group = org ? 'institutions' : 'tutors'
  const choosing = params.has('new')
  const q = params.get('q') || ''
  const plan = params.get('plan') || ''
  const focus = params.get('focus') || 'all'
  const order = params.get('order') || (focus === 'expiring' ? 'expiry' : 'updated')
  const page = Number(params.get('page')) || 1
  const [expanded, expand] = useState(null)
  const [busy, lock] = useState(false)
  const [notice, notify] = useState(null)
  const list = useRef(null)
  const { state, payload, error, reload } = useAdminDirectory({
    queryKey: [group, choosing, q, plan, focus, order, page],
    delayMs: q.trim() ? 180 : 0,
    fetchRecords: async () => {
      if (choosing) return fetchAdminClasses({ directory: group, query: q, page, limit: 20 })
      const data = await fetchPlanDirectory({ target_type: org ? 'institution' : 'user', q, plan, focus, order, page })
      if (!data.counts || !data.as_of) throw new Error('Could not verify subscription totals.')
      return data
    },
  })
  const ready = state === 'ready'
  const pages = Math.ceil(payload.count / payload.limit)
  function change(key, value) {
    expand(null)
    const next = new URLSearchParams(params)
    next.delete('page')
    if (key === 'focus') next.delete('order')
    if (value) next.set(key, value)
    else next.delete(key)
    update(next, { replace: true })
    if (key === 'page') {
      list.current.focus({ preventScroll: true })
      list.current.scrollIntoView({ block: 'start' })
    }
  }
  function switchView(next, create = false) {
    expand(null)
    update({ group: next, ...(create && { new: '1' }) })
  }
  async function save(item, patch, changes) {
    if (busy) return
    const revision = getAuthRevision()
    const message = 'Save changes to the ' + names[item.plan] + ' plan for ' + title(item.target) +
      ' (' + (item.target.code || item.target.email || item.target.username) + ')? ' +
      changes.join(' · ') + '. This updates the record without processing a payment.'
    if (!await confirmAction(message) || !list.current || revision !== getAuthRevision()) return
    lock(true)
    notify(null)
    try {
      await updateAdminSubscription(item.id, { ...patch, expected_updated_at: item.updated_at })
      if (!list.current || revision !== getAuthRevision()) return
      notify({ message: 'Plan updated for ' + title(item.target), tone: 'success' })
      expand(null)
      list.current.focus({ preventScroll: true })
      reload()
    } catch (err) {
      notify({ message: err.message || 'Could not save plan.', tone: 'error' })
    } finally {
      lock(false)
    }
  }
  return <AdminShell title={choosing ? 'New subscription' : 'Subscriptions'} actions={<div className="ops-refresh">
    <button disabled={busy || state === 'loading'} onClick={() => { expand(null); reload() }}><RefreshCw size={15} /> Refresh</button>
    <button className="plan-primary" disabled={busy} onClick={() => switchView(group, !choosing)}>
      {!choosing && <Plus size={16} />}{choosing ? 'Back to plans' : 'New subscription'}
    </button>
  </div>}>
    {notice && <FeedbackToast {...notice} onDismiss={() => notify(null)} />}
    <div className="plan-register">
      <div className="request-filters" role="group" aria-label="Subscription group">
        {['tutors', 'institutions'].map(key => <button key={key} disabled={busy} aria-pressed={group === key}
          onClick={() => { if (key !== group) switchView(key, choosing) }}>{key === 'tutors' ? 'Independent Tutors' : 'Institutions'}</button>)}
      </div>
      {!choosing && <div className="plan-totals" role="group" aria-label="Filter plan records">
        {Object.entries(metrics).map(([key, label]) => <button key={key} disabled={busy} aria-pressed={focus === key}
          onClick={() => change('focus', key)}>{label}<strong>{ready ? payload.counts[key].toLocaleString() : '—'}</strong></button>)}
      </div>}
      <section className="requests" ref={list} tabIndex={-1} aria-label={choosing ? 'Choose a provider' : 'Subscription records'}>
        {choosing && <h2>{org ? 'Choose an institution' : 'Choose a tutor'}</h2>}
        <div className="request-tools">
          <label><Search size={17} aria-hidden="true" />
            <input type="search" maxLength={160} value={q} disabled={busy} aria-label={org ? 'Search institutions' : 'Search tutors'}
              placeholder={org ? 'Institution, code or email' : 'Name, username or email'} onChange={e => change('q', e.target.value)} /></label>
          {!choosing && <>
            <select aria-label="Plan status" value={focus} disabled={busy} onChange={e => change('focus', e.target.value)}>
              {Object.entries(filters).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
            <select aria-label="Plan type" value={plan} disabled={busy} onChange={e => change('plan', e.target.value)}>
              <option value="">All types</option>
              {Object.entries(names).filter(([key]) => key === 'pilot' || (key === 'institution') === org)
                .map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
            <select aria-label="Sort plans" value={order} disabled={busy} onChange={e => change('order', e.target.value)}>
              <option value="updated">Last updated</option><option value="expiry">Earliest end date</option><option value="newest">Latest start date</option>
            </select>
          </>}
          {ready && <span role="status">{payload.count} {payload.count === 1 ? 'result' : 'results'}</span>}
        </div>
        {ready && payload.results.length ? <>
          <ul>{payload.results.map(item => choosing ?
            <li key={item.id}><Link className="plan-choice" to={profile(org, item.id)} state={{ showPlans: true }}>
              <strong>{item.name}</strong><small>{item.code || item.contact}</small><ChevronRight size={16} /></Link></li> :
            <PlanRow key={item.id} item={item} now={Date.parse(payload.as_of)} busy={busy} expanded={expanded === item.id}
              toggle={() => expand(expanded === item.id ? null : item.id)} save={save} />)}</ul>
          {pages > 1 && <nav className="request-pages" aria-label="Subscription pages">
            <button disabled={busy || payload.page === 1} onClick={() => change('page', payload.page - 1)}>Previous</button>
            <span>{payload.page} / {pages}</span>
            <button disabled={busy || payload.page === pages} onClick={() => change('page', payload.page + 1)}>Next</button>
          </nav>}
        </> : <AdminListState state={ready ? 'empty' : state} error={error} onRetry={reload} filtered={!!(q || plan || focus !== 'all')}
          onClear={() => switchView(group, choosing)} emptyTitle={choosing ? 'No providers yet' : 'No plans recorded'} />}
      </section>
    </div>
  </AdminShell>
}

export default function AdminPlansPage() {
  const revision = useSyncExternalStore(subscribeToAuthChanges, getAuthRevision, getAuthRevision)
  return <Register key={revision} />
}
