import FeedbackToast from '../components/FeedbackToast'
import { useEffect, useMemo, useState, useRef, useSyncExternalStore } from 'react'
import { Plus, RefreshCw } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import AdminShell from '../components/AdminShell'
import InstitutionAccessReviewPanel from '../components/InstitutionAccessReviewPanel'
import InstitutionDetailPanel from '../components/InstitutionDetailPanel'
import { getAuthRevision, getAuthSession, subscribeToAuthChanges } from '../lib/localAuth'
import { indexLatestInstitutionGrants, institutionReadinessFromGrant } from '../lib/institutionReadiness'
import {
  fetchAdminInstitutionAccessRequests, fetchInstitutionDetail,
  fetchAdminSubscriptions,
} from '../lib/adminApi'

import ProviderDirectory from '../components/ProviderDirectory'
import { ClassDirectory } from './AdminClassesPage'
import '../styles/TeachingRequests.css'
import '../styles/AdminInstitutions.css'

const quietButton = 'focus-ring inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-line bg-white px-3 text-[14px] font-semibold text-ink hover:bg-subtle disabled:opacity-50'

export default function AdminSubscriptionsPage() {
  const revision = useSyncExternalStore(subscribeToAuthChanges, getAuthRevision, getAuthRevision)
  const { search } = useLocation()
  const params = new URLSearchParams(search)
  const org = params.get('org')
  const manage = params.get('manage')
  params.delete('org')
  params.delete('manage')
  const back = '/staff-console-9f3c2a71/subscriptions?' + params
  if (org !== null) return <ClassDirectory key={revision + search} org={org} back={back} />
  return <InstitutionConsole key={revision + ':' + manage} manage={manage} back={back} />
}

function InstitutionConsole({ manage, back }) {
  const operatorId = getAuthSession()?.userId
  const generation = useRef(0)
  const [partial, setPartial] = useState(false)
  const [version, setVersion] = useState(0)
  const [reviewBusy, setReviewBusy] = useState(false)
  const { state: routeState } = useLocation()
  const [view, setView] = useState(() => routeState?.reviewRequests ? 'requests' : 'institutions')
  const [institutions, setInstitutions] = useState([])
  const [subscriptions, setSubscriptions] = useState([])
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
      manage !== null ? fetchInstitutionDetail(manage).then(item => ({ count: 1, results: [item] })) : { results: [] },
      manage !== null ? fetchAdminSubscriptions({ org: manage }) :
        { results: [] },
      manage === null ? fetchAdminInstitutionAccessRequests('pending') : null,
    ])
    if (token !== generation.current || getAuthSession()?.userId !== operatorId) return
    setLoading(false)
    setVersion(n => n + 1)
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
  }, [operatorId, view, manage])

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
  const selected = records.find(({ institution }) => institution.id === manage)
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
      title={view === 'requests' ? 'Institution requests' : selected?.institution.name || 'Institutions'}
      actions={view !== 'requests' && <div className="ops-refresh org-header">
        <button onClick={refresh} disabled={loading || busy}><RefreshCw size={15} /> Refresh</button>
        {manage === null && view === 'institutions' && <button aria-expanded={showOnboardingGuide} disabled={busy}
          onClick={() => { setShowOnboardingGuide(!showOnboardingGuide); setLinkCopied(false) }}>
          <Plus size={16} /> Add institution
        </button>}
      </div>}
    >
      <div className="org-console">
        {manage !== null ? <Link to={back} className="portfolio-back">← Institutions</Link> :
        <div className="request-filters" role="group" aria-label="Institution views">
          <button disabled={busy || reviewBusy} aria-pressed={view === 'institutions'} onClick={() => switchView('institutions')}>
            Directory
          </button>
          <button disabled={busy || reviewBusy} aria-pressed={view === 'requests'} onClick={() => switchView('requests')}>
            <span className="org-wide-label">Review requests</span><span className="org-short-label">Requests</span> <span aria-label="pending">{!loading ? pendingCount : null}</span>
          </button>
        </div>}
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
          {view === 'institutions' && manage === null ?
            <ProviderDirectory institutions revision={version} /> : loading && !(manage && recordsReady) ? <p role="status">Loading records…</p> :
            recordsReady && <>
            {partial && <p role="status">Only recent plans are shown.</p>}
            {selected ? <>
              <InstitutionDetailPanel key={selected.institution.id}
                institution={selected.institution} subscriptions={subscriptions}
                busy={busy || loading} onAction={runAction} health={selected.health}
                revision={version} refresh={refresh} ClassDirectory={ClassDirectory}/>
            </> : <p role="alert">Institution unavailable</p>}
          </>}
            <footer>
              <span>{manage ? 'Subscription records do not confirm payment or enforce expiry.' :
                <Link to="/staff-console-9f3c2a71/plans?group=institutions">Institution subscriptions</Link>}</span>
              <Link to="/staff-console-9f3c2a71/subscriptions/legacy">Manual tools</Link>
            </footer>
        </>}
      </div>
    </AdminShell>
  )
}
