import { useEffect, useState } from 'react'
import { CheckCircle2, Clock3, GraduationCap, XCircle } from 'lucide-react'
import AdminShell from '../components/AdminShell'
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
  const [payload, setPayload] = useState({ count: 0, results: [] })
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    let active = true
    fetchAdminTeachingRequests({ status: filter })
      .then((next) => {
        if (!active) return
        setPayload(next)
        setError('')
      })
      .catch((err) => {
        if (active) setError(err.message)
      })
    return () => {
      active = false
    }
  }, [filter, refreshKey])

  async function resolve(item, decision) {
    if (busyId) return
    if (decision === 'declined' && !window.confirm('Decline the teaching request from ' + item.user.name + '?')) return
    if (decision === 'approved' && !window.confirm('Approve teaching access for ' + item.user.name + '? This enables teacher-only class operations.')) return

    setBusyId(item.id)
    setError('')
    try {
      await resolveAdminTeachingRequest(item.id, decision)
      setRefreshKey((value) => value + 1)
    } catch (err) {
      setError(err.message)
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
              <p className="text-[11px] text-muted">{payload.count} request{payload.count === 1 ? '' : 's'} in this view</p>
            </div>
          </div>
          <select
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            className="focus-ring h-10 rounded-control border border-line bg-white px-3 text-[12px] text-[#42516A]"
          >
            <option value="pending">Pending review</option>
            <option value="approved">Approved</option>
            <option value="declined">Declined</option>
            <option value="all">All requests</option>
          </select>
        </div>

        {error ? (
          <div className="border-b border-danger/20 bg-danger-soft px-4 py-3 text-[12px] font-medium text-danger">{error}</div>
        ) : null}

        {payload.results.length ? (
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
          <div className="flex flex-col items-center px-4 py-12 text-center">
            <span className="grid h-11 w-11 place-items-center rounded-full bg-subtle text-muted">
              <Clock3 size={19} strokeWidth={1.8} />
            </span>
            <p className="mt-3 text-[13px] font-semibold text-ink">No requests here</p>
            <p className="mt-1 text-[12px] text-muted">Teaching requests will appear as users submit onboarding details.</p>
          </div>
        )}
      </section>
    </AdminShell>
  )
}

export default AdminTeachingRequestsPage
