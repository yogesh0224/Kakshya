import { useRef, useState, useSyncExternalStore } from 'react'
import { ChevronDown, Plus, RefreshCw, Search } from 'lucide-react'
import AdminShell from '../components/AdminShell'
import AdminListState from '../components/AdminListState'
import FeedbackToast from '../components/FeedbackToast'
import { fetchBilling, fetchPlanDirectory, recordBilling } from '../lib/adminApi'
import { adminDate } from '../lib/adminDates'
import { useAdminDirectory } from '../lib/useAdminDirectory'
import { confirmAction } from '../lib/feedback'
import { getAuthRevision, subscribeToAuthChanges } from '../lib/localAuth'
import '../styles/TeachingRequests.css'
import '../styles/AdminPlans.css'
import '../styles/AdminBilling.css'

const amounts = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const money = paisa => amounts.format(paisa / 100)
const totals = { billed: 'Billed', collected: 'Collected', open: 'Outstanding', overdue: 'Overdue' }
const filters = { all: 'All invoices', open: 'Outstanding', overdue: 'Overdue', partial: 'Partially paid', paid: 'Paid', void: 'Void' }
const verbs = { issue: 'Create invoice', receive: 'Record payment', void: 'Void invoice', reverse: 'Reverse entry' }
const messages = { issue: 'Invoice created', receive: 'Payment recorded', void: 'Invoice voided', reverse: 'Entry reversed' }
const plans = { teacher_monthly: 'Teacher monthly', teacher_annual: 'Teacher annual', institution: 'Institution', pilot: 'Pilot' }

function LedgerForm({ row, name, action, payment, today, save, cancel, busy }) {
  const issuing = action === 'issue'
  const receiving = action === 'receive'
  const balance = receiving ? ((row.amount - row.paid) / 100).toFixed(2) : undefined
  function submit(event) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    const body = { action, ...values, ...(issuing ? { subscription: row.id } : { invoice: row.id }) }
    if (payment) body.payment = payment.id
    const description = issuing ? 'Due ' + adminDate(values.due)
      : receiving ? [values.method, values.reference, adminDate(values.received)].join(' · ')
        : [payment?.reference, values.reason].filter(Boolean).join(' · ')
    const amount = issuing || receiving ? Math.round(Number(values.amount) * 100) : payment?.amount ?? row.amount
    save(body, verbs[action] + ' · ' + name + ' · ' + (values.number || row.number) +
      ' · NPR ' + money(amount) + ' · ' + description + '. This only updates the ledger.')
  }
  return <form className="terms-form" onSubmit={submit}>
    {(issuing || receiving) ? <>
      <label>{issuing ? 'Invoice number' : 'Receipt or transaction ID'}
        <input required name={issuing ? 'number' : 'reference'} maxLength={issuing ? 48 : 64} autoComplete="off" />
      </label>
      <label>Amount (NPR)
        <input required name="amount" type="number" inputMode="decimal" min="0.01" max={balance || '999999999.99'} step="0.01" defaultValue={balance} />
      </label>
      {receiving && <label>Method<select name="method" required defaultValue="">
        <option disabled value="">Select method</option>
        {['Bank', 'Cash', 'Wallet', 'Card', 'Other'].map(method => <option key={method}>{method}</option>)}
      </select></label>}
      <label>{issuing ? 'Due date' : 'Received on'}
        <input required name={issuing ? 'due' : 'received'} type="date" max={receiving ? today : undefined} defaultValue={receiving ? today : undefined} />
      </label>
    </> : <label>Reason · {payment?.reference || row.number}<input name="reason" required maxLength={200} /></label>}
    <div><button type="button" disabled={busy} onClick={cancel}>Cancel</button>
      <button className="plan-primary" disabled={busy}>{busy ? 'Saving…' : verbs[action]}</button></div>
  </form>
}

