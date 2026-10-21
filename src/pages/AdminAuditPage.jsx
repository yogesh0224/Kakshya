import { useEffect, useState } from 'react'
import { Search, ShieldCheck } from 'lucide-react'
import AdminShell from '../components/AdminShell'
import { fetchAdminAudit } from '../lib/adminApi'

function formatDate(value) {
  if (!value) return '—'
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'medium',
  }).format(new Date(value))
}

function actionLabel(action) {
  return String(action || '')
    .replace(/[._]/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function AdminAuditPage() {
  const [query, setQuery] = useState('')
  const [payload, setPayload] = useState({ count: 0, results: [] })
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    setLoading(true)
    const timer = setTimeout(() => {
      fetchAdminAudit({ query })
        .then((next) => {
          if (!active) return
          setPayload(next)
          setError('')
          setLoading(false)
        })
        .catch((err) => {
          if (active) {
            setError(err.message)
            setLoading(false)
          }
        })
    }, 180)

    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [query, refreshKey])

  return (
    <AdminShell
      title="Audit log"
      description="Append-only history of sensitive web-console actions. Use this to answer who changed access, reviewed onboarding, or handled a support case."
    >
      <section className="overflow-hidden rounded-[14px] border border-line bg-white shadow-panel">
        <div className="border-b border-line p-4">
          <label className="relative block max-w-[560px]">
            <Search size={15.5} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search operator, target, action summary or ID"
              className="focus-ring h-10 w-full rounded-control border border-line bg-white pl-9 pr-3 text-[12px] text-ink outline-none"
            />
          </label>
        </div>

        {error ? <div role="alert" className="border-b border-danger/20 bg-danger-soft px-4 py-3 text-[12px] font-medium text-danger">
          Could not verify the audit log: {error}
          <button type="button" onClick={() => setRefreshKey((n) => n + 1)} className="focus-ring ml-2 underline">Retry audit log</button>
        </div> : null}

        <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
          <p className="text-[11px] font-medium text-muted">{payload.count} audit event{payload.count === 1 ? '' : 's'}</p>
          <p className="text-[10px] text-muted">Showing newest 300</p>
        </div>

        {loading ? (
          <p role="status" className="px-4 py-10 text-center text-[12px] text-muted">Loading audit events…</p>
        ) : error ? (
          <p className="px-4 py-10 text-center text-[12px] text-muted">Audit history is unavailable; a failed request does not mean there are no events.</p>
        ) : payload.results.length ? (
          <div className="divide-y divide-line">
            {payload.results.map((event) => (
              <article key={event.id} className="flex gap-3 px-4 py-3.5">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[9px] bg-[#EEF1F5] text-[#42516A]">
                  <ShieldCheck size={16} strokeWidth={1.8} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[12px] font-semibold text-ink">{event.summary}</p>
                    <span className="rounded-full bg-subtle px-2 py-1 text-[10px] font-semibold text-[#526077]">{actionLabel(event.action)}</span>
                  </div>
                  <p className="mt-1 text-[11px] text-muted">
                    {event.actor.name} · {event.actor.email}
                  </p>
                  <p className="mt-1 text-[10px] text-muted">
                    {event.target_type}{event.target_id ? ' · ' + event.target_id : ''} · {formatDate(event.created_at)}
                  </p>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="px-4 py-10 text-center text-[12px] text-muted">No admin actions match this search.</div>
        )}
      </section>
    </AdminShell>
  )
}

export default AdminAuditPage
