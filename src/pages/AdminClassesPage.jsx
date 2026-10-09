import { useEffect, useState } from 'react'
import { Radio, Search } from 'lucide-react'
import AdminShell from '../components/AdminShell'
import { fetchAdminClasses } from '../lib/adminApi'

function formatDate(value) {
  if (!value) return '—'
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(value))
}

function AdminClassesPage() {
  const [query, setQuery] = useState('')
  const [payload, setPayload] = useState({ count: 0, results: [] })
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    const timer = setTimeout(() => {
      fetchAdminClasses({ query })
        .then((next) => {
          if (!active) return
          setPayload(next)
          setError('')
        })
        .catch((err) => {
          if (active) setError(err.message)
        })
    }, 220)

    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [query])

  return (
    <AdminShell
      title="Classes"
      description="Platform-level oversight of class ownership, participation, teaching activity and persisted learning context."
    >
      <section className="rounded-[14px] border border-line bg-white shadow-panel">
        <div className="border-b border-line p-4">
          <label className="relative block max-w-[520px]">
            <Search size={15.5} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search class, subject, code, institution or teacher"
              className="focus-ring h-10 w-full rounded-control border border-line bg-white pl-9 pr-3 text-[12px] text-ink outline-none"
            />
          </label>
        </div>

        {error ? <div className="border-b border-danger/20 bg-danger-soft px-4 py-3 text-[12px] font-medium text-danger">{error}</div> : null}

        <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
          <p className="text-[11px] font-medium text-muted">{payload.count} class{payload.count === 1 ? '' : 'es'}</p>
          <p className="text-[10px] text-muted">Read-only operational view</p>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-[1020px] w-full text-left">
            <thead className="bg-[#F8FAFD] text-[10px] font-semibold uppercase tracking-[0.06em] text-muted">
              <tr>
                <th className="px-4 py-2.5">Class</th>
                <th className="px-4 py-2.5">Owner</th>
                <th className="px-4 py-2.5">Members</th>
                <th className="px-4 py-2.5">Learning context</th>
                <th className="px-4 py-2.5">Teaching activity</th>
                <th className="px-4 py-2.5">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {payload.results.map((item) => (
                <tr key={item.id}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <p className="text-[12px] font-semibold text-ink">{item.name}</p>
                      {item.active_session_count ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2 py-1 text-[10px] font-semibold text-success-strong">
                          <Radio size={10} /> Live
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted">{item.subject || 'No subject'} · {item.class_code}</p>
                    {item.institution ? <p className="mt-0.5 text-[10px] text-muted">{item.institution}</p> : null}
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-[11px] font-medium text-[#42516A]">{item.created_by.name}</p>
                    <p className="mt-0.5 text-[10px] text-muted">{item.created_by.email}</p>
                  </td>
                  <td className="px-4 py-3 text-[11px] text-[#42516A]">
                    <p>{item.student_count} students</p>
                    <p className="mt-0.5 text-muted">{item.teacher_count} teachers</p>
                  </td>
                  <td className="px-4 py-3 text-[11px] text-[#42516A]">
                    <p>{item.resource_count} resources</p>
                    <p className="mt-0.5 text-muted">{item.memory_count} memories</p>
                  </td>
                  <td className="px-4 py-3 text-[11px] text-[#42516A]">
                    <p>{item.session_count} sessions</p>
                    <p className="mt-0.5 text-muted">Latest: {formatDate(item.latest_session_started_at)}</p>
                  </td>
                  <td className="px-4 py-3 text-[11px] text-muted">{formatDate(item.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {!payload.results.length && !error ? (
          <div className="px-4 py-8 text-center text-[12px] text-muted">No classes match this search.</div>
        ) : null}
      </section>
    </AdminShell>
  )
}

export default AdminClassesPage
