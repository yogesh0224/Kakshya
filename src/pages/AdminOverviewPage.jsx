import { useEffect, useState } from 'react'
import {
  BookOpen,
  Building2,
  Database,
  FileText,
  ClipboardList,
  GraduationCap,
  Radio,
  School,
  UsersRound,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import AdminShell from '../components/AdminShell'
import { fetchAdminOverview, formatAdminBytes } from '../lib/adminApi'

function formatDate(value) {
  if (!value) return '—'
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}

function MetricCard({ label, value, detail, icon: Icon, to }) {
  const Surface = to ? Link : 'div'
  return (
    <Surface to={to}
      className={'rounded-[14px] border border-line bg-white p-4 shadow-panel ' +
        (to ? 'focus-ring transition-colors hover:border-brand/40 hover:bg-brand-soft/20' : '')}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[12px] font-medium text-muted">{label}</p>
          <p className="mt-2 text-[26px] font-semibold tracking-[-0.04em] text-ink">{value}</p>
          <p className="mt-1 text-[11px] leading-4 text-muted">{detail}</p>
        </div>
        <span className="grid h-9 w-9 place-items-center rounded-[10px] bg-brand-soft text-brand">
          <Icon size={17} strokeWidth={1.8} />
        </span>
      </div>
    </Surface>
  )
}

function AdminOverviewPage() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    fetchAdminOverview()
      .then((payload) => {
        if (active) setData(payload)
      })
      .catch((err) => {
        if (active) setError(err.message)
      })
    return () => {
      active = false
    }
  }, [])

  const totals = data?.totals || {}

  return (
    <AdminShell
      title="Platform overview"
      description="Operational visibility across Kakshya accounts, classes, live teaching and stored learning context."
    >
      {error ? (
        <div className="rounded-[12px] border border-danger/20 bg-danger-soft px-4 py-3 text-[12px] font-medium text-danger">
          {error}
        </div>
      ) : null}

      {!data && !error ? (
        <div className="rounded-[14px] border border-line bg-white p-6 text-[13px] text-muted shadow-panel">Loading platform activity…</div>
      ) : null}

      {data ? (
        <>
          <section aria-label="Platform priorities" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard label="Pending teacher requests" value={totals.pending_teaching_requests ?? 0}
              detail="Review teaching access" icon={GraduationCap}
              to="/staff-console-9f3c2a71/teaching" />
            <MetricCard label="Open support cases" value={totals.open_support_cases ?? 0}
              detail="Open support queue" icon={ClipboardList}
              to="/staff-console-9f3c2a71/support" />
            <MetricCard label="Institutions" value={totals.institutions ?? 0}
              detail="Manage institution records" icon={Building2}
              to="/staff-console-9f3c2a71/subscriptions" />
            <MetricCard label="Live now" value={totals.active_sessions ?? 0}
              detail="Active teaching sessions" icon={Radio} />
          </section>

          <details className="mt-3 rounded-xl border border-line bg-white">
            <summary className="focus-ring cursor-pointer px-4 py-3 text-[12px] font-semibold text-ink">
              More platform statistics
            </summary>
            <div className="grid gap-3 border-t border-line p-3 sm:grid-cols-2 xl:grid-cols-3">
              <MetricCard label="Accounts" value={totals.users ?? 0}
                detail={(totals.active_users ?? 0) + ' active accounts'} icon={UsersRound} />
              <MetricCard label="Teaching access" value={totals.teaching_enabled ?? 0}
                detail={(totals.staff_users ?? 0) + ' platform operators'} icon={GraduationCap} />
              <MetricCard label="Classes" value={totals.classrooms ?? 0}
                detail={(totals.active_studentships ?? 0) + ' active student memberships'} icon={School} />
              <MetricCard label="Resources" value={totals.resources ?? 0}
                detail={(totals.library_assets ?? 0) + ' reusable library assets'} icon={FileText} />
              <MetricCard label="Class Memories" value={totals.class_memories ?? 0}
                detail="Committed teaching memories" icon={BookOpen} />
              <MetricCard label="Stored files" value={formatAdminBytes(totals.asset_bytes)}
                detail="Uploaded resource storage" icon={Database} />
            </div>
          </details>

          <div className={'mt-4 grid gap-4 ' +
            (data.active_sessions.length ? 'xl:grid-cols-[1.08fr_.92fr]' : '')}>
            <section className="overflow-hidden rounded-[14px] border border-line bg-white shadow-panel">
              <div className="flex min-h-[54px] items-center justify-between border-b border-line px-4">
                <div>
                  <h2 className="text-[15px] font-semibold text-ink">Recent accounts</h2>
                  <p className="text-[11px] text-muted">Newest Kakshya registrations</p>
                </div>
                <Link to="/staff-console-9f3c2a71/users" className="focus-ring rounded-[7px] px-2 py-1 text-[12px] font-semibold text-brand hover:bg-brand-soft">View accounts</Link>
              </div>
              <div className="divide-y divide-line">
                {data.recent_users.map((user) => (
                  <div key={user.id} className="flex items-center gap-3 px-4 py-3">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-subtle text-[11px] font-semibold text-[#42516A]">
                      {(user.name || user.email || '?').slice(0, 1).toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12px] font-semibold text-ink">{user.name || user.username}</p>
                      <p className="truncate text-[11px] text-muted">{user.email}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-[11px] font-medium text-[#42516A]">{user.teaching_enabled ? 'Teaching enabled' : 'Account'}</p>
                      <p className="mt-0.5 text-[10px] text-muted">{formatDate(user.date_joined)}</p>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {data.active_sessions.length > 0 ? (
            <section className="overflow-hidden rounded-[14px] border border-line bg-white shadow-panel">
              <div className="flex min-h-[54px] items-center justify-between border-b border-line px-4">
                <div>
                  <h2 className="text-[15px] font-semibold text-ink">Live teaching</h2>
                  <p className="text-[11px] text-muted">Sessions active right now</p>
                </div>
              </div>
              <div className="divide-y divide-line">
                  {data.active_sessions.map((session) => (
                    <div key={session.id} className="px-4 py-3">
                      <div className="flex items-center justify-between gap-3">
                        <p className="truncate text-[12px] font-semibold text-ink">{session.classroom_name}</p>
                        <span className="rounded-full bg-success-soft px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.04em] text-success-strong">Live</span>
                      </div>
                      <p className="mt-1 text-[11px] text-muted">{session.started_by.name} · {session.mode}</p>
                      <p className="mt-0.5 text-[10px] text-muted">Started {formatDate(session.started_at)}</p>
                    </div>
                  ))}
              </div>
            </section>
            ) : null}
          </div>

          {data.recent_classes.length > 0 ? (
          <section className="mt-4 overflow-hidden rounded-[14px] border border-line bg-white shadow-panel">
            <div className="flex min-h-[54px] items-center justify-between border-b border-line px-4">
              <div>
                <h2 className="text-[15px] font-semibold text-ink">Recent classes</h2>
                <p className="text-[11px] text-muted">Newest teaching spaces on the platform</p>
              </div>
              <Link to="/staff-console-9f3c2a71/classes" className="focus-ring rounded-[7px] px-2 py-1 text-[12px] font-semibold text-brand hover:bg-brand-soft">View classes</Link>
            </div>
            <div className="overflow-x-auto">
              <table role="table" className="staff-records min-w-full text-left">
                <thead role="rowgroup" className="bg-[#F8FAFD] text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
                  <tr role="row">
                    <th role="columnheader" scope="col" className="px-4 py-2.5">Class</th>
                    <th role="columnheader" scope="col" className="px-4 py-2.5">Teacher</th>
                    <th role="columnheader" scope="col" className="px-4 py-2.5">Students</th>
                    <th role="columnheader" scope="col" className="px-4 py-2.5">Resources</th>
                    <th role="columnheader" scope="col" className="px-4 py-2.5">Created</th>
                  </tr>
                </thead>
                <tbody role="rowgroup" className="divide-y divide-line text-[13px]">
                  {data.recent_classes.map((item) => (
                    <tr role="row" key={item.id}>
                      <td role="cell" data-label="Class" className="px-4 py-3">
                        <p className="font-semibold text-ink">{item.name}</p>
                        <p className="mt-0.5 text-[12px] text-muted">{item.subject || item.institution || item.class_code}</p>
                      </td>
                      <td role="cell" data-label="Teacher" className="px-4 py-3 text-[#42516A]">{item.created_by.name}</td>
                      <td role="cell" data-label="Students" className="px-4 py-3 text-[#42516A]">{item.student_count}</td>
                      <td role="cell" data-label="Resources" className="px-4 py-3 text-[#42516A]">{item.resource_count}</td>
                      <td role="cell" data-label="Created" className="px-4 py-3 text-[12px] text-muted">{formatDate(item.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          ) : null}
        </>
      ) : null}
    </AdminShell>
  )
}

export default AdminOverviewPage
