import { useEffect, useMemo, useState } from 'react'
import {
  AlertCircle, ArrowRight, Building2, ClipboardCheck, Clock3,
  CreditCard, FileClock, ListFilter, RefreshCw, Search,
  ShieldCheck, Users,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import AdminShell from '../components/AdminShell'
import InstitutionAccessReviewPanel from '../components/InstitutionAccessReviewPanel'
import InstitutionDetailPanel from '../components/InstitutionDetailPanel'
import { getAuthSession, subscribeToAuthChanges } from '../lib/localAuth'
import { institutionReadiness } from '../lib/institutionReadiness'
import {
  fetchAdminInstitutionAccessRequests,
  fetchAdminInstitutions, fetchAdminSubscriptions, updateAdminSubscription,
} from '../lib/adminApi'

const navItems = [
  { id: 'overview', label: 'Overview' },
  { id: 'requests', label: 'Review requests' },
  { id: 'institutions', label: 'Institutions' },
  { id: 'teachers', label: 'Teacher plans' },
]

const surface = 'rounded-2xl border border-line bg-white shadow-panel'
const primary = 'focus-ring inline-flex min-h-10 items-center justify-center rounded-lg bg-brand px-4 text-[12px] font-semibold text-white hover:bg-brand-strong disabled:opacity-60'
const secondary = 'focus-ring inline-flex min-h-10 items-center justify-center rounded-lg border border-line bg-white px-4 text-[12px] font-semibold text-ink hover:bg-subtle disabled:opacity-60'

function displayDate(value) {
  if (!value) return 'No end date'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Invalid date' :
    new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date)
}

function Metric({ label, value, note, icon: Icon, onClick }) {
  return (
    <button type="button" onClick={onClick}
      className={surface + ' group flex min-h-[128px] flex-col items-start p-4 text-left transition-colors hover:border-brand/40 sm:p-5'}>
      <span className="flex w-full items-center justify-between gap-2 text-[12px] font-semibold text-muted">
        {label}<Icon size={18} className="text-brand" aria-hidden="true"/>
      </span>
      <span className="mt-3 text-[28px] font-semibold tracking-tight tabular-nums text-ink">{value}</span>
      <span className="mt-1 flex items-center gap-1.5 text-[11px] text-muted">
        {note}<ArrowRight size={13} className="opacity-50 transition-transform group-hover:translate-x-1"/>
      </span>
    </button>
  )
}

function AccessPill({ health }) {
  const positive = health.accessKind === 'recorded'
  return <span className={'inline-flex shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ' +
    (positive ? 'bg-brand-soft text-brand' : 'bg-amber-50 text-amber-800')}>
    {health.accessLabel}
  </span>
}

function InstitutionRow({ institution, health, selected, onSelect }) {
  return (
    <button type="button" onClick={() => onSelect(institution.id)}
      aria-pressed={selected}
      className={'focus-ring block w-full rounded-xl border p-4 text-left transition-colors ' +
        (selected ? 'border-brand bg-brand-soft/40' : 'border-line bg-white hover:border-brand/40 hover:bg-subtle')}>
      <span className="flex min-w-0 items-start justify-between gap-3">
        <span className="min-w-0">
          <span className="block truncate text-[14px] font-semibold text-ink">{institution.name}</span>
          <span className="mt-1 block truncate text-[11px] text-muted">
            {institution.owner?.name ? 'Owner: ' + institution.owner.name : 'Owner not assigned'}
          </span>
        </span>
        <ArrowRight size={16} className="shrink-0 text-brand" aria-hidden="true"/>
      </span>
      <span className="mt-3 flex flex-wrap items-center gap-2">
        <AccessPill health={health}/>
        <span className="text-[11px] text-muted">
          {health.teacherCount}{health.seatCount ? ' / ' + health.seatCount : ''} teachers
        </span>
      </span>
      {health.problems.length ? (
        <span className="mt-2 block text-[11px] text-amber-800">
          Needs attention: {health.problems.join(' · ')}
        </span>
      ) : null}
    </button>
  )
}

