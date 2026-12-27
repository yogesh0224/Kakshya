import FeedbackToast from '../components/FeedbackToast'
import { confirmAction } from '../lib/feedback.js'
import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, Building2, ClipboardCheck, RefreshCw, Search, Users } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import AdminShell from '../components/AdminShell'
import InstitutionAccessReviewPanel from '../components/InstitutionAccessReviewPanel'
import InstitutionDetailPanel from '../components/InstitutionDetailPanel'
import { getAuthSession, subscribeToAuthChanges } from '../lib/localAuth'
import { indexLatestInstitutionGrants, institutionReadinessFromGrant } from '../lib/institutionReadiness'
import {
  fetchAdminInstitutionAccessRequests, fetchAdminInstitutions,
  fetchAdminSubscriptions, updateAdminSubscription,
} from '../lib/adminApi'

const actionButton = 'focus-ring inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-brand px-4 text-[12px] font-semibold text-white hover:bg-brand-strong disabled:opacity-50'
const quietButton = 'focus-ring inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-line bg-white px-3 text-[12px] font-semibold text-ink hover:bg-subtle disabled:opacity-50'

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
    const patch = { status, ends_at: end ? new Date(end + 'T23:59:59').toISOString() : null }
    if (!await confirmAction('Save this teacher plan record? This does not change teaching permissions.')) return
    void onAction(() => updateAdminSubscription(item.id, patch), 'Teacher plan updated.')
      .then((ok) => { if (ok) setEditing(false) })
  }
  return (
    <article className="rounded-xl border border-line bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-[14px] font-semibold text-ink">{item.target?.name || item.target?.username || 'Teacher'}</h3>
          <p className="mt-1 text-[12px] text-muted">
            {String(item.plan || '').replaceAll('_', ' ')} · {item.status} · Ends {shortDate(item.ends_at)}
          </p>
        </div>
        <button type="button" className={quietButton} onClick={() => setEditing((v) => !v)} disabled={busy}>
          {editing ? 'Cancel' : 'Edit plan'}
        </button>
      </div>
      {editing ? (
        <form onSubmit={save} className="mt-4 flex flex-wrap items-end gap-3 border-t border-line pt-4">
          <label className="text-[12px] font-semibold text-ink">Status
            <select className="focus-ring mt-1 block min-h-10 rounded-lg border border-line px-3"
              value={status} onChange={(e) => setStatus(e.target.value)}>
              {['trialing', 'active', 'paused', 'canceled', 'expired'].map((v) => <option value={v} key={v}>{v}</option>)}
            </select>
          </label>
          <label className="text-[12px] font-semibold text-ink">End date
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
  const [operatorId, setOperatorId] = useState(() => getAuthSession()?.userId || '')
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

  useEffect(() => subscribeToAuthChanges(() => {
    setOperatorId(getAuthSession()?.userId || '')
  }), [])

  async function refresh() {
    const account = operatorId
    if (!account || getAuthSession()?.userId !== account) return
    setLoading(true)
    const [org, plans, queue] = await Promise.allSettled([
      fetchAdminInstitutions(), fetchAdminSubscriptions(),
      fetchAdminInstitutionAccessRequests('pending'),
    ])
    if (getAuthSession()?.userId !== account) return
    setLoading(false)
    if (org.status === 'fulfilled' && plans.status === 'fulfilled') {
      setInstitutions(Array.isArray(org.value.results) ? org.value.results : [])
      setSubscriptions(Array.isArray(plans.value.results) ? plans.value.results : [])
      setRecordsReady(true)
      setError('')
    } else {
      setRecordsReady(false)
      setError('Could not load institution records. Check your session or backend and retry.')
    }
    setPendingCount(queue.status === 'fulfilled' ? Number(queue.value.count || 0) : null)
  }

  useEffect(() => {
    let active = true
    setInstitutions([])
    setSubscriptions([])
    setSelectedId('')
    setPendingCount(null)
    setRecordsReady(false)
    setError('')
    setNotice('')
    setBusy(false)
    setLoading(Boolean(operatorId))
    if (operatorId) {
      Promise.allSettled([
        fetchAdminInstitutions(), fetchAdminSubscriptions(),
        fetchAdminInstitutionAccessRequests('pending'),
      ]).then(([org, plans, queue]) => {
        if (!active || getAuthSession()?.userId !== operatorId) return
        if (org.status === 'fulfilled' && plans.status === 'fulfilled') {
          setInstitutions(Array.isArray(org.value.results) ? org.value.results : [])
          setSubscriptions(Array.isArray(plans.value.results) ? plans.value.results : [])
          setRecordsReady(true)
        } else {
          setError('Could not load institution records. Check your session or backend and retry.')
        }
        setPendingCount(queue.status === 'fulfilled' ? Number(queue.value.count || 0) : null)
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
      [institution.name, institution.code, institution.owner?.name, institution.contact_email]
        .some((value) => String(value || '').toLowerCase().includes(term)))
  })
  // When only one school matches, display its detail immediately,
  // instead of requiring an extra selection click.
  const selected = visible.find(({ institution }) => institution.id === selectedId) || visible[0] || null
  const teacherPlans = subscriptions.filter((item) => item.target_type === 'user')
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
      description={view === 'requests'
        ? 'Verify a representative, then approve or decline the request.'
        : view === 'teachers'
          ? 'Manage individual teacher plan records.'
          : 'Find a school and manage its owner, subscription record and teachers.'}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {view !== 'institutions' ? (
            <button type="button" onClick={() => switchView('institutions')} className={quietButton}>
              <ArrowLeft size={15}/> All institutions
            </button>
          ) : (
            <>
              <button type="button" className={pendingCount > 0 ? quietButton : actionButton}
                onClick={() => { setShowOnboardingGuide((v) => !v); setLinkCopied(false) }}>
                {showOnboardingGuide ? 'Close instructions' : 'Add institution'}
              </button>
              <button type="button" className={pendingCount > 0 ? actionButton : quietButton}
                onClick={() => switchView('requests')}>
                <ClipboardCheck size={15}/> Review requests{pendingCount === null ? '' : ' (' + pendingCount + ')'}
              </button>
              <button type="button" className={quietButton} onClick={() => switchView('teachers')}>
                <Users size={15}/> Teacher plans
              </button>
            </>
          )}
        </div>
        <button type="button" onClick={refresh} disabled={loading || busy} className={quietButton}>
          <RefreshCw size={15}/> Refresh
        </button>
      </div>

      {view === 'institutions' && showOnboardingGuide ? (
        <section aria-label="How to add an institution"
          className="mb-4 rounded-xl border border-brand/20 bg-white p-4 sm:p-5">
          <h2 className="text-[15px] font-semibold text-ink">Add an institution</h2>
          <p className="mt-1 text-[12px] leading-5 text-muted">
            The school's authorized representative requests access first. You verify
            the request and approve the owner and subscription together.
          </p>
          <ol className="mt-3 grid gap-2 text-[12px] text-ink sm:grid-cols-3">
            <li><b>1.</b> Representative signs in to Kakshya.</li>
            <li><b>2.</b> They open For Institutions and request access.</li>
            <li><b>3.</b> You approve it in Review requests.</li>
          </ol>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className={actionButton} onClick={copyInstitutionRequestLink}>
              {linkCopied ? 'Request link copied' : 'Copy request page link'}
            </button>
            <button type="button" className={quietButton} onClick={() => switchView('requests')}>
              Open review requests
            </button>
          </div>
          <p className="mt-2 text-[11px] text-muted">
            The link points to this environment. No institution or subscription is created by copying it.
          </p>
        </section>
      ) : null}

      {error ? (
        <div role="alert" className="mb-4 rounded-lg border border-danger/20 bg-danger-soft p-3 text-[12px] text-danger">
          {error} <button type="button" className="ml-2 font-semibold underline" onClick={refresh}>Retry</button>
        </div>
      ) : null}
      {notice ? <FeedbackToast message={notice} onDismiss={() => setNotice('')} /> : null}
      {loading && view !== 'requests' ? (
        <p role="status" className="rounded-lg border border-line bg-white p-5 text-[12px] text-muted">Loading…</p>
      ) : null}

      {view === 'requests' ? (
        <InstitutionAccessReviewPanel onProcessed={refresh}/>
      ) : null}

      {!loading && recordsReady && view === 'institutions' ? (
        <div className="space-y-4">
          {pendingCount !== null && pendingCount > 0 ? (
            <button type="button" onClick={() => switchView('requests')}
              className="focus-ring flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-brand/20 bg-brand-soft px-4 py-3 text-left">
              <span className="text-[13px] font-semibold text-brand">
                {pendingCount} {pendingCount === 1 ? 'institution is waiting' : 'institutions are waiting'} for approval
              </span>
              <span className="flex items-center gap-1 text-[12px] font-semibold text-brand">
                Review now <ArrowRight size={14}/>
              </span>
            </button>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            <label className="relative min-w-[200px] flex-1">
              <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-3 text-muted"/>
              <span className="sr-only">Search institutions</span>
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)}
                placeholder="Find an institution…" className="focus-ring min-h-10 w-full rounded-lg border border-line bg-white pl-9 pr-3 text-[13px]"/>
            </label>
            <label className="inline-flex min-h-10 items-center gap-2 text-[12px] font-medium text-ink">
              <input type="checkbox" checked={attentionOnly} onChange={(e) => setAttentionOnly(e.target.checked)}/>
              Needs attention {needsAttention ? '(' + needsAttention + ')' : ''}
            </label>
          </div>
          <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(250px,0.75fr)_minmax(0,1.4fr)]">
            <section className="min-w-0 space-y-2" aria-label="Institutions">
              {visible.map(({ institution, health }) => (
                <button type="button" key={institution.id}
                  aria-pressed={selected?.institution.id === institution.id}
                  onClick={() => setSelectedId(institution.id)}
                  className={'focus-ring flex w-full items-start justify-between gap-3 rounded-xl border p-4 text-left ' +
                    (selected?.institution.id === institution.id ? 'border-brand bg-brand-soft/40' : 'border-line bg-white hover:border-brand/40')}>
                  <span className="min-w-0">
                    <span className="block truncate text-[14px] font-semibold text-ink">{institution.name}</span>
                    <span className="mt-1 block truncate text-[12px] text-muted">
                      {institution.owner ? 'Owner: ' + institution.owner.name : 'Owner needed'}
                    </span>
                    <span className={'mt-2 block text-[12px] ' +
                      (health.needsAttention ? 'text-amber-800' : 'text-muted')}>
                      {health.needsAttention ? health.problems[0] : 'Access plan recorded'}
                      {' · '}{health.teacherCount} {health.teacherCount === 1 ? 'teacher' : 'teachers'}
                    </span>
                  </span>
                  <ArrowRight size={16} aria-hidden="true" className="mt-1 shrink-0 text-brand"/>
                </button>
              ))}
              {!visible.length ? (
                <div className="rounded-xl border border-dashed border-line bg-white p-5">
                  <Building2 size={23} className="text-brand"/>
                  <p className="mt-2 text-[14px] font-semibold text-ink">
                    {records.length ? 'No matching schools' : 'No institutions yet'}
                  </p>
                  <p className="mt-1 text-[12px] leading-5 text-muted">
                    {records.length
                      ? 'Try another name or turn off the attention filter.'
                      : 'A verified school representative can request access from their Institutions page. You can then approve it in Review requests.'}
                  </p>
                  {records.length ? (
                    <button type="button" onClick={() => { setAttentionOnly(false); setQuery('') }}
                      className={quietButton + ' mt-3'}>Clear search</button>
                  ) : (
                    <button type="button" onClick={() => switchView('requests')}
                      className={actionButton + ' mt-3'}>Open requests</button>
                  )}
                </div>
              ) : null}
            </section>
            {selected ? (
              <InstitutionDetailPanel key={selected.institution.id}
                institution={selected.institution} subscriptions={subscriptions}
                busy={busy} onAction={runAction}/>
            ) : null}
          </div>
          <p className="pt-2 text-[11px] text-muted">
            These are recorded subscription terms, not payment receipts or proof that expiry is enforced.
            <Link to="/staff-console-9f3c2a71/subscriptions/legacy"
              className="ml-1 font-medium underline hover:text-brand">Special manual tools</Link>
          </p>
        </div>
      ) : null}

      {!loading && recordsReady && view === 'teachers' ? (
        <div className="space-y-3">
          {teacherPlans.length ? teacherPlans.map((item) => (
            <TeacherPlanRow key={item.id} item={item} busy={busy} onAction={runAction}/>
          )) : (
            <div className="rounded-xl border border-line bg-white p-5">
              <p className="text-[14px] font-semibold text-ink">No individual plans</p>
              <p className="mt-1 text-[12px] text-muted">
                No individual teacher plan records exist in this database.
              </p>
            </div>
          )}
          <p className="text-[11px] text-muted">
            Teaching permission is controlled separately in Accounts.
            <Link to="/staff-console-9f3c2a71/subscriptions/legacy"
              className="ml-1 font-medium underline">Special manual tools</Link>
          </p>
        </div>
      ) : null}
    </AdminShell>
  )
}
