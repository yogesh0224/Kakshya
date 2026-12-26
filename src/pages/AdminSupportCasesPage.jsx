import FeedbackToast from '../components/FeedbackToast'
import { confirmAction } from '../lib/feedback.js'
import { useState } from 'react'
import { CheckCircle2, Search, Wrench } from 'lucide-react'
import AdminShell from '../components/AdminShell'
import AdminListState from '../components/AdminListState'
import { useAdminDirectory } from '../lib/useAdminDirectory'
import { fetchAdminSupportCases, updateAdminSupportCase } from '../lib/adminApi'

function formatDate(value) {
  if (!value) return '—'
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}

function tone(status) {
  if (status === 'resolved') return 'bg-success-soft text-success-strong'
  if (status === 'in_progress') return 'bg-brand-soft text-brand'
  return 'bg-attention-soft text-attention-strong'
}

function label(status) {
  if (status === 'in_progress') return 'In progress'
  if (status === 'resolved') return 'Resolved'
  return 'Open'
}

function AdminSupportCasesPage() {
  const [filter, setFilter] = useState('active')
  const [query, setQuery] = useState('')
  const [notes, setNotes] = useState({})
  const [actionError, setActionError] = useState('')
  const [busyId, setBusyId] = useState('')
  const { payload, state, error, reload } = useAdminDirectory({
    queryKey: JSON.stringify([filter, query]),
    delayMs: 180,
    fetchRecords: () => fetchAdminSupportCases({ status: filter, query }),
    onPayload: (next) => {
      setNotes((current) => {
        const merged = { ...current }
        next.results.forEach((item) => {
          if (!(item.id in merged)) merged[item.id] = item.resolution_note || ''
        })
        return merged
      })
    },
  })
  const filtered = Boolean(query.trim()) || filter !== 'all'

  async function updateCase(item, status) {
    if (busyId) return
    if (status === 'resolved' && !(notes[item.id] || '').trim()) {
      setActionError('Add a resolution note before resolving this support case.')
      return
    }
    if (status === 'resolved' && !await confirmAction('Mark this support case resolved? The user will see the resolution note and updated case status.')) return
    setBusyId(item.id)
    setActionError('')
    try {
      await updateAdminSupportCase(item.id, {
        status,
        resolution_note: notes[item.id] || '',
      })
      reload()
    } catch (err) {
      setActionError(err.message)
    } finally {
      setBusyId('')
    }
  }

  return (
    <AdminShell
      title="Support cases"
      description="Triage user-reported operational issues, assign ownership, record a resolution, and keep the user-facing case history current."
    >
      <section className="rounded-[14px] border border-line bg-white shadow-panel">
        <div className="flex flex-col gap-3 border-b border-line p-4 lg:flex-row lg:items-center">
          <label className="relative min-w-0 flex-1">
            <Search size={15.5} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              value={query}
              onChange={(event) => { setQuery(event.target.value); setActionError('') }}
              aria-label="Search support cases"
              placeholder="Search subject, message, user, email or class"
              className="focus-ring h-10 w-full rounded-control border border-line bg-white pl-9 pr-3 text-[12px] text-ink outline-none"
            />
          </label>
          <select
            value={filter}
            onChange={(event) => { setFilter(event.target.value); setActionError('') }}
            aria-label="Filter support cases"
            className="focus-ring h-10 rounded-control border border-line bg-white px-3 text-[12px] text-[#42516A]"
          >
            <option value="active">Open + in progress</option>
            <option value="open">Open only</option>
            <option value="in_progress">In progress</option>
            <option value="resolved">Resolved</option>
            <option value="all">All cases</option>
          </select>
        </div>

        {actionError ? <FeedbackToast message={actionError} tone="error" onDismiss={() => setActionError('')} /> : null}

        <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
          <p className="text-[11px] font-medium text-muted">{state === 'ready' ? payload.count + ' support cases' : state === 'error' ? 'Case count unavailable' : 'Checking cases…'}</p>
          <p className="text-[10px] text-muted">Every status change is audited</p>
        </div>

        {state === 'ready' && payload.results.length ? (
          <div className="divide-y divide-line">
            {payload.results.map((item) => {
              const busy = busyId === item.id
              return (
                <article key={item.id} className="p-4 sm:p-5">
                  <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-[14px] font-semibold text-ink">{item.subject}</h2>
                        <span className={'rounded-full px-2 py-1 text-[10px] font-semibold ' + tone(item.status)}>{label(item.status)}</span>
                      </div>
                      <p className="mt-1 text-[11px] text-muted">
                        {item.created_by.name} · {item.created_by.email} · {item.category}
                        {item.classroom ? ' · ' + item.classroom.name : ''}
                      </p>
                      <p className="mt-3 whitespace-pre-wrap text-[12px] leading-5 text-[#42516A]">{item.message}</p>
                      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-muted">
                        <span>Opened {formatDate(item.created_at)}</span>
                        <span>Updated {formatDate(item.updated_at)}</span>
                        {item.assigned_to?.name ? <span>Owner: {item.assigned_to.name}</span> : null}
                      </div>
                    </div>

                    <div className="w-full shrink-0 xl:w-[340px]">
                      <label className="block">
                        <span className="text-[10px] font-semibold uppercase tracking-[0.05em] text-muted">Resolution / operator note</span>
                        <textarea
                          rows={4}
                          value={notes[item.id] || ''}
                          onChange={(event) => {
                            setNotes((current) => ({ ...current, [item.id]: event.target.value }))
                            setActionError('')
                          }}
                          maxLength={5000}
                          className="focus-ring mt-1.5 w-full resize-y rounded-control border border-line bg-white px-3 py-2 text-[11px] leading-5 text-ink outline-none"
                          placeholder="Required before resolving"
                        />
                      </label>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {item.status !== 'in_progress' ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => updateCase(item, 'in_progress')}
                            className="focus-ring inline-flex h-8 items-center gap-1.5 rounded-control border border-line bg-white px-2.5 text-[10px] font-semibold text-[#42516A] hover:bg-subtle disabled:opacity-50"
                          >
                            <Wrench size={13} />
                            Take case
                          </button>
                        ) : null}
                        {item.status !== 'resolved' ? (
                          <button
                            type="button"
                            disabled={busy || !(notes[item.id] || '').trim()}
                            onClick={() => updateCase(item, 'resolved')}
                            className="focus-ring inline-flex h-8 items-center gap-1.5 rounded-control bg-brand px-2.5 text-[10px] font-semibold text-white hover:bg-brand-strong disabled:opacity-50"
                          >
                            <CheckCircle2 size={13} />
                            Resolve
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => updateCase(item, 'open')}
                            className="focus-ring h-8 rounded-control border border-line bg-white px-2.5 text-[10px] font-semibold text-[#42516A] hover:bg-subtle disabled:opacity-50"
                          >
                            Reopen
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        ) : (
          <AdminListState state={state === 'ready' ? 'empty' : state}
            error={error} filtered={filtered} filteredTitle="No cases in this view"
            emptyTitle="No support cases yet"
            emptyDescription="New cases from users will appear here."
            onRetry={reload} onClear={() => { setFilter('all'); setQuery('') }} />
        )}
      </section>
    </AdminShell>
  )
}

export default AdminSupportCasesPage
