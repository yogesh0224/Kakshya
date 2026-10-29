import { useEffect, useState } from 'react'
import {
  CheckCircle2,
  Clock3,
  HelpCircle,
  MessageSquareText,
  Send,
  Wrench,
} from 'lucide-react'
import WorkspaceShell from '../components/WorkspaceShell'
import { Skeleton } from '../components/SkeletonLoaders'
import { createSupportCase, fetchSupportCases } from '../lib/supportApi'

const categoryOptions = [
  ['account', 'Account & sign in'],
  ['classroom', 'Classroom access'],
  ['teaching', 'Teaching'],
  ['resource', 'Resources & files'],
  ['other', 'Something else'],
]

function formatDate(value) {
  if (!value) return '—'
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}

function statusIcon(status) {
  if (status === 'resolved') return CheckCircle2
  if (status === 'in_progress') return Wrench
  return Clock3
}

function statusLabel(status) {
  if (status === 'in_progress') return 'In progress'
  if (status === 'resolved') return 'Resolved'
  return 'Open'
}

function statusTone(status) {
  if (status === 'resolved') return 'bg-success-soft text-success-strong'
  if (status === 'in_progress') return 'bg-brand-soft text-brand'
  return 'bg-attention-soft text-attention-strong'
}

function SupportPage() {
  const [cases, setCases] = useState([])
  const [category, setCategory] = useState('account')
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [historyError, setHistoryError] = useState('')
  const [historyVerified, setHistoryVerified] = useState(false)

  async function loadCases() {
    try {
      const payload = await fetchSupportCases()
      setCases(payload.results || [])
      setHistoryVerified(true)
      setHistoryError('')
    } catch (err) {
      setHistoryError(err.message || 'Could not load your support history.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadCases()
  }, [])

  async function submit(event) {
    event.preventDefault()
    if (submitting) return
    setSubmitting(true)
    setError('')
    setSuccess('')

    try {
      const created = await createSupportCase({ category, subject, message })
      if (created?.id) setCases((current) => [created, ...current.filter((item) => item.id !== created.id)])
      setSubject('')
      setMessage('')
      setSuccess('Support request accepted by Kakshya. Check the status in your support history.')
      await loadCases()
    } catch (err) {
      setError(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <WorkspaceShell label="Support">
      <div className="app-page-enter ui-container-standard ui-page">
        <section className="mb-5">
          <div className="flex items-center gap-2">
            <span className="grid h-9 w-9 place-items-center rounded-[10px] bg-brand-soft text-brand">
              <HelpCircle size={18} strokeWidth={1.8} />
            </span>
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-brand">Kakshya support</p>
              <h1 className="text-[28px] font-semibold tracking-[-0.035em] text-ink">Get help with your account or class.</h1>
            </div>
          </div>
          <p className="mt-2 max-w-[700px] text-[13px] leading-5 text-muted">
            Send an issue to the Kakshya team and follow its status here. Your support history stays attached to your account across devices. A response time is not guaranteed.
          </p>
        </section>

        <div className="grid gap-4 xl:grid-cols-[minmax(0,.9fr)_minmax(0,1.1fr)] xl:items-start">
          <section className="rounded-[14px] border border-line bg-white p-5 shadow-panel">
            <div className="flex items-center gap-2.5">
              <span className="grid h-9 w-9 place-items-center rounded-[9px] bg-subtle text-[#42516A]">
                <MessageSquareText size={17} strokeWidth={1.8} />
              </span>
              <div>
                <h2 className="text-[15px] font-semibold text-ink">New support request</h2>
                <p className="text-[11px] text-muted">Tell us what is blocking you.</p>
              </div>
            </div>

            <form onSubmit={submit} className="mt-5 space-y-4">
              <label className="block">
                <span className="ui-field-label">Category</span>
                <select
                  value={category}
                  onChange={(event) => setCategory(event.target.value)}
                  className="ui-control ui-control-md focus-ring w-full"
                >
                  {categoryOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>

              <label className="block">
                <span className="ui-field-label">Subject</span>
                <input
                  value={subject}
                  onChange={(event) => setSubject(event.target.value)}
                  maxLength={180}
                  required
                  placeholder="Short summary of the problem"
                  className="ui-control ui-control-md focus-ring w-full placeholder:text-muted"
                />
              </label>

              <label className="block">
                <span className="ui-field-label">What happened?</span>
                <textarea
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  maxLength={5000}
                  required
                  rows={7}
                  placeholder="Include what you were trying to do and what went wrong."
                  className="focus-ring w-full resize-y rounded-control border border-line bg-white px-3 py-2.5 text-[12px] leading-5 text-ink outline-none placeholder:text-muted"
                />
                <span className="mt-1 block text-right text-[10px] text-muted">{message.length}/5000</span>
              </label>

              {error ? <p role="alert" className="ui-field-error">{error}</p> : null}
              {success ? <p role="status" className="rounded-[9px] bg-success-soft px-3 py-2 text-[11px] font-medium text-success-strong">{success}</p> : null}

              <button
                type="submit"
                disabled={submitting || !subject.trim() || !message.trim()}
                className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Send size={15} strokeWidth={1.9} />
                {submitting ? 'Sending…' : 'Send to support'}
              </button>
            </form>
          </section>

          <section className="overflow-hidden rounded-[14px] border border-line bg-white shadow-panel">
            <div className="border-b border-line px-4 py-3.5">
              <h2 className="text-[15px] font-semibold text-ink">Your support cases</h2>
              <p className="mt-0.5 text-[11px] text-muted">Status and responses from the Kakshya team.</p>
            </div>

            {loading ? (
              <div className="divide-y divide-line" role="status" aria-label="Loading your support history">
                {Array.from({ length: 3 }).map((_, index) => (
                  <div key={index} className="flex items-start gap-3 p-4">
                    <Skeleton className="h-9 w-9 shrink-0 rounded-[9px]" />
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex items-center gap-2">
                        <Skeleton className="h-4 w-1/3 rounded-[5px]" />
                        <Skeleton className="h-5 w-16 rounded-full" />
                      </div>
                      <Skeleton className="h-3.5 w-4/5 rounded-[5px]" />
                      <Skeleton className="h-2.5 w-1/4 rounded-[4px]" />
                    </div>
                  </div>
                ))}
                <span className="sr-only">Loading your support history…</span>
              </div>
            ) : historyError ? (
              <div role="alert" className="p-5 text-center">
                <p className="ui-body-sm text-danger">Could not verify support history: {historyError}</p>
                <button type="button" onClick={() => { setLoading(true); void loadCases() }}
                  className="ui-control ui-control-md ui-button focus-ring mt-3 bg-white text-brand">Retry support history</button>
                {cases.length ? <p className="mt-2 ui-meta text-muted">Previously loaded cases are hidden until the service responds.</p> : null}
              </div>
            ) : historyVerified && cases.length ? (
              <div className="divide-y divide-line">
                {cases.map((item) => {
                  const StatusIcon = statusIcon(item.status)
                  return (
                    <article key={item.id} className="p-4">
                      <div className="flex items-start gap-3">
                        <span className={'grid h-9 w-9 shrink-0 place-items-center rounded-[9px] ' + statusTone(item.status)}>
                          <StatusIcon size={16} strokeWidth={1.8} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-[13px] font-semibold text-ink">{item.subject}</h3>
                            <span className={'rounded-full px-2 py-1 text-[10px] font-semibold ' + statusTone(item.status)}>
                              {statusLabel(item.status)}
                            </span>
                          </div>
                          <p className="mt-1 line-clamp-3 text-[12px] leading-5 text-[#526077]">{item.message}</p>
                          <p className="mt-2 text-[10px] text-muted">
                            {item.category} · Opened {formatDate(item.created_at)}
                          </p>

                          {item.resolution_note ? (
                            <div className="mt-3 rounded-[10px] border border-success/15 bg-success-soft px-3 py-2.5">
                              <p className="text-[10px] font-semibold uppercase tracking-[0.05em] text-success-strong">Resolution</p>
                              <p className="mt-1 text-[12px] leading-5 text-[#315B47]">{item.resolution_note}</p>
                            </div>
                          ) : item.status === 'in_progress' ? (
                            <p className="mt-3 text-[11px] font-medium text-brand">
                              {item.assigned_to?.name ? item.assigned_to.name + ' is reviewing this case.' : 'The Kakshya team is reviewing this case.'}
                            </p>
                          ) : null}
                        </div>
                      </div>
                    </article>
                  )
                })}
              </div>
            ) : historyVerified ? (
              <div className="px-4 py-10 text-center">
                <p className="text-[13px] font-semibold text-ink">No support cases yet</p>
                <p className="mt-1 text-[12px] text-muted">New requests and their resolution history will appear here.</p>
              </div>
            ) : (
              <p role="status" className="p-4 ui-body-sm text-muted">Checking support history…</p>
            )}
          </section>
        </div>
      </div>
    </WorkspaceShell>
  )
}

export default SupportPage