function LedgerRow({ row, issuing, today, expanded, toggle, save, busy }) {
  const [edit, setEdit] = useState(null)
  const name = issuing ? row.target.name || row.target.username || row.target.email : row.name
  const balance = row.amount - row.paid
  const active = row.status !== 'Void'
  return <li>
    <button className="plan-summary" aria-expanded={expanded} disabled={busy}
      onClick={() => { setEdit(null); toggle() }}>
      <span><strong>{name}</strong><small>{issuing ? row.target.code || row.target.email || row.target.username : row.contact}</small></span>
      {issuing ? <>
        <span>{plans[row.plan]}<small>{row.id.slice(0, 8)}</small></span>
        <span>{row.status}</span>
        <span>{adminDate(row.starts_at)}<small>{adminDate(row.ends_at)}</small></span>
      </> : <>
        <span>{row.number}<small>Due {adminDate(row.due)}</small></span>
        <span><b data-state={row.status}>{row.status}</b></span>
        <span className="ledger-value">{money(row.amount)}
          <small>{active && balance ? money(balance) + ' due' : active ? 'Settled' : 'Voided'}</small>
        </span>
      </>}
      <ChevronDown size={16} aria-hidden="true" />
    </button>
    {expanded && <section className="terms-panel" aria-label={name}>
      {!issuing && <>
        <header><strong>{row.plan} · {adminDate(row.created_at)}</strong>
          <span>{active ? 'Collected NPR ' + money(row.paid) : row.reason}</span></header>
        {row.payments.map(p => <div className="ledger-entry" key={p.id}>
          <span>{p.reference}<small>{adminDate(p.received)} · {p.method}</small></span>
          <strong>{money(p.amount)}</strong>
          {p.reason ? <small>Reversed · {p.reason}</small> :
            <button disabled={busy} onClick={() => setEdit({ action: 'reverse', payment: p })}>Reverse entry</button>}
        </div>)}
        {active && !edit && balance > 0 && <div className="ledger-actions">
          {!row.paid && <button disabled={busy} onClick={() => setEdit({ action: 'void' })}>Void invoice</button>}
          <button className="plan-primary" disabled={busy} onClick={() => setEdit({ action: 'receive' })}>Record payment</button>
        </div>}
      </>}
      {(issuing || edit) && <LedgerForm key={edit?.payment?.id || edit?.action || 'issue'}
        action={issuing ? 'issue' : edit.action} payment={edit?.payment} today={today}
        row={row} name={name} save={save} busy={busy} cancel={issuing ? toggle : () => setEdit(null)} />}
    </section>}
  </li>
}

