import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Building2, CheckCircle2, RefreshCw } from 'lucide-react'
import { listMyInstitutionAccessRequests, requestInstitutionAccess } from '../lib/institutionApi'
import { getAuthSession, subscribeToAuthChanges } from '../lib/localAuth'

const fieldClass = 'focus-ring min-h-10 w-full rounded-[8px] border border-line bg-white px-3 text-[13px] text-ink placeholder:text-muted'

function statusLabel(status) {
  if (status === 'approved') return 'Approved'
  if (status === 'declined') return 'Declined'
  return 'Awaiting review'
}

export default function InstitutionAccessRequestPanel({ onApproved }) {
  const [accountId, setAccountId] = useState(() => getAuthSession()?.userId || '')
  const [history, setHistory] = useState([])
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [seats, setSeats] = useState('5')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => subscribeToAuthChanges(() => {
    setAccountId(getAuthSession()?.userId || '')
  }), [])

  async function refresh() {
    const userId = accountId
    if (!userId) return
    setLoading(true)
    const result = await listMyInstitutionAccessRequests()
    if (getAuthSession()?.userId !== userId) return
    setLoading(false)
    if (!result.ok) {
      setError(result.error || 'Institution access requests are unavailable.')
      return
    }
    setHistory(Array.isArray(result.data?.results) ? result.data.results : [])
    setError('')
  }

  useEffect(() => {
    let active = true
    // Requests and status contain contact information. Never keep it in a
    // component that survives a shared-device account change.
    setHistory([])
    setName('')
    setEmail('')
    setMessage('')
    setNotice('')
    setError('')
    setBusy(false)
    setLoading(Boolean(accountId))
    if (accountId) {
      listMyInstitutionAccessRequests().then((result) => {
        if (!active || getAuthSession()?.userId !== accountId) return
        setLoading(false)
        if (!result.ok) { setError(result.error || 'Could not load institution requests.'); return }
        setHistory(Array.isArray(result.data?.results) ? result.data.results : [])
      })
    }
    return () => { active = false }
  }, [accountId])

  async function submit(event) {
    event.preventDefault()
    const userId = accountId
    if (busy || !userId || getAuthSession()?.userId !== userId) return
    setBusy(true)
    setError('')
    setNotice('')
    const result = await requestInstitutionAccess({
      institution_name: name.trim(),
      contact_email: email.trim(),
      requested_teacher_seats: Number(seats),
      message: message.trim(),
    })
    if (getAuthSession()?.userId !== userId) return
    setBusy(false)
    if (!result.ok) { setError(result.error || 'The request was not submitted.'); return }
    setHistory((current) => [result.data, ...current.filter((item) => item.id !== result.data.id)])
    setNotice('Request received. Kakshya must review your institution and its representative before any access is issued.')
  }

  const pending = history.find((item) => item.status === 'pending')
  const latest = history[0]
  return (
    <section aria-labelledby="request-institution-access-heading"
      className="mt-6 max-w-[720px] rounded-xl border border-brand/20 bg-white p-5 shadow-panel sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <span className="mb-2 inline-flex items-center gap-1.5 text-[11px] font-semibold text-brand">
            <Building2 size={15} /> For schools and institutions
          </span>
          <h2 id="request-institution-access-heading" className="text-[19px] font-semibold tracking-tight text-ink">
            Request institutional access
          </h2>
          <p className="mt-1.5 text-[13px] leading-6 text-muted">
            Submit your institution details once. A Kakshya administrator will review
            the request and issue an approved pilot or institutional access period.
            This is not a payment or immediate activation.
          </p>
        </div>
        <button type="button" onClick={refresh} disabled={loading || busy}
          className="focus-ring rounded-lg border border-line px-2.5 py-2 text-brand disabled:opacity-50"
          aria-label="Refresh institution application status">
          <RefreshCw size={15} />
        </button>
      </div>
      {loading ? <p role="status" className="mt-4 text-[12px] text-muted">Checking your requests…</p> : null}
      {error ? (
        <div role="alert" className="mt-4 rounded-lg border border-danger/25 bg-danger-soft p-3 text-[12px] text-danger">
          {error}
          {error.toLowerCase().includes('verify') ? (
            <p className="mt-1"><Link className="underline" to="/settings/profile">Verify your account email in Settings</Link></p>
          ) : null}
        </div>
      ) : null}
      {notice ? <p role="status" className="mt-4 flex items-center gap-2 text-[12px] text-success-strong">
        <CheckCircle2 size={16}/>{notice}
      </p> : null}
      {!loading && pending ? (
        <div className="mt-4 rounded-lg border border-brand/20 bg-brand-soft p-4">
          <p className="text-[13px] font-semibold text-brand">{pending.institution_name} · Awaiting review</p>
          <p className="mt-1 text-[12px] text-[#42516A]">
            Requested {pending.requested_teacher_seats} teacher seats. We have not issued access or collected payment.
          </p>
          <p className="mt-2 text-[11px] text-muted">
            Your request is tied to this signed-in account. If you need to correct it, contact Kakshya support.
          </p>
        </div>
      ) : null}
      {!loading && !pending && latest?.status === 'approved' ? (
        <div className="mt-4 rounded-lg border border-success/20 bg-success-soft p-4">
          <p className="text-[13px] font-semibold text-success-strong">
            {latest.institution_name} · Approved
          </p>
          <p className="mt-1 text-[12px] text-ink">
            Your institution is assigned to this account. Refresh the institution list to open it.
          </p>
          <button type="button" onClick={() => onApproved?.()}
            className="focus-ring mt-3 rounded-lg bg-brand px-4 py-2 text-[12px] font-semibold text-white">
            Open institution workspace
          </button>
        </div>
      ) : null}
      {!loading && !pending && latest?.status === 'declined' ? (
        <p className="mt-4 rounded-lg border border-line bg-subtle p-3 text-[12px] text-muted">
          Your previous application was {statusLabel(latest.status).toLowerCase()}.
          {latest.review_note ? ' Reviewer note: ' + latest.review_note : ''}
          {' '}You can submit a corrected request.
        </p>
      ) : null}
      {!loading && !pending && latest?.status !== 'approved' ? (
        <form onSubmit={submit} className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="text-[12px] font-semibold text-ink">
            Institution name
            <input className={fieldClass + ' mt-1.5'} required minLength={2} maxLength={180}
              value={name} onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Everest Academy"/>
          </label>
          <label className="text-[12px] font-semibold text-ink">
            Official contact email
            <input className={fieldClass + ' mt-1.5'} type="email" required maxLength={254}
              value={email} onChange={(event) => setEmail(event.target.value)}
              placeholder="office@school.edu.np"/>
          </label>
          <label className="text-[12px] font-semibold text-ink">
            Estimated teachers
            <input className={fieldClass + ' mt-1.5'} type="number" min="1" max="500" step="1" required
              value={seats} onChange={(event) => setSeats(event.target.value)}/>
          </label>
          <div className="text-[12px] leading-5 text-muted sm:self-end">
            Your personal Kakshya email must already be verified to submit.
            Your requested seat count is an estimate, not a purchase.
          </div>
          <label className="text-[12px] font-semibold text-ink sm:col-span-2">
            About your institution <span className="font-normal text-muted">(optional)</span>
            <textarea className={fieldClass + ' mt-1.5 min-h-[88px] py-2'}
              maxLength={1000} value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="Institution website or background and how you plan to use Kakshya."/>
          </label>
          <button type="submit" disabled={busy || !name.trim() || !email.trim()}
            className="focus-ring min-h-11 rounded-lg bg-brand px-4 text-[12px] font-semibold text-white disabled:opacity-50 sm:col-span-2">
            {busy ? 'Submitting request…' : 'Request review — no payment'}
          </button>
        </form>
      ) : null}
    </section>
  )
}
