import { useEffect, useState, useSyncExternalStore } from 'react'
import { ChevronRight, RefreshCw } from 'lucide-react'
import { Link } from 'react-router-dom'
import AdminShell from '../components/AdminShell'
import { fetchAdminOverview, formatAdminBytes } from '../lib/adminApi'
import { getAuthRevision, subscribeToAuthChanges } from '../lib/localAuth'

import '../styles/AdminOverview.css'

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
      <h2>Platform activity · Last 7 days</h2>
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

const groups = [
  { key: 'tutors', label: 'Independent Tutors', path: root + '/classes' },
  { key: 'institutions', label: 'Institutions', path: root + '/subscriptions' },
]

function Portfolio({ group, data }) {
  const { key, label, path } = group
  return <section aria-label={label} className={'ops-panel portfolio-summary ' + key}>
    <header>
      <h2><Link to={path}><i aria-hidden="true" />{label}<ChevronRight size={16} /></Link></h2>
      <strong>{number(data.providers)}</strong>
    </header>
    <dl>
      <div><dt>Classes</dt><dd>{number(data.classes)}</dd></div>
      <div><dt>Students</dt><dd>{number(data.students)}</dd></div>
      <div><dt>Enrollments</dt><dd>{number(data.enrollments)}</dd></div>
    </dl>
    <div className="scope-links">
      <Link to={path + '?focus=live&sort=live'}>Live now <b>{number(data.live)}</b></Link>
      <Link to={path + '?focus=suspended'}>Suspended classes <b>{number(data.suspended)}</b></Link>
    </div>
    <div className="scope-terms">
      <span>With a current plan <b>{number(data.current)}</b></span>
      <Link to={path + '?focus=expiring'} className={data.expiring ? 'due' : ''}>
        Expiring within 30 days <b>{number(data.expiring)}</b> <ChevronRight size={14} />
      </Link>
    </div>
  </section>
}

function Comparison({ portfolios, days }) {
  const [metric, setMetric] = useState('sessions')
  const [selected, setSelected] = useState(6)
  const maximum = Math.max(1, ...groups.flatMap(({ key }) => portfolios[key].days.map(day => day[metric])))
  const date = index => new Date(days[index].date + 'T12:00:00Z')
    .toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: zone })
  return <section className="ops-panel comparison">
    <header>
      <h2>Last 7 days</h2>
      <select aria-label="Compare activity" value={metric} onChange={e => setMetric(e.target.value)}>
        <option value="sessions">Sessions started</option>
        <option value="classes">New classes</option>
      </select>
    </header>
    <div className="comparison-totals">
      {groups.map(({ key, label }) => {
        const total = portfolios[key].days.reduce((sum, day) => sum + day[metric], 0)
        const previous = portfolios[key].previous[metric]
        const change = total - previous
        return <div key={key} className={key}>
          <span><i aria-hidden="true" />{label}</span>
          <strong>{number(total)}</strong>
          <small>{change === 0 ? 'No change' : (change > 0 ? '+' : '') + number(change)} vs last week</small>
        </div>
      })}
    </div>
    <div className="comparison-bars" role="group" aria-label={series[metric] + ' by day, Nepal time'}>
      {days.map((day, index) => <button key={day.date} aria-pressed={selected === index}
        aria-label={date(index) + ', ' + groups.map(g => g.label + ' ' + portfolios[g.key].days[index][metric]).join(', ')}
        onClick={() => setSelected(index)} onFocus={() => setSelected(index)}>
        <span aria-hidden="true">{groups.map(({ key }) =>
          <i key={key} className={key} style={{ transform: 'scaleY(' + portfolios[key].days[index][metric] / maximum + ')' }} />
        )}</span>
        <time dateTime={day.date}>{date(index)}</time>
      </button>)}
    </div>
    <div className="comparison-readout" role="status">
      <strong>{date(selected)}</strong>
      {groups.map(({ key, label }) => <span className={key} key={key}><i aria-hidden="true" />{label}
        <b>{number(portfolios[key].days[selected][metric])}</b></span>)}
    </div>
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
    {data.portfolios && <div className="portfolio-pair">
      {groups.map(group => <Portfolio key={group.key} group={group} data={data.portfolios[group.key]} />)}
    </div>}
    <div className="ops-grid">
      {data.portfolios ? <Comparison portfolios={data.portfolios} days={data.activity} /> :
        data.activity?.length > 0 && <Activity days={data.activity} />}
      <section aria-label="Platform priorities" className="ops-panel ops-priorities">
        <header><h2>Review queues</h2></header>
        <Queue label="Teaching requests" value={t.pending_teaching_requests} to="/staff-console-9f3c2a71/teaching" />
        <Queue label="Institution requests" value={t.pending_institution_requests}
          to="/staff-console-9f3c2a71/subscriptions" state={{ reviewRequests: true }} />
        <Queue label="Open support cases" value={t.open_support_cases} to="/staff-console-9f3c2a71/support" />
      </section>
    </div>
    <section className="ops-metrics" aria-label="Platform totals">
      <Metric label="Accounts" value={t.users} detail={number(t.active_users) + ' active'} to={root + '/users'} />
      {t.unique_students == null
        ? <Metric label="Institutions" value={t.institutions} detail="Institution records" to="/staff-console-9f3c2a71/subscriptions" />
        : <Metric label="Unique students" value={t.unique_students} detail="Across both groups" />}
      <Metric label="Classes" value={t.classrooms} detail={number(t.active_studentships) + ' active enrollments'} />
      <Metric label="Open sessions" value={t.active_sessions}
        detail={t.open_over_day == null ? 'Reported by server' : number(t.open_over_day) + ' open for 24h+'} />
    </section>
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
              <div><strong>{session.classroom_name}</strong><small>{session.started_by?.name} · {session.organization_id ? 'Institution' : 'Independent tutor'} · {session.mode}</small></div>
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
        {accounts && <Link to={root + '/users'}>View all accounts</Link>}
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
            <div><strong>{item.name}</strong><small>{[item.created_by?.name, item.subject, item.organization_id ? item.institution || 'Institution' : 'Independent tutor'].filter(Boolean).join(' · ')}</small></div>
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
      {data.portfolios && <Activity days={data.activity} />}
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
