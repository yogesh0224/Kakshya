import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, RefreshCw, Search } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import AdminShell from './AdminShell'
import AdminListState from './AdminListState'
import FeedbackToast from './FeedbackToast'
import { fetchAdminTutor, createAdminSubscription, updateAdminSubscription } from '../lib/adminApi'
import { useAdminDirectory } from '../lib/useAdminDirectory'
import { getAuthRevision } from '../lib/localAuth'
import { confirmAction } from '../lib/feedback'
import { adminDate, adminDay, endOfAdminDay } from '../lib/adminDates'
import '../styles/AdminInstitutions.css'
import '../styles/TutorDetail.css'

const sections = ['Overview', 'Classes', 'Students', 'Subscriptions']
const plans = { teacher_monthly: 'Monthly', teacher_annual: 'Annual', pilot: 'Pilot' }
const account = id => '/staff-console-9f3c2a71/users/' + id
const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'Asia/Kathmandu' })
function planStatus(item) {
  if (!['active', 'trialing'].includes(item.status)) return item.status
  if (Date.parse(item.starts_at) > Date.now()) return 'scheduled'
  if (item.ends_at && Date.parse(item.ends_at) <= Date.now()) return 'term ended'
  return item.status
}

function Overview({ info, open }) {
  const peak = Math.max(1, ...info.week.map(day => day.sessions))
  const total = info.week.reduce((sum, day) => sum + day.sessions, 0)
  const plan = info.plan
  return <>
    <div className="institution-metrics">
      {[['Classes', info.classes, 'Classes'], ['Active students', info.students, 'Students'],
        ['Enrollments', info.enrollments, 'Students'], ['Live now', info.live, 'Classes', 'live']]
        .map(([label, value, target, status]) => <button key={label} onClick={() => open(target, { status })}>
          {label}<strong>{value}</strong>
        </button>)}
    </div>
    <div className="institution-columns">
      <section className="institution-box">
        <h2>Sessions started · Last 7 days</h2>
        <p>{total} {total === 1 ? 'session' : 'sessions'} · Nepal time</p>
        <ol className="tutor-week">{info.week.map(day => <li key={day.date} title={adminDate(day.date)}>
          {day.sessions}
          <span><i style={{ height: 100 * day.sessions / peak + '%' }} /></span>
          {weekday.format(new Date(day.date))}
        </li>)}</ol>
      </section>
      <section className="institution-box">
        <h2>Class status</h2>
        {['active', 'suspended', 'archived'].map(status => <button key={status} onClick={() => open('Classes', { status })}>
          {status[0].toUpperCase() + status.slice(1)} <strong>{info[status]}</strong>
        </button>)}
      </section>
    </div>
    <section className="institution-box">
      <h2>{info.current_count ? 'Current subscription' : 'Latest subscription'}</h2>
      <p>{plan ? (plans[plan.plan] || plan.plan) + ' · ' + planStatus(plan) + ' · ' + adminDate(plan.starts_at) + ' – ' + adminDate(plan.ends_at) : 'No plan recorded'}</p>
      {info.current_count > 1 && <p className="institution-warning">{info.current_count} overlapping plans</p>}
      <button onClick={() => open('Subscriptions')}>Manage subscriptions <ChevronRight size={16} /></button>
    </section>
  </>
}

