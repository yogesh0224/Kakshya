import { useEffect, useState, useSyncExternalStore } from 'react'
import { ChevronRight, RefreshCw } from 'lucide-react'
import { Link } from 'react-router-dom'
import AdminShell from '../components/AdminShell'
import { fetchAdminOverview, formatAdminBytes } from '../lib/adminApi'
import { getAuthRevision, subscribeToAuthChanges } from '../lib/localAuth'

const root = '/staff-console-9f3c2a71'
const zone = 'Asia/Kathmandu'
function classPath(item) {
  return item.organization_id ? root + '/subscriptions?org=' + item.organization_id : root + '/classes?tutor=' + item.tutor_id
}

const series = { sessions: 'Sessions started', accounts: 'New accounts', classes: 'New classes' }
const number = value => value == null ? '—' : value.toLocaleString()
function timestamp(value, clockOnly = false) {
  if (!value || !Number.isFinite(Date.parse(value))) return '—'
  return new Date(value).toLocaleString('en-GB', {
    timeZone: zone, dateStyle: clockOnly ? undefined : 'medium', timeStyle: 'short',
  })
}

function elapsed(start, now) {
  const minutes = Math.floor((Date.parse(now) - Date.parse(start)) / 60000)
  if (!Number.isFinite(minutes) || minutes < 0) return '—'
  if (minutes < 60) return minutes + ' min'
  if (minutes < 1440) return Math.floor(minutes / 60) + 'h ' + minutes % 60 + 'm'
  return Math.floor(minutes / 1440) + 'd ' + Math.floor(minutes / 60) % 24 + 'h'
}

function Metric({ label, value, detail, to }) {
  const Tag = to ? Link : 'div'
  return <Tag to={to} className="ops-metric">
    <span>{label}{to && <ChevronRight size={15} aria-hidden="true" />}</span>
    <strong>{number(value)}</strong>
    <small>{detail}</small>
  </Tag>
}