function Billing({ revision }) {
  const [group, setGroup] = useState('tutors')
  const [issuing, setIssuing] = useState(false)
  const [q, search] = useState('')
  const [focus, filter] = useState('all')
  const [page, jump] = useState(1)
  const [expanded, expand] = useState(null)
  const [notice, notify] = useState(null)
  const [busy, lock] = useState(false)
  const list = useRef(null)
  const org = group === 'institutions'
  const { state, payload, error, reload } = useAdminDirectory({
    queryKey: [group, issuing, q, focus, page], delayMs: q ? 180 : 0,
    fetchRecords: async () => {
      if (issuing) return fetchPlanDirectory({ target_type: org ? 'institution' : 'user', q, page })
      const data = await fetchBilling({ group, q, focus, page })
      if (!data.today || !Object.keys(totals).every(k => Number.isSafeInteger(data.totals?.[k]))) {
        throw new Error('Could not verify billing totals.')
      }
      return data
    },
  })
  const ready = state === 'ready'
  const pages = Math.ceil(payload.count / payload.limit)
  function reset() { expand(null); jump(1); search(''); filter('all') }
  function move(p) {
    jump(p)
    expand(null)
    list.current.focus({ preventScroll: true })
    list.current.scrollIntoView({ block: 'start' })
  }
  async function save(body, message) {
    if (busy || !await confirmAction(message) || !list.current || revision !== getAuthRevision()) return
    lock(true)
    notify(null)
    try {
      const result = await recordBilling(body)
      if (!list.current || revision !== getAuthRevision()) return
      notify({ message: messages[body.action] + ' · ' + result.number, tone: 'success' })
      if (issuing) { reset(); setIssuing(false); search(result.number) }
      expand(null)
      list.current.focus({ preventScroll: true })
      reload()
    } catch (err) {
      notify({ message: err.message || 'Could not verify the update.', tone: 'error' })
    } finally { lock(false) }
  }
  return <AdminShell title="Billing and payments" actions={<div className="ops-refresh">
    <button disabled={busy || state === 'loading'} onClick={() => { expand(null); reload() }}><RefreshCw size={15} />Refresh</button>
    <button className="plan-primary" disabled={busy} onClick={() => { reset(); setIssuing(!issuing) }}>
      {!issuing && <Plus size={16} />}{issuing ? 'Back to invoices' : 'New invoice'}
    </button>
  </div>}>
    {notice && <FeedbackToast {...notice} onDismiss={() => notify(null)} />}
    <div className="plan-register ledger">
      <div className="request-filters" role="group" aria-label="Billing group">
        {['tutors', 'institutions'].map(key => <button disabled={busy} key={key} aria-pressed={group === key}
          onClick={() => { if (group !== key) { reset(); setGroup(key) } }}>{key === 'tutors' ? 'Independent Tutors' : 'Institutions'}</button>)}
      </div>
      {!issuing && <dl className="plan-totals" aria-label="Totals across matching invoices, excluding voids">
        {Object.entries(totals).map(([key, label]) => <div key={key}>
          <dt>{label} · NPR</dt><dd>{ready ? money(payload.totals[key]) : '—'}</dd>
        </div>)}
      </dl>}
      <section className="requests" ref={list} tabIndex={-1} aria-label="Billing records">
        {issuing && <h2>Choose a subscription</h2>}
        <div className="request-tools">
          <label><Search size={17} aria-hidden="true" />
            <input type="search" aria-label="Search billing" value={q} maxLength={120} disabled={busy}
              placeholder={issuing ? (org ? 'Institution or code' : 'Tutor or email') : 'Name, invoice or payment reference'}
              onChange={e => { search(e.target.value); jump(1); expand(null) }} /></label>
          {!issuing && <select value={focus} disabled={busy} aria-label="Invoice status"
            onChange={e => { filter(e.target.value); jump(1); expand(null) }}>
            {Object.entries(filters).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>}
          {ready && <span role="status">{payload.count} {payload.count === 1 ? 'result' : 'results'}</span>}
        </div>
        {ready && payload.results.length ? <>
          <ul>{payload.results.map(row => <LedgerRow key={row.id} row={row} issuing={issuing} today={payload.today}
            expanded={expanded === row.id} toggle={() => expand(expanded === row.id ? null : row.id)} busy={busy} save={save} />)}</ul>
          {pages > 1 && <nav className="request-pages" aria-label="Invoice pages">
            <button disabled={busy || payload.page === 1} onClick={() => move(payload.page - 1)}>Previous</button>
            <span>{payload.page} / {pages}</span>
            <button disabled={busy || payload.page === pages} onClick={() => move(payload.page + 1)}>Next</button>
          </nav>}
        </> : <AdminListState state={ready ? 'empty' : state} error={error} onRetry={reload}
          filtered={!!q || focus !== 'all'} onClear={reset} emptyTitle={issuing ? 'No subscriptions' : 'No invoices yet'}
          emptyDescription={issuing ? 'Create a subscription first.' : 'Invoices for this group will appear here.'} />}
      </section>
    </div>
  </AdminShell>
}

export default function AdminBillingPage() {
  const revision = useSyncExternalStore(subscribeToAuthChanges, getAuthRevision, getAuthRevision)
  return <Billing key={revision} revision={revision} />
}
