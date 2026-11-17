import { useEffect, useState } from 'react'
import { Search, ShieldCheck, UserPlus } from 'lucide-react'
import { Link } from 'react-router-dom'
import AdminShell from '../components/AdminShell'
import { fetchAdminUsers, updateAdminUser } from '../lib/adminApi'
import { getAuthSession } from '../lib/localAuth'

function formatDate(value) {
  if (!value) return 'Never'
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(value))
}

function AdminUsersPage() {
  const session = getAuthSession()
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [teachingFilter, setTeachingFilter] = useState('all')
  const [payload, setPayload] = useState({ count: 0, results: [] })
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    let active = true
    const timer = setTimeout(() => {
      fetchAdminUsers({ query, status: statusFilter, teaching: teachingFilter })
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
  }, [query, statusFilter, teachingFilter])

  async function patchUser(user, patch) {
    if (busyId) return
    if (patch.is_active === false && !window.confirm('Deactivate ' + (user.name || user.email) + '? They will lose access to Kakshya.')) return
    if (patch.teaching_enabled === false && !window.confirm('Disable teaching access for ' + (user.name || user.email) + '?')) return

    setBusyId(user.id)
    setError('')
    try {
      const updated = await updateAdminUser(user.id, patch)
      setSuccess('Account access change saved for ' + (updated.name || updated.username || user.email) + '.')
      setPayload((current) => ({
        ...current,
        results: current.results.map((item) => (item.id === updated.id ? updated : item)),
      }))
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId('')
    }
  }

  return (
    <AdminShell
      title="Accounts"
      description="Manage account availability and teaching entitlement. Staff privileges remain intentionally controlled through Django administration."
    >
      <div className="mb-4 flex justify-end">
        <Link
          to="/staff-console-9f3c2a71/users/new"
          className="focus-ring inline-flex h-9 items-center gap-1.5 rounded-control bg-brand px-3 text-[11px] font-semibold text-white hover:bg-brand-strong"
        >
          <UserPlus size={14.5} />
          Create account
        </Link>
      </div>

      <section className="rounded-[14px] border border-line bg-white shadow-panel">
        <div className="flex flex-col gap-3 border-b border-line p-4 lg:flex-row lg:items-center">
          <label className="relative min-w-0 flex-1">
            <Search size={15.5} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search name, email or username"
              className="focus-ring h-10 w-full rounded-control border border-line bg-white pl-9 pr-3 text-[12px] text-ink outline-none"
            />
          </label>
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="focus-ring h-10 rounded-control border border-line bg-white px-3 text-[12px] text-[#42516A]">
            <option value="all">All accounts</option>
            <option value="active">Active only</option>
            <option value="inactive">Inactive only</option>
          </select>
          <select value={teachingFilter} onChange={(event) => setTeachingFilter(event.target.value)} className="focus-ring h-10 rounded-control border border-line bg-white px-3 text-[12px] text-[#42516A]">
            <option value="all">All teaching states</option>
            <option value="enabled">Teaching enabled</option>
            <option value="disabled">Teaching disabled</option>
          </select>
        </div>

        {error ? <div role="alert" className="border-b border-danger/20 bg-danger-soft px-4 py-3 text-[12px] font-medium text-danger">{error}</div> : null}
        {success && !error ? <p role="status" className="border-b border-success/20 bg-success-soft px-4 py-3 text-[12px] font-medium text-success-strong">{success}</p> : null}

        <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
          <p className="text-[11px] font-medium text-muted">{payload.count} account{payload.count === 1 ? '' : 's'}</p>
          <p className="text-[10px] text-muted">Showing up to 200</p>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-[980px] w-full text-left">
            <thead className="bg-[#F8FAFD] text-[10px] font-semibold uppercase tracking-[0.06em] text-muted">
              <tr>
                <th className="px-4 py-2.5">Account</th>
                <th className="px-4 py-2.5">Access</th>
                <th className="px-4 py-2.5">Class activity</th>
                <th className="px-4 py-2.5">Joined</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {payload.results.map((user) => {
                const isSelf = user.id === session?.userId
                const busy = busyId === user.id
                return (
                  <tr key={user.id} className={!user.is_active ? 'bg-[#FBFCFE]' : ''}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-subtle text-[11px] font-semibold text-[#42516A]">
                          {(user.name || user.email || '?').slice(0, 1).toUpperCase()}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-[12px] font-semibold text-ink">{user.name || user.username}</p>
                            {user.is_staff ? <ShieldCheck size={13} className="shrink-0 text-brand" aria-label="Staff account" /> : null}
                          </div>
                          <p className="mt-0.5 truncate text-[11px] text-muted">{user.email || user.username}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        <span className={'rounded-full px-2 py-1 text-[10px] font-semibold ' + (user.is_active ? 'bg-success-soft text-success-strong' : 'bg-danger-soft text-danger')}>
                          {user.is_active ? 'Active' : 'Inactive'}
                        </span>
                        {user.teaching_enabled ? (
                          <span className="rounded-full bg-brand-soft px-2 py-1 text-[10px] font-semibold text-brand">Teaching</span>
                        ) : null}
                        {user.is_staff ? (
                          <span className="rounded-full bg-[#EEF1F5] px-2 py-1 text-[10px] font-semibold text-[#42516A]">Operator</span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-[11px] text-[#42516A]">
                      <p>{user.created_class_count} created · {user.teaching_class_count} teaching</p>
                      <p className="mt-0.5 text-muted">{user.learning_class_count} learning</p>
                    </td>
                    <td className="px-4 py-3 text-[11px] text-muted">
                      <p>{formatDate(user.date_joined)}</p>
                      <p className="mt-0.5">Last login: {formatDate(user.last_login)}</p>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-2">
                        <Link
                          to={'/staff-console-9f3c2a71/users/' + user.id}
                          className="focus-ring inline-flex h-8 items-center rounded-control border border-line bg-white px-2.5 text-[11px] font-semibold text-brand hover:bg-brand-soft"
                        >
                          Manage
                        </Link>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => patchUser(user, { teaching_enabled: !user.teaching_enabled })}
                          className="focus-ring h-8 rounded-control border border-line bg-white px-2.5 text-[11px] font-semibold text-[#42516A] hover:bg-subtle disabled:opacity-50"
                        >
                          {user.teaching_enabled ? 'Disable teaching' : 'Enable teaching'}
                        </button>
                        <button
                          type="button"
                          disabled={busy || user.is_staff || (isSelf && user.is_active)}
                          onClick={() => patchUser(user, { is_active: !user.is_active })}
                          className={'focus-ring h-8 rounded-control px-2.5 text-[11px] font-semibold disabled:cursor-not-allowed disabled:opacity-40 ' + (user.is_active ? 'border border-danger/20 bg-white text-danger hover:bg-danger-soft' : 'border border-success/20 bg-white text-success-strong hover:bg-success-soft')}
                        >
                          {user.is_active ? 'Deactivate' : 'Reactivate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {!payload.results.length && !error ? (
          <div className="px-4 py-8 text-center text-[12px] text-muted">No accounts match these filters.</div>
        ) : null}
      </section>
    </AdminShell>
  )
}

export default AdminUsersPage