function Activity({ days }) {
  const [key, setKey] = useState('sessions')
  const max = Math.max(1, ...days.map(day => day[key]))
  const total = days.reduce((sum, day) => sum + day[key], 0)
  return <section className="ops-panel ops-activity">
    <header>
      <h2>Last 7 days</h2>
      <select aria-label="Activity metric" value={key} onChange={event => setKey(event.target.value)}>
        {Object.entries(series).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select>
    </header>
    <p role="status"><strong>{number(total)}</strong> {series[key].toLowerCase()}</p>
    <ol aria-label={series[key] + ' by day, Nepal time'}>
      {days.map(day => {
        const date = new Date(day.date + 'T12:00:00')
        const label = date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
        return <li key={day.date} title={label + ' · ' + number(day[key])}>
          <span>{number(day[key])}</span>
          <div aria-hidden="true"><i style={{ transform: 'scaleY(' + day[key] / max + ')' }} /></div>
          <time dateTime={day.date}>{label}</time>
        </li>
      })}
    </ol>
  </section>
}

function Queue({ to, label, value, state }) {
  return <Link className="ops-queue" to={to} state={state}>
    {label}<strong className={value > 0 ? 'ops-due' : ''}>{number(value)}</strong>
    <ChevronRight size={16} aria-hidden="true" />
  </Link>
}

function Overview({ data, received }) {
  const { totals: t } = data
  const now = data.as_of || received
  const [list, setList] = useState('accounts')
  const accounts = list === 'accounts'
  return <div className="ops">
    <section className="ops-metrics" aria-label="Platform totals">
      <Metric label="Accounts" value={t.users} detail={number(t.active_users) + ' active'} to={root + '/users'} />
      <Metric label="Institutions" value={t.institutions} detail="Institution records" to="/staff-console-9f3c2a71/subscriptions" />
      <Metric label="Classes" value={t.classrooms} detail={number(t.active_studentships) + ' student memberships'} />
      <Metric label="Open sessions" value={t.active_sessions}
        detail={t.open_over_day == null ? 'Reported by server' : number(t.open_over_day) + ' open for 24h+'} />
    </section>
    <div className="ops-grid">
      {data.activity?.length > 0 && <Activity days={data.activity} />}
      <section aria-label="Platform priorities" className="ops-panel ops-priorities">
        <header><h2>Review queues</h2></header>
        <Queue label="Teaching requests" value={t.pending_teaching_requests} to="/staff-console-9f3c2a71/teaching" />
        <Queue label="Institution requests" value={t.pending_institution_requests}
          to="/staff-console-9f3c2a71/subscriptions" state={{ reviewRequests: true }} />
        <Queue label="Open support cases" value={t.open_support_cases} to="/staff-console-9f3c2a71/support" />
      </section>
    </div>
    {data.active_sessions.length > 0 && (
      <section className="ops-panel">
        <header>
          <h2>Open sessions</h2>
          <span>{t.active_sessions > data.active_sessions.length
            ? data.as_of ? '10 oldest of ' + number(t.active_sessions) : '10 of ' + number(t.active_sessions)
            : 'Nepal time'}</span>
        </header>
        <ul>{data.active_sessions.map(session => (
          <li key={session.id}>
            <Link className="ops-record" to={classPath(session)} state={{ classCode: session.class_code || session.classroom_name }}>
              <div><strong>{session.classroom_name}</strong><small>{session.started_by?.name} · {session.mode}</small></div>
              <span>Started {timestamp(session.started_at)}</span>
              <strong className={Date.parse(now) - Date.parse(session.started_at) >= 86400000 ? 'ops-due' : ''}>
                {elapsed(session.started_at, now)}
              </strong>
              <ChevronRight size={16} aria-hidden="true" />
            </Link>
          </li>
        ))}</ul>
      </section>
    )}
    <section className="ops-panel">
      <header>
        <div className="ops-switch" role="group" aria-label="Recent additions">
          <button aria-pressed={accounts} onClick={() => setList('accounts')}>Recent accounts</button>
          <button aria-pressed={!accounts} onClick={() => setList('classes')}>Recent classes</button>
        </div>
        <Link to={root + (accounts ? '/users' : '/classes')}>{accounts ? 'View all accounts' : 'Independent tutors'}</Link>
      </header>
      <ul key={list} className="ops-recent">
        {accounts ? data.recent_users.map(user => (
          <li key={user.id}><Link className="ops-record" to={root + '/users/' + user.id}>
            <div><strong>{user.name || user.username}</strong><small>{user.email}</small></div>
            <span>Joined {timestamp(user.date_joined)}</span>
            <span>{!user.is_active ? 'Inactive' : user.teaching_enabled ? 'Teaching enabled' : 'Active'}</span>
            <ChevronRight size={16} aria-hidden="true" />
          </Link></li>
        )) : data.recent_classes.length > 0 && data.recent_classes.map(item => (
          <li key={item.id}><Link className="ops-record" to={classPath(item)} state={{ classCode: item.class_code || item.name }}>
            <div><strong>{item.name}</strong><small>{[item.created_by?.name, item.subject, item.institution].filter(Boolean).join(' · ')}</small></div>
            <span>Created {timestamp(item.created_at)}</span>
            <span>{number(item.student_count)} students · {number(item.resource_count)} resources</span>
            <ChevronRight size={16} aria-hidden="true" />
          </Link></li>
        ))}
      </ul>
      {!(accounts ? data.recent_users : data.recent_classes).length && <p className="ops-message">No recent {list}</p>}
    </section>
    <details className="ops-panel">
      <summary>More platform statistics</summary>
      <div className="ops-metrics">
        <Metric label="Teaching access" value={t.teaching_enabled} detail={number(t.staff_users) + ' platform operators'} />
        <Metric label="Resources" value={t.resources} detail={number(t.library_assets) + ' library assets'} />
        <Metric label="Class Memories" value={t.class_memories} detail="Saved lessons" />
        <Metric label="Stored files" value={formatAdminBytes(t.asset_bytes)} detail="Resource storage" />
      </div>
      <Link className="ops-queue" to={root + '/audit'}>Audit log<strong>{number(t.audit_events)}</strong><ChevronRight size={16} /></Link>
    </details>
  </div>
}

function Dashboard() {
  const [snapshot, setSnapshot] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    fetchAdminOverview().then(data => {
      if (active) setSnapshot({ data, received: new Date().toISOString() })
    }).catch(err => {
      if (active) setError(err.message || 'Could not load the overview.')
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [revision])

  const refresh = <div className="ops-refresh">
    {snapshot && <span role="status">Updated {timestamp(snapshot.data.as_of || snapshot.received)} · Nepal time</span>}
    <button disabled={loading} onClick={() => setRevision(v => v + 1)}>
      <RefreshCw size={15} aria-hidden="true" />{loading ? 'Updating…' : error ? 'Retry' : 'Refresh'}
    </button>
  </div>
  return <AdminShell title="Platform overview" actions={refresh}>
    {error && <p role="alert" className="ops-message text-danger">{error}{snapshot && ' Showing the last successful update.'}</p>}
    {!snapshot && loading && <p role="status" className="ops-message">Loading platform activity…</p>}
    {snapshot && <Overview {...snapshot} />}
  </AdminShell>
}

export default function AdminOverviewPage() {
  const revision = useSyncExternalStore(subscribeToAuthChanges, getAuthRevision, getAuthRevision)
  return <Dashboard key={revision} />
}
