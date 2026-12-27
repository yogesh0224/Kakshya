import FeedbackToast from '../components/FeedbackToast'
import { confirmAction } from '../lib/feedback.js'
import { useEffect, useMemo, useState, useRef, useSyncExternalStore } from 'react'
import { Plus, RefreshCw, Search } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import AdminShell from '../components/AdminShell'
import InstitutionAccessReviewPanel from '../components/InstitutionAccessReviewPanel'
import InstitutionDetailPanel from '../components/InstitutionDetailPanel'
import { getAuthRevision, getAuthSession, subscribeToAuthChanges } from '../lib/localAuth'
import { indexLatestInstitutionGrants, institutionReadinessFromGrant } from '../lib/institutionReadiness'
import {
  fetchAdminInstitutionAccessRequests, fetchAdminInstitutions,
  fetchAdminSubscriptions, updateAdminSubscription,
} from '../lib/adminApi'

import AdminInstitutionPicker from '../components/AdminInstitutionPicker'
import '../styles/TeachingRequests.css'
import '../styles/AdminInstitutions.css'

const actionButton = 'focus-ring inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-brand px-4 text-[14px] font-semibold text-white hover:bg-brand-strong disabled:opacity-50'
const quietButton = 'focus-ring inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-line bg-white px-3 text-[14px] font-semibold text-ink hover:bg-subtle disabled:opacity-50'

function shortDate(value) {
  if (!value) return 'No end date'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Date needs review' :
    new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date)
}

function TeacherPlanRow({ item, busy, onAction }) {
  const [editing, setEditing] = useState(false)
  const [status, setStatus] = useState(item.status)
  const [end, setEnd] = useState(item.ends_at ? String(item.ends_at).slice(0, 10) : '')
  useEffect(() => {
    setEditing(false)
    setStatus(item.status)
    setEnd(item.ends_at ? String(item.ends_at).slice(0, 10) : '')
  }, [item.id, item.status, item.ends_at])

  async function save(event) {
    event.preventDefault()
    const patch = { status, ...(end !== (item.ends_at || '').slice(0, 10) && { ends_at: end ? new Date(end + 'T23:59:59').toISOString() : null }) }
    if (!await confirmAction('Save this teacher plan record? This does not change teaching permissions.')) return
    void onAction(() => updateAdminSubscription(item.id, patch), 'Teacher plan updated.')
      .then((ok) => { if (ok) setEditing(false) })
  }
  return (
    <article className="rounded-xl border border-line bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-[14px] font-semibold text-ink">{item.target?.name || item.target?.username || 'Teacher'}</h3>
          <p className="mt-1 text-[14px] text-muted">
            {String(item.plan || '').replaceAll('_', ' ')} · {item.status} · {item.ends_at ? 'Ends ' + shortDate(item.ends_at) : 'No end date'}
          </p>
        </div>
        <button type="button" className={quietButton} aria-expanded={editing} onClick={() => {
          setStatus(item.status)
          setEnd(item.ends_at ? String(item.ends_at).slice(0, 10) : '')
          setEditing(!editing)
        }} disabled={busy}>
          {editing ? 'Cancel' : 'Edit plan'}
        </button>
      </div>
      {editing ? (
        <form onSubmit={save} className="mt-4 flex flex-wrap items-end gap-3 border-t border-line pt-4">
          <label className="text-[14px] font-semibold text-ink">Status
            <select className="focus-ring mt-1 block min-h-10 rounded-lg border border-line px-3"
              value={status} onChange={(e) => setStatus(e.target.value)}>
              {['trialing', 'active', 'paused', 'canceled', 'expired'].map((v) => <option value={v} key={v}>{v}</option>)}
            </select>
          </label>
          <label className="text-[14px] font-semibold text-ink">End date
            <input className="focus-ring mt-1 block min-h-10 rounded-lg border border-line px-3"
              type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
          </label>
          <button type="submit" className={actionButton} disabled={busy}>Save changes</button>
        </form>
      ) : null}
    </article>
  )
}

export default function AdminSubscriptionsPage() {
  const revision = useSyncExternalStore(subscribeToAuthChanges, getAuthRevision, getAuthRevision)
  return <InstitutionConsole key={revision} />
}