function PlanEditor({ info, record, cancel, saved, busy, setBusy }) {
  const [plan, setPlan] = useState(record?.plan || 'teacher_monthly')
  const [status, setStatus] = useState(record?.status || 'active')
  const [end, setEnd] = useState(adminDay(record?.ends_at))
  const [error, setError] = useState('')
  const form = useRef(null)
  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const revision = getAuthRevision()
    const values = { plan, status }
    if (!record || end !== adminDay(record.ends_at)) values.ends_at = endOfAdminDay(end)
    const summary = (record ? 'Update' : 'Create') + ' the ' + (plans[plan] || plan) + ' plan for ' +
      info.name + ' (' + info.contact + ')? Status ' + status + ', ' + (end ? 'ends ' + end + ' in Nepal' : 'no end date') +
      '. This records terms only. No payment or teaching permission changes.'
    if (!await confirmAction(summary) || !form.current || revision !== getAuthRevision()) return
    setBusy(true)
    try {
      if (record) await updateAdminSubscription(record.id, values)
      else await createAdminSubscription({ ...values, target_type: 'user', target_id: info.id })
      if (form.current) saved()
    } catch (err) {
      setError(err.message || 'Plan not saved.')
    } finally {
      setBusy(false)
    }
  }
  return <form ref={form} className="tutor-editor" onSubmit={submit}>
    <h2>{record ? 'Edit plan · Started ' + adminDate(record.starts_at) : 'New plan · Starts today'}</h2>
    <label>Plan<select value={plan} onChange={e => setPlan(e.target.value)} disabled={busy}>
      {record && !plans[record.plan] && <option value={record.plan}>{record.plan}</option>}
      {Object.entries(plans).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select></label>
    <label>Status<select value={status} onChange={e => setStatus(e.target.value)} disabled={busy}>
      {['active', 'trialing', 'paused', 'expired', 'canceled'].map(value => <option key={value} value={value}>{value}</option>)}
    </select></label>
    <label>End date (Nepal time)<input type="date" min={adminDay(record?.starts_at || new Date().toISOString())}
      value={end} disabled={busy} onChange={e => setEnd(e.target.value)} /></label>
    <button type="button" disabled={busy} onClick={cancel}>Cancel</button>
    <button className="tutor-primary" disabled={busy}>{busy ? 'Saving…' : 'Review plan'}</button>
    {error && <FeedbackToast tone="error" message={error} onDismiss={() => setError('')} />}
  </form>
}

function Records({ info, students, open, version, saved, busy, setBusy }) {
  const [q, search] = useState('')
  const [status, filter] = useState('active')
  const [page, go] = useState(1)
  const [editing, edit] = useState(null)
  const section = students ? 'students' : 'plans'
  const list = useRef(null)
  const { payload, state, error, reload } = useAdminDirectory({
    queryKey: [info.id, section, q, status, page, version],
    delayMs: q ? 180 : 0,
    fetchRecords: () => fetchAdminTutor(info.id, { section, page, q, status }),
  })
  const pages = Math.ceil(payload.count / payload.limit)
  function change(next) {
    go(next)
    list.current.focus({ preventScroll: true })
    list.current.scrollIntoView({ block: 'start' })
  }
  return <>
    {!students && <div className="institution-add">
      <span>{info.current_count ? info.current_count + ' current ' + (info.current_count === 1 ? 'plan' : 'plans') : 'No current plan'}</span>
      {!info.staff && !editing && !info.current_count && state === 'ready' &&
        <button className="tutor-primary" onClick={() => edit('new')}>New plan</button>}
    </div>}
    {editing && <PlanEditor info={info} record={editing === 'new' ? null : editing}
      busy={busy} setBusy={setBusy} cancel={() => edit(null)} saved={() => { edit(null); go(1); saved() }} />}
    <section className="requests institution-roster tutor-records" ref={list} tabIndex={-1} aria-label={section}>
      {students && <div className="request-tools">
        <label><Search size={16} aria-hidden="true" />
          <input type="search" aria-label="Search students" placeholder="Name, username or email" maxLength={150}
            value={q} onChange={e => { search(e.target.value); go(1) }} /></label>
        <select aria-label="Enrollment status" value={status} onChange={e => { filter(e.target.value); go(1) }}>
          <option value="active">Active enrollments</option><option value="paused">Paused enrollments</option>
          <option value="pending">Pending enrollments</option>
        </select>
        {state === 'ready' && <span role="status">{payload.count} {payload.count === 1 ? 'student' : 'students'}</span>}
      </div>}
      {state === 'ready' && payload.results.length ? <>
        <ul>{payload.results.map(item => students ? <li key={item.id}>
          <div><Link to={account(item.id)}>{item.name}</Link><small>{item.contact}{!item.enabled && ' · Account disabled'}</small></div>
          <small>First joined {adminDate(item.joined)}</small>
          <button onClick={() => open('Classes', { person: item, enrollment: status })}>
            {item.classes} {item.classes === 1 ? 'class' : 'classes'} <ChevronRight size={14} /></button>
        </li> : <li key={item.id}>
          <div><strong>{plans[item.plan] || item.plan}</strong><small>{adminDate(item.starts_at)} – {adminDate(item.ends_at)}</small></div>
          <span>{planStatus(item)}</span>
          <button disabled={Boolean(editing)} onClick={() => { edit(item); list.current.scrollIntoView({ block: 'center' }) }}>Edit plan</button>
        </li>)}</ul>
        {pages > 1 && <nav className="request-pages" aria-label={section + ' pages'}>
          <button disabled={editing !== null || payload.page <= 1} onClick={() => change(payload.page - 1)}>Previous</button>
          <span>{payload.page} / {pages}</span>
          <button disabled={editing !== null || payload.page >= pages} onClick={() => change(payload.page + 1)}>Next</button>
        </nav>}
      </> : <AdminListState state={state === 'ready' ? 'empty' : state} error={error} onRetry={reload}
        filtered={Boolean(q)} emptyTitle={students ? 'No ' + status + ' enrollments' : 'No plans recorded'}
        onClear={() => { search(''); go(1) }} />}
    </section>
  </>
}