function TeacherPlanEditor({ item, busy, onAction }) {
  const [editing, setEditing] = useState(false)
  const [status, setStatus] = useState(item.status)
  const [end, setEnd] = useState(item.ends_at ? String(item.ends_at).slice(0, 10) : '')
  useEffect(() => {
    setEditing(false)
    setStatus(item.status)
    setEnd(item.ends_at ? String(item.ends_at).slice(0, 10) : '')
  }, [item.id, item.status, item.ends_at])

  function submit(event) {
    event.preventDefault()
    const patch = { status, ends_at: end ? new Date(end + 'T23:59:59').toISOString() : null }
    if (!window.confirm(
      'Update the manually recorded plan for ' + (item.target?.name || item.target?.username) +
      '? This changes the commercial record, not the separate teaching entitlement.'
    )) return
    void onAction(() => updateAdminSubscription(item.id, patch), 'Teacher plan record updated.')
      .then((ok) => { if (ok) setEditing(false) })
  }

  return (
    <article className="rounded-xl border border-line bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-[14px] font-semibold text-ink">
            {item.target?.name || item.target?.username || 'Independent teacher'}
          </h3>
          <p className="mt-1 truncate text-[12px] text-muted">{item.target?.email || ''}</p>
          <p className="mt-2 text-[12px] text-ink">
            {String(item.plan || '').replaceAll('_', ' ')} ·
            <span className="ml-1 font-semibold">{item.status}</span>
          </p>
          <p className="mt-1 text-[11px] text-muted">
            Started {displayDate(item.starts_at)} · Ends {displayDate(item.ends_at)}
          </p>
        </div>
        <button type="button" className={secondary} disabled={busy}
          onClick={() => setEditing((value) => !value)}>
          {editing ? 'Cancel' : 'Manage record'}
        </button>
      </div>
      {editing ? (
        <form className="mt-4 flex flex-wrap items-end gap-3 border-t border-line pt-4" onSubmit={submit}>
          <label className="text-[12px] font-semibold text-ink">Recorded status
            <select className="focus-ring mt-1 block min-h-10 rounded-lg border border-line px-3 text-[13px]"
              value={status} onChange={(event) => setStatus(event.target.value)}>
              {['trialing', 'active', 'paused', 'canceled', 'expired'].map((value) =>
                <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <label className="text-[12px] font-semibold text-ink">Recorded end
            <input type="date" value={end} onChange={(event) => setEnd(event.target.value)}
              className="focus-ring mt-1 block min-h-10 rounded-lg border border-line px-3 text-[13px]"/>
          </label>
          <button type="submit" className={primary} disabled={busy}>Review and save</button>
        </form>
      ) : null}
    </article>
  )
}

export default function AdminSubscriptionsPage() {
  const [operatorId, setOperatorId] = useState(() => getAuthSession()?.userId || '')
  const [section, setSection] = useState('overview')
  const [institutions, setInstitutions] = useState([])
  const [subscriptions, setSubscriptions] = useState([])
  const [selectedId, setSelectedId] = useState('')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [pendingCount, setPendingCount] = useState(null)
  const [queueError, setQueueError] = useState('')
  const [busy, setBusy] = useState(false)
  const [recordsReady, setRecordsReady] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => subscribeToAuthChanges(() => {
    setOperatorId(getAuthSession()?.userId || '')
  }), [])

  async function refresh() {
    const account = operatorId
    if (!account || getAuthSession()?.userId !== account) return
    const [org, sub, requests] = await Promise.allSettled([
      fetchAdminInstitutions(), fetchAdminSubscriptions(),
      fetchAdminInstitutionAccessRequests('pending'),
    ])
    if (getAuthSession()?.userId !== account) return
    if (org.status === 'fulfilled' && sub.status === 'fulfilled') {
      setInstitutions(Array.isArray(org.value.results) ? org.value.results : [])
      setSubscriptions(Array.isArray(sub.value.results) ? sub.value.results : [])
      setRecordsReady(true)
      setError('')
    } else {
      setRecordsReady(false)
      setError(
        [org, sub].filter((result) => result.status === 'rejected')
          .map((result) => result.reason?.message || 'Could not load institution operations.').join(' ')
      )
    }
    if (requests.status === 'fulfilled') {
      setPendingCount(Number(requests.value.count || 0))
      setQueueError('')
    } else {
      setPendingCount(null)
      setQueueError('Review queue unavailable. Verify that the onboarding migration and API are deployed.')
    }
  }

  useEffect(() => {
    let active = true
    setInstitutions([])
    setSubscriptions([])
    setRecordsReady(false)
    setSelectedId('')
    setPendingCount(null)
    setError('')
    setNotice('')
    setQueueError('')
    setLoading(Boolean(operatorId))
    if (operatorId) {
      Promise.allSettled([
        fetchAdminInstitutions(), fetchAdminSubscriptions(),
        fetchAdminInstitutionAccessRequests('pending'),
      ]).then(([org, sub, requests]) => {
        if (!active || getAuthSession()?.userId !== operatorId) return
        if (org.status === 'fulfilled' && sub.status === 'fulfilled') {
          setInstitutions(Array.isArray(org.value.results) ? org.value.results : [])
          setSubscriptions(Array.isArray(sub.value.results) ? sub.value.results : [])
          setRecordsReady(true)
        } else {
          setRecordsReady(false)
          setError('Could not load institution records. Check your session or backend and retry.')
        }
        if (requests.status === 'fulfilled') {
          setPendingCount(Number(requests.value.count || 0))
        } else {
          setQueueError('Review queue unavailable until the new backend and migration are deployed.')
        }
        setLoading(false)
      })
    }
    return () => { active = false }
  }, [operatorId])

  async function runAction(action, success) {
    const account = operatorId
    if (busy || !account || getAuthSession()?.userId !== account) return false
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await action()
      if (getAuthSession()?.userId !== account) return false
      await refresh()
      setNotice(success)
      return true
    } catch (err) {
      if (getAuthSession()?.userId === account) {
        setError(err.message || 'The requested change could not be completed.')
      }
      return false
    } finally {
      if (getAuthSession()?.userId === account) setBusy(false)
    }
  }

  const records = useMemo(() => institutions.map((institution) => ({
    institution, health: institutionReadiness(institution, subscriptions),
  })), [institutions, subscriptions])
  const attention = records.filter((item) => item.health.needsAttention)
  const covered = records.filter((item) => item.health.accessKind === 'recorded')
  const selected = records.find((item) => item.institution.id === selectedId)
  const visible = records.filter((item) => {
    const term = query.trim().toLowerCase()
    const matchesQuery = !term || [
      item.institution.name, item.institution.code,
      item.institution.contact_email, item.institution.owner?.name,
    ].some((value) => String(value || '').toLowerCase().includes(term))
    return matchesQuery && (
      filter === 'all' || (filter === 'attention' && item.health.needsAttention) ||
      (filter === 'covered' && item.health.accessKind === 'recorded')
    )
  })
  const teacherPlans = subscriptions.filter((item) => item.target_type === 'user')

  function showInstitution(id) {
    setSelectedId(id)
    setSection('institutions')
  }

  return (
    <AdminShell
      title="Institution operations"
      description="One place to review access requests, understand each institution's readiness, and manage its owners, plans and teachers."
    >
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-brand">Operations workspace</p>
          <h2 className="mt-1 text-[19px] font-semibold tracking-tight text-ink">Manage institutions with confidence</h2>
          <p className="mt-1 text-[12px] leading-5 text-muted">
            Organization activity, verified ownership and commercial records are separate decisions.
          </p>
        </div>
        <button type="button" className={secondary + ' gap-2'} disabled={busy || loading} onClick={refresh}>
          <RefreshCw size={15}/> Refresh records
        </button>
      </div>

      {error ? <div role="alert" className="mb-4 rounded-xl border border-danger/25 bg-danger-soft p-4 text-[12px] text-danger">
        {error} <button type="button" className="ml-2 font-semibold underline" onClick={refresh}>Retry</button>
      </div> : null}
      {queueError ? <p role="status" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[12px] text-amber-900">{queueError}</p> : null}
      {notice && !error ? <p role="status" className="mb-4 rounded-xl border border-success/20 bg-success-soft px-4 py-3 text-[12px] font-medium text-success-strong">{notice}</p> : null}

      <nav aria-label="Institution operations views" className="mb-6 flex gap-1 overflow-x-auto border-b border-line">
        {navItems.map((item) => (
          <button key={item.id} type="button" aria-current={section === item.id ? 'page' : undefined}
            onClick={() => setSection(item.id)}
            className={'focus-ring flex min-h-12 shrink-0 items-center gap-2 border-b-2 px-4 text-[13px] font-semibold transition-colors ' +
              (section === item.id ? 'border-brand text-brand' : 'border-transparent text-muted hover:text-ink')}>
            {item.label}
            {item.id === 'requests' && pendingCount !== null ? (
              <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[11px] text-brand">{pendingCount}</span>
            ) : null}
          </button>
        ))}
      </nav>

      {loading ? <div role="status" className={surface + ' p-8 text-[13px] text-muted'}>Loading institution records…</div> : null}

      {!loading && recordsReady && section === 'overview' ? (
        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Metric label="Awaiting review" value={pendingCount === null ? '—' : pendingCount}
              note="Open request queue" icon={ClipboardCheck} onClick={() => setSection('requests')}/>
            <Metric label="Institutions" value={records.length}
              note="View institution directory" icon={Building2} onClick={() => setSection('institutions')}/>
            <Metric label="Needs attention" value={attention.length}
              note="Inspect owner or access gaps" icon={AlertCircle} onClick={() => {
                setFilter('attention'); setSection('institutions')
              }}/>
            <Metric label="Recorded access" value={covered.length}
              note="Dated manual grant records" icon={ShieldCheck} onClick={() => {
                setFilter('covered'); setSection('institutions')
              }}/>
          </div>

          <div className="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(300px,0.85fr)]">
            <section className={surface + ' min-w-0 overflow-hidden'} aria-labelledby="attention-heading">
              <div className="border-b border-line px-5 py-4">
                <h3 id="attention-heading" className="text-[16px] font-semibold text-ink">What needs action</h3>
                <p className="mt-1 text-[12px] text-muted">
                  Prioritized from organization, ownership and recorded plan data—not payment or live entitlement checks.
                </p>
              </div>
              {attention.length ? (
                <div className="divide-y divide-line">
                  {attention.slice(0, 6).map(({ institution, health }) => (
                    <button type="button" key={institution.id}
                      onClick={() => showInstitution(institution.id)}
                      className="focus-ring flex w-full items-center justify-between gap-3 px-5 py-4 text-left hover:bg-subtle">
                      <span className="min-w-0">
                        <span className="block truncate text-[13px] font-semibold text-ink">{institution.name}</span>
                        <span className="mt-1 block text-[12px] leading-5 text-amber-800">{health.problems.join(' · ')}</span>
                      </span>
                      <ArrowRight size={17} className="shrink-0 text-brand" />
                    </button>
                  ))}
                  {attention.length > 6 ? (
                    <button type="button" onClick={() => { setFilter('attention'); setSection('institutions') }}
                      className="focus-ring w-full px-5 py-3 text-left text-[12px] font-semibold text-brand hover:bg-subtle">
                      View all {attention.length} institutions needing attention
                    </button>
                  ) : null}
                </div>
              ) : (
                <div className="p-6">
                  <p className="text-[13px] font-semibold text-ink">No flagged records</p>
                  <p className="mt-1 text-[12px] text-muted">
                    This checks recorded ownership and plan dates; it is not a guarantee that every classroom entitlement is enforced.
                  </p>
                </div>
              )}
            </section>

            <section className={surface + ' p-5'} aria-labelledby="workflow-heading">
              <h3 id="workflow-heading" className="text-[16px] font-semibold text-ink">How new institution access works</h3>
              <p className="mt-1 text-[12px] leading-5 text-muted">A single accountable approval path, not two unrelated create forms.</p>
              <ol className="mt-5 space-y-4">
                {[
                  ['Request', 'Representative submits their institution details.'],
                  ['Verify', 'Platform operator verifies the representative independently.'],
                  ['Issue', 'Approval creates owner and dated grant together.'],
                  ['Operate', 'Manage staff, classes and subsequent access records.'],
                ].map(([title, detail], index) => (
                  <li className="flex gap-3" key={title}>
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-soft text-[12px] font-semibold text-brand">
                      {index + 1}
                    </span>
                    <span>
                      <span className="block text-[13px] font-semibold text-ink">{title}</span>
                      <span className="mt-0.5 block text-[12px] leading-5 text-muted">{detail}</span>
                    </span>
                  </li>
                ))}
              </ol>
              <button type="button" onClick={() => setSection('requests')}
                className={primary + ' mt-6 w-full gap-2'}>
                Open review queue <ArrowRight size={15}/>
              </button>
            </section>
          </div>

          <p className="flex items-start gap-2 rounded-xl border border-line bg-white p-4 text-[12px] leading-5 text-[#526077]">
            <FileClock size={17} className="mt-0.5 shrink-0 text-brand"/>
            <span><b>Scope:</b> A recorded active plan is not a verified payment, and Kakshya does not yet enforce expiry across every institution classroom endpoint. Do not treat these summaries as a payment or security compliance report.</span>
          </p>
        </div>
      ) : null}

      {!loading && section === 'requests' ? (
        <InstitutionAccessReviewPanel onProcessed={refresh}/>
      ) : null}

      {!loading && recordsReady && section === 'institutions' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-[17px] font-semibold text-ink">Institution directory</h3>
              <p className="mt-1 text-[12px] text-muted">
                Choose an institution to review its owner, access plan, roster and operating status.
              </p>
            </div>
            <Link className={secondary + ' gap-2'} to="/staff-console-9f3c2a71/subscriptions/legacy">
              Advanced manual tools <ArrowRight size={14}/>
            </Link>
          </div>
          <div className={surface + ' flex flex-wrap items-center gap-3 p-3'}>
            <label className="relative min-w-[210px] flex-1">
              <Search size={16} className="pointer-events-none absolute left-3 top-3 text-muted"/>
              <span className="sr-only">Search institutions</span>
              <input type="search" value={query} onChange={(event) => setQuery(event.target.value)}
                className="focus-ring min-h-10 w-full rounded-lg border border-line bg-white pl-9 pr-3 text-[13px]"
                placeholder="Search name, code, email or owner"/>
            </label>
            <div className="flex flex-wrap gap-1.5" aria-label="Filter institution records">
              {[
                ['all', 'All'],
                ['attention', 'Needs attention'],
                ['covered', 'Grant recorded'],
              ].map(([value, label]) => (
                <button key={value} type="button" aria-pressed={filter === value}
                  onClick={() => setFilter(value)}
                  className={'focus-ring min-h-9 rounded-lg px-3 text-[12px] font-semibold ' +
                    (filter === value ? 'bg-brand-soft text-brand' : 'text-muted hover:bg-subtle')}>
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(290px,0.9fr)_minmax(0,1.45fr)]">
            <section className="min-w-0 space-y-2" aria-label="Institution results">
              <p className="mb-2 text-[11px] text-muted">{visible.length} {visible.length === 1 ? 'institution' : 'institutions'} found</p>
              {visible.map(({ institution, health }) => (
                <InstitutionRow key={institution.id} institution={institution} health={health}
                  selected={selectedId === institution.id} onSelect={showInstitution}/>
              ))}
              {!visible.length ? (
                <div className={surface + ' p-6'}>
                  <ListFilter size={22} className="text-brand"/>
                  <h4 className="mt-3 text-[14px] font-semibold text-ink">No matching institutions</h4>
                  <p className="mt-1 text-[12px] leading-5 text-muted">
                    Adjust your search or filter. New institutions begin in the Review requests section.
                  </p>
                  <button type="button" className={secondary + ' mt-4'}
                    onClick={() => { setQuery(''); setFilter('all') }}>Clear filters</button>
                </div>
              ) : null}
            </section>
            {selected ? (
              <InstitutionDetailPanel key={selected.institution.id}
                institution={selected.institution} subscriptions={subscriptions}
                busy={busy} onAction={runAction}/>
            ) : (
              <div className={surface + ' p-7'}>
                <Building2 size={30} className="text-brand"/>
                <h3 className="mt-4 text-[17px] font-semibold text-ink">Select an institution</h3>
                <p className="mt-2 max-w-[460px] text-[13px] leading-6 text-muted">
                  Its owner, recorded subscription, teacher capacity and operating status
                  will appear here. Actions are shown only within that institution's context.
                </p>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {!loading && recordsReady && section === 'teachers' ? (
        <section aria-labelledby="teacher-plans-title" className="space-y-4">
          <div>
            <h3 id="teacher-plans-title" className="text-[17px] font-semibold text-ink">Independent teacher plans</h3>
            <p className="mt-1 text-[12px] leading-5 text-muted">
              Individual subscriptions are managed separately from institutions.
              Teaching permission is still controlled independently through Accounts.
            </p>
          </div>
          {teacherPlans.length ? (
            <div className="grid gap-3 lg:grid-cols-2">
              {teacherPlans.map((item) =>
                <TeacherPlanEditor key={item.id} item={item} busy={busy} onAction={runAction}/>)}
            </div>
          ) : (
            <div className={surface + ' p-7'}>
              <CreditCard size={26} className="text-brand"/>
              <h4 className="mt-3 text-[14px] font-semibold text-ink">No independent teacher plans</h4>
              <p className="mt-1 text-[12px] text-muted">
                Manually issued individual plans, when present, appear here.
              </p>
            </div>
          )}
        </section>
      ) : null}

      <footer className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 text-[11px] text-muted">
        <span>Operator-only administration · Recorded grants do not process payments</span>
        <Link className="focus-ring font-semibold text-brand hover:underline"
          to="/staff-console-9f3c2a71/subscriptions/legacy">
          Legacy manual tools
        </Link>
      </footer>
    </AdminShell>
  )
}
