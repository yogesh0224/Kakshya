import FeedbackToast from '../components/FeedbackToast'
import { confirmAction } from '../lib/feedback.js'
import { useState } from 'react'
import { CheckCircle2, GraduationCap, XCircle } from 'lucide-react'
import AdminShell from '../components/AdminShell'
import AdminListState from '../components/AdminListState'
import { useAdminDirectory } from '../lib/useAdminDirectory'
import { fetchAdminTeachingRequests, resolveAdminTeachingRequest } from '../lib/adminApi'

function formatDate(value) {
  if (!value) return '—'
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}

function statusTone(status) {
  if (status === 'approved') return 'bg-success-soft text-success-strong'
  if (status === 'declined') return 'bg-danger-soft text-danger'
  return 'bg-attention-soft text-attention-strong'
}

function AdminTeachingRequestsPage() {
  const [filter, setFilter] = useState('pending')
  const [busyId, setBusyId] = useState('')
  const [actionError, setActionError] = useState('')
  const { payload, state, error, reload } = useAdminDirectory({
    queryKey: filter,
    fetchRecords: () => fetchAdminTeachingRequests({ status: filter }),
  })
  const filtered = filter !== 'all'

  async function resolve(item, decision) {
    if (busyId) return
    if (decision === 'declined' && !await confirmAction('Decline the teaching request from ' + item.user.name + '?')) return
    if (decision === 'approved' && !await confirmAction('Approve teaching access for ' + item.user.name + '? This enables teacher-only class operations.')) return

    setBusyId(item.id)
    setActionError('')
    try {
      await resolveAdminTeachingRequest(item.id, decision)
      reload()
    } catch (err) {
      setActionError(err.message)
    } finally {
      setBusyId('')
    }
  }

  return (
    <AdminShell
      title="Teaching requests"
      description="Review teacher onboarding requests and issue teaching entitlement from the same operational workflow."
    >
      <section className="rounded-[14px] border border-line bg-white shadow-panel">
        <div className="flex flex-col gap-3 border-b border-line p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <span className="grid h-9 w-9 place-items-center rounded-[10px] bg-brand-soft text-brand">
              <GraduationCap size={17} strokeWidth={1.8} />
            </span>
            <div>
              <p className="text-[13px] font-semibold text-ink">Teacher onboarding queue</p>
              <p className="text-[11px] text-muted">{state === 'ready' ? payload.count + ' requests in this view' : state === 'error' ? 'Request count unavailable' : 'Checking requests…'}</p>
            </div>
          </div>
          <select
            value={filter}
            onChange={(event) => { setFilter(event.target.value); setActionError('') }}
            aria-label="Filter teaching requests"
            className="focus-ring h-10 rounded-control border border-line bg-white px-3 text-[12px] text-[#42516A]"
          >
            <option value="pending">Pending review</option>
            <option value="approved">Approved</option>
            <option value="declined">Declined</option>
            <option value="all">All requests</option>
          </select>
        </div>

        {actionError ? (
          <FeedbackToast message={actionError} tone="error" onDismiss={() => setActionError('')} />
        ) : null}

        {state === 'ready' && payload.results.length ? (
          <div className="divide-y divide-line">
            {payload.results.map((item) => {
              const busy = busyId === item.id
              return (
                <article key={item.id} className="p-4 sm:p-5">
                  <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-[14px] font-semibold text-ink">{item.user.name}</h2>
                        <span className={'rounded-full px-2 py-1 text-[10px] font-semibold capitalize ' + statusTone(item.status)}>
                          {item.status}
                        </span>
                        {!item.user.is_active ? (
                          <span className="rounded-full bg-[#EEF1F5] px-2 py-1 text-[10px] font-semibold text-muted">Account inactive</span>
                        ) : null}
                      </div>
                      <p className="mt-1 text-[11px] text-muted">{item.user.email} · @{item.user.username}</p>

                      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                        <div>
                          <p className="text-[10px] font-semibold uppercase tracking-[0.05em] text-muted">Teaching context</p>
                          <p className="mt-1 text-[12px] font-medium text-[#42516A]">{item.teaching_context}</p>
                        </div>
                        <div>
                          <p className="text-[10px] font-semibold uppercase tracking-[0.05em] text-muted">Subjects</p>
                          <p className="mt-1 text-[12px] font-medium text-[#42516A]">{item.subjects}</p>
                        </div>
                        <div>
                          <p className="text-[10px] font-semibold uppercase tracking-[0.05em] text-muted">Learner count</p>
                          <p className="mt-1 text-[12px] font-medium text-[#42516A]">{item.student_count || 'Not provided'}</p>
                        </div>
                        <div>
                          <p className="text-[10px] font-semibold uppercase tracking-[0.05em] text-muted">Contact</p>
                          <p className="mt-1 text-[12px] font-medium text-[#42516A]">{item.phone || item.user.email}</p>
                        </div>
                      </div>

                      {item.note ? (
                        <div className="mt-3 rounded-[10px] bg-[#F8FAFD] px-3 py-2.5">
                          <p className="text-[10px] font-semibold uppercase tracking-[0.05em] text-muted">Note</p>
                          <p className="mt-1 text-[12px] leading-5 text-[#42516A]">{item.note}</p>
                        </div>
                      ) : null}

                      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-muted">
                        <span>Requested {formatDate(item.requested_at)}</span>
                        {item.resolved_at ? <span>Resolved {formatDate(item.resolved_at)}</span> : null}
                      </div>
                    </div>

                    {item.status === 'pending' ? (
                      <div className="flex shrink-0 gap-2 xl:flex-col">
                        <button
                          type="button"
                          disabled={busy || !item.user.is_active}
                          onClick={() => resolve(item, 'approved')}
                          className="focus-ring inline-flex h-9 items-center justify-center gap-1.5 rounded-control bg-brand px-3 text-[11px] font-semibold text-white hover:bg-brand-strong disabled:opacity-45"
                        >
                          <CheckCircle2 size={14} />
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => resolve(item, 'declined')}
                          className="focus-ring inline-flex h-9 items-center justify-center gap-1.5 rounded-control border border-danger/20 bg-white px-3 text-[11px] font-semibold text-danger hover:bg-danger-soft disabled:opacity-45"
                        >
                          <XCircle size={14} />
                          Decline
                        </button>
                      </div>
                    ) : null}
                  </div>
                </article>
              )
            })}
          </div>
        ) : (
          <AdminListState state={state === 'ready' ? 'empty' : state} error={error}
            filtered={filtered} filteredTitle={filter === 'pending' ? 'No requests awaiting review' : 'No requests in this view'}
            emptyTitle="No teaching requests yet"
            emptyDescription="New teaching access requests will appear here."
            onRetry={reload} onClear={() => setFilter('all')} clearLabel="Show all requests" />
        )}
      </section>
    </AdminShell>
  )
}

export default AdminTeachingRequestsPage