export default function TutorDetail({ tutor, back, ClassDirectory }) {
  const { state } = useLocation()
  const [view, select] = useState(state?.showPlans ? 'Subscriptions' : state?.classFilter || state?.classCode ? 'Classes' : 'Overview')
  const [scope, setScope] = useState({ status: state?.classFilter, query: state?.classCode })
  const [version, setVersion] = useState(0)
  const [info, setInfo] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const refresh = () => setVersion(value => value + 1)
  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    fetchAdminTutor(tutor).then(data => {
      if (!active) return
      if (data.id !== tutor || !Array.isArray(data.week)) throw new Error('Tutor unavailable.')
      setInfo(data)
    }).catch(err => {
      if (active) { setInfo(null); setError(err.message) }
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [version, tutor])
  function open(next, filter = {}) {
    setScope(filter)
    select(next)
    const button = document.getElementById('tutor-' + next)
    button?.focus({ preventScroll: true })
    button?.scrollIntoView({ block: 'nearest' })
  }
  return <AdminShell title={info?.name || 'Independent tutor'} actions={<div className="ops-refresh">
    {info && <Link className="portfolio-back" to={account(info.id)}>Manage account</Link>}
    <button disabled={busy || loading} onClick={refresh}><RefreshCw size={15} /> Refresh</button>
  </div>}>
    <Link className="portfolio-back" to={back}><ChevronLeft size={16} /> Independent Tutors</Link>
    {notice && <FeedbackToast message={notice} tone="success" onDismiss={() => setNotice('')} />}
    {info ? <div className="institution-detail tutor-detail">
      <div className="institution-meta"><strong data-active={info.enabled}>{info.enabled ? 'Teaching enabled' : 'Independent teaching off'}</strong>{info.contact}</div>
      <div className="institution-tabs" role="group" aria-label="Tutor sections">
        {sections.map(tab => <button id={'tutor-' + tab} key={tab} disabled={busy} aria-pressed={view === tab}
          onClick={() => open(tab)}>{tab}</button>)}
      </div>
      <div className="institution-pane" key={view}>
        {view === 'Overview' ? <Overview info={info} open={open} /> : view === 'Classes' ? <>
          {scope.person && <div className="institution-add"><strong>{scope.person.name} · {scope.enrollment} enrollments</strong>
            <button onClick={() => open('Classes')}>All classes</button></div>}
          <ClassDirectory embedded key={JSON.stringify(scope)} tutor={tutor} student={scope.person?.id}
            enrollment={scope.enrollment} initialFilter={scope.status || 'all'} initialQuery={scope.query || ''}
            revision={version} onChanged={refresh} />
        </> : <Records info={info} students={view === 'Students'} open={open} version={version}
          busy={busy} setBusy={setBusy} saved={() => { setNotice('Subscription saved.'); refresh() }} />}
      </div>
    </div> : <AdminListState state={error ? 'error' : 'loading'} error={error} onRetry={refresh} />}
  </AdminShell>
}