function InstitutionConsole() {
  const operatorId = getAuthSession()?.userId
  const generation = useRef(0)
  const [partial, setPartial] = useState(false)
  const [planQuery, setPlanQuery] = useState('')
  const [sort, setSort] = useState('name')
  const [reviewBusy, setReviewBusy] = useState(false)
  const { state: routeState } = useLocation()
  const [view, setView] = useState(() => routeState?.reviewRequests ? 'requests' : 'institutions')
  const [institutions, setInstitutions] = useState([])
  const [subscriptions, setSubscriptions] = useState([])
  const [selectedId, setSelectedId] = useState('')
  const [query, setQuery] = useState('')
  const [attentionOnly, setAttentionOnly] = useState(false)
  const [showOnboardingGuide, setShowOnboardingGuide] = useState(false)
  const [linkCopied, setLinkCopied] = useState(false)
  const [pendingCount, setPendingCount] = useState(null)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [recordsReady, setRecordsReady] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function refresh() {
    if (!operatorId || getAuthSession()?.userId !== operatorId) return
    const token = ++generation.current
    setLoading(true)
    setError('')
    const [org, plans, queue] = await Promise.allSettled([
      fetchAdminInstitutions(), fetchAdminSubscriptions(),
      fetchAdminInstitutionAccessRequests('pending'),
    ])
    if (token !== generation.current || getAuthSession()?.userId !== operatorId) return
    setLoading(false)
    if (Array.isArray(org.value?.results) && Array.isArray(plans.value?.results)) {
      const schools = org.value.results
      const grants = plans.value.results
      setPartial(org.value.count > schools.length || plans.value.count > grants.length)
      setInstitutions(schools)
      // An active grant can be older than the most recent subscription batch.
      const known = new Set(grants.map(item => item.id))
      setSubscriptions(grants.concat(schools.map(item => item.current_subscription)
        .filter(grant => grant && !known.has(grant.id))))
      setRecordsReady(true)
    } else {
      setRecordsReady(false)
      setError('Could not load institution records. Check your session or backend and retry.')
    }
    setPendingCount(queue.value?.count ?? null)
  }

  useEffect(() => {
    void refresh()
    return () => { generation.current++ }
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
      if (getAuthSession()?.userId !== account) return false
      setNotice(success)
      return true
    } catch (err) {
      if (getAuthSession()?.userId === account) setError(err.message || 'This change could not be completed.')
      return false
    } finally {
      if (getAuthSession()?.userId === account) setBusy(false)
    }
  }

  const records = useMemo(() => {
    const latestByInstitution = indexLatestInstitutionGrants(subscriptions)
    const now = Date.now()
    return institutions.map((institution) => ({
      institution,
      health: institutionReadinessFromGrant(institution, latestByInstitution.get(String(institution.id))?.grant, now),
    }))
  }, [institutions, subscriptions])
  const visible = records.filter(({ institution, health }) => {
    const term = query.trim().toLowerCase()
    return (!attentionOnly || health.needsAttention) && (!term ||
      [institution.name, institution.code, institution.owner?.name, institution.owner?.email, institution.contact_email, institution.contact_phone]
        .some((value) => String(value || '').toLowerCase().includes(term)))
  })
  visible.sort((a, b) => {
    if (sort === 'teachers') return b.health.teacherCount - a.health.teacherCount
    if (sort === 'attention') return Number(b.health.needsAttention) - Number(a.health.needsAttention)
    return a.institution.name.localeCompare(b.institution.name)
  })
  const selected = visible.find(({ institution }) => institution.id === selectedId) || visible[0] || null
  const teacherPlans = subscriptions.filter((item) => item.target_type === 'user')
  const matchingPlans = teacherPlans.filter(item => [item.target?.name, item.target?.email, item.target?.username, item.plan]
    .some(value => String(value || '').toLowerCase().includes(planQuery.trim().toLowerCase())))
  const needsAttention = records.filter(({ health }) => health.needsAttention).length

  function switchView(next) {
    setView(next)
    setShowOnboardingGuide(false)
    setNotice('')
    // Backend failures must remain visible when switching screens. An
    // empty screen is not proof that there are no institutions.
  }

  async function copyInstitutionRequestLink() {
    const url = window.location.origin + '/for-institutions'
    try {
      await navigator.clipboard.writeText(url)
      setLinkCopied(true)
    } catch {
      setNotice('Share this institution request address: ' + url)
    }
  }

  return (
    <AdminShell
      title={view === 'requests' ? 'Institution requests' : view === 'teachers' ? 'Teacher plans' : 'Institutions'}
      actions={view !== 'requests' && <div className="ops-refresh org-header">
        <button onClick={refresh} disabled={loading || busy}><RefreshCw size={15} /> Refresh</button>
        {view === 'institutions' && <button aria-expanded={showOnboardingGuide} disabled={busy}
          onClick={() => { setShowOnboardingGuide(!showOnboardingGuide); setLinkCopied(false) }}>
          <Plus size={16} /> Add institution
        </button>}
      </div>}
    >
      <div className="org-console">
        <div className="request-filters" role="group" aria-label="Institution views">
          <button disabled={busy || reviewBusy} aria-pressed={view === 'institutions'} onClick={() => switchView('institutions')}>
            Directory <span>{recordsReady && !loading ? records.length : null}</span>
          </button>
          <button disabled={busy || reviewBusy} aria-pressed={view === 'requests'} onClick={() => switchView('requests')}>
            <span className="org-wide-label">Review requests</span><span className="org-short-label">Requests</span> <span aria-label="pending">{!loading ? pendingCount : null}</span>
          </button>
          <button disabled={busy || reviewBusy} aria-pressed={view === 'teachers'} onClick={() => switchView('teachers')}>
            <span className="org-wide-label">Teacher plans</span><span className="org-short-label">Plans</span> <span>{recordsReady && !loading ? teacherPlans.length : null}</span>
          </button>
        </div>
        {showOnboardingGuide && <section className="org-guide" aria-label="Add institution">
          <ol>
            <li>Representative signs in to Kakshya.</li>
            <li>They open For Institutions and request access.</li>
            <li>You approve it in Review requests after verification.</li>
          </ol>
          <button className={quietButton} onClick={copyInstitutionRequestLink}>
            {linkCopied ? 'Request link copied' : 'Copy request page link'}
          </button>
        </section>}
        {notice && <FeedbackToast message={notice} onDismiss={() => setNotice('')} />}
        {view === 'requests' ? (
          <InstitutionAccessReviewPanel onProcessed={refresh} onBusy={setReviewBusy} onPending={setPendingCount} />
        ) : <>
          {error && <div role="alert" className="org-guide">
            {error} <button className={quietButton} disabled={busy} onClick={refresh}>Retry</button>
          </div>}
          {loading && <p role="status">Loading records…</p>}
          {!loading && recordsReady && <>
            {partial && <p role="status">Partial directory. Search and counts cover loaded records only.</p>}
            {view === 'institutions' ? <>
              <div className="request-tools">
                <label><Search size={17} aria-hidden="true" />
                  <input type="search" aria-label="Find an institution" placeholder="Search school, code or owner"
                    disabled={busy} value={query} onChange={event => setQuery(event.target.value)} />
                </label>
                <select aria-label="Filter institutions" disabled={busy} value={attentionOnly ? 'attention' : 'all'}
                  onChange={event => setAttentionOnly(event.target.value === 'attention')}>
                  <option value="all">All institutions</option>
                  <option value="attention">Needs attention ({needsAttention})</option>
                </select>
                <select aria-label="Sort institutions" value={sort} disabled={busy} onChange={event => setSort(event.target.value)}>
                  <option value="name">Name A–Z</option>
                  <option value="teachers">Most teachers</option>
                  <option value="attention">Needs attention first</option>
                </select>
                <span role="status">{visible.length} of {records.length}</span>
              </div>
              {selected ? <div className="org-split">
                <AdminInstitutionPicker label="Institutions" busy={busy} selectedId={selected.institution.id}
                  onSelect={setSelectedId} rows={visible.map(({ institution, health }) => ({
                    id: institution.id, name: institution.name,
                    description: institution.owner?.name || institution.code || 'No owner',
                    status: [health.problems[0], health.teacherCount + (health.teacherCount === 1 ? ' teacher' : ' teachers')].filter(Boolean).join(' · '),
                    attention: health.needsAttention,
                  }))} />
                <InstitutionDetailPanel key={selected.institution.id}
                  institution={selected.institution} subscriptions={subscriptions}
                  busy={busy} onAction={runAction}/>
              </div> : <div className="request-empty" role="status">
                <p>{records.length ? 'No matching institutions' : 'No institutions yet'}</p>
                {records.length ? <button onClick={() => { setAttentionOnly(false); setQuery('') }}>Clear filters</button>
                  : <button onClick={() => switchView('requests')}>Review requests</button>}
              </div>}
            </> : <>
              <div className="request-tools">
                <label><Search size={17} aria-hidden="true" />
                  <input type="search" aria-label="Search teacher plans" placeholder="Search teacher or plan"
                    value={planQuery} disabled={busy} onChange={event => setPlanQuery(event.target.value)} />
                </label>
                <span role="status">{matchingPlans.length} of {teacherPlans.length}</span>
              </div>
              <div className="org-plans">
                {matchingPlans.map(item => <TeacherPlanRow key={item.id} item={item} busy={busy} onAction={runAction} />)}
                {!matchingPlans.length && <div className="request-empty" role="status">
                  <p>{teacherPlans.length ? 'No matching plans' : 'No individual plans'}</p>
                  {planQuery && <button onClick={() => setPlanQuery('')}>Clear search</button>}
                </div>}
              </div>
            </>}
            <footer>
              <span>{view === 'teachers' ? 'Teaching access is managed in Accounts.' : 'Subscription records do not confirm payment or enforce expiry.'}</span>
              <Link to="/staff-console-9f3c2a71/subscriptions/legacy">Manual tools</Link>
            </footer>
          </>}
        </>}
      </div>
    </AdminShell>
  )
}
