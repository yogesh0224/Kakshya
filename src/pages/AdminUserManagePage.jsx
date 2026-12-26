import FeedbackToast from '../components/FeedbackToast'
import { confirmAction } from '../lib/feedback.js'
import { useEffect, useState } from 'react'
import { ArrowLeft, KeyRound, Save, ShieldCheck } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import AdminShell from '../components/AdminShell'
import EmergencyBoardRecoveryPanel from '../components/EmergencyBoardRecoveryPanel'
import { fetchAdminUser, resetManagedPassword, updateAdminUser } from '../lib/adminApi'

function AdminUserManagePage() {
  const { userId } = useParams()
  const [user, setUser] = useState(null)
  const [form, setForm] = useState({ name: '', email: '', username: '' })
  const [temporaryPassword, setTemporaryPassword] = useState('')
  const [issuedPassword, setIssuedPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function load() {
    try {
      const payload = await fetchAdminUser(userId)
      setUser(payload)
      setForm({
        name: payload.name || '',
        email: payload.email || '',
        username: payload.username || '',
      })
      setError('')
    } catch (err) {
      setError(err.message)
    }
  }

  useEffect(() => {
    load()
  }, [userId])

  async function saveIdentity(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const updated = await updateAdminUser(userId, form)
      setUser(updated)
      setForm({
        name: updated.name || '',
        email: updated.email || '',
        username: updated.username || '',
      })
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function patchAccess(patch) {
    if (busy) return
    if (patch.teaching_enabled === false && !await confirmAction('Disable teaching privileges for ' + (user?.name || user?.username) + '? Issued institution teaching PINs will be revoked.')) return
    if (patch.is_active === false && !await confirmAction('Deactivate account for ' + (user?.name || user?.username) + '? This user will no longer be able to sign in. Issued institution teaching PINs will be revoked. Unfinished lessons will not be deleted.')) return
    setBusy(true)
    setError('')
    try {
      const updated = await updateAdminUser(userId, patch)
      setUser(updated)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function resetPassword() {
    if (busy) return
    if (!await confirmAction('Issue a new temporary password? Existing signed-in sessions for this account will stop working.')) return
    setBusy(true)
    setError('')
    setIssuedPassword('')
    try {
      const payload = await resetManagedPassword(userId, temporaryPassword)
      setIssuedPassword(payload.temporary_password)
      setTemporaryPassword('')
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AdminShell
      title={user ? 'Manage ' + (user.name || user.username) : 'Manage account'}
      description="Update account identity, teaching access, availability, and temporary credentials. Staff privilege changes stay in Django administration."
    >
      <Link to="/staff-console-9f3c2a71/users" className="focus-ring mb-4 inline-flex items-center gap-1.5 text-[11px] font-semibold text-brand hover:underline">
        <ArrowLeft size={13.5} /> Back to accounts
      </Link>

      {error ? <FeedbackToast tone="error" message={error} onDismiss={() => setError('')} /> : null}

      {user ? (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(330px,.65fr)] xl:items-start">
          <section className="rounded-[14px] border border-line bg-white p-5 shadow-panel">
            <div className="flex items-center gap-2">
              <h2 className="text-[15px] font-semibold text-ink">Identity</h2>
              {user.is_staff ? <ShieldCheck size={14} className="text-brand" /> : null}
            </div>
            <form onSubmit={saveIdentity} className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="block sm:col-span-2">
                <span className="ui-field-label">Full name</span>
                <input
                  value={form.name}
                  disabled={user.is_staff}
                  onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
                  className="ui-control ui-control-md focus-ring w-full disabled:bg-subtle"
                />
              </label>
              <label className="block">
                <span className="ui-field-label">Email</span>
                <input
                  type="email"
                  value={form.email}
                  disabled={user.is_staff}
                  onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
                  className="ui-control ui-control-md focus-ring w-full disabled:bg-subtle"
                />
              </label>
              <label className="block">
                <span className="ui-field-label">Username</span>
                <input
                  value={form.username}
                  disabled={user.is_staff}
                  onChange={(event) => setForm((current) => ({ ...current, username: event.target.value }))}
                  className="ui-control ui-control-md focus-ring w-full disabled:bg-subtle"
                />
              </label>
              {!user.is_staff ? (
                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    disabled={busy}
                    className="focus-ring inline-flex h-9 items-center gap-1.5 rounded-control bg-brand px-3 text-[11px] font-semibold text-white hover:bg-brand-strong disabled:opacity-50"
                  >
                    <Save size={14} /> Save identity
                  </button>
                </div>
              ) : null}
            </form>
          </section>

          <div className="space-y-4">
            <section className="rounded-[14px] border border-line bg-white p-5 shadow-panel">
              <h2 className="text-[15px] font-semibold text-ink">Access</h2>
              <div className="mt-3 flex flex-wrap gap-2">
                <span className={'rounded-full px-2.5 py-1 text-[10px] font-semibold ' + (user.is_active ? 'bg-success-soft text-success-strong' : 'bg-danger-soft text-danger')}>
                  {user.is_active ? 'Active' : 'Inactive'}
                </span>
                {user.teaching_enabled ? <span className="rounded-full bg-brand-soft px-2.5 py-1 text-[10px] font-semibold text-brand">Teaching enabled</span> : null}
                {user.must_change_password ? <span className="rounded-full bg-attention-soft px-2.5 py-1 text-[10px] font-semibold text-attention-strong">Password change required</span> : null}
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => patchAccess({ teaching_enabled: !user.teaching_enabled })}
                  className="focus-ring h-9 rounded-control border border-line bg-white px-3 text-[11px] font-semibold text-[#42516A] hover:bg-subtle disabled:opacity-50"
                >
                  {user.teaching_enabled ? 'Disable teaching' : 'Enable teaching'}
                </button>
                {!user.is_staff ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => patchAccess({ is_active: !user.is_active })}
                    className="focus-ring h-9 rounded-control border border-line bg-white px-3 text-[11px] font-semibold text-[#42516A] hover:bg-subtle disabled:opacity-50"
                  >
                    {user.is_active ? 'Deactivate account' : 'Reactivate account'}
                  </button>
                ) : null}
              </div>
            </section>

            {user.id === userId && user.is_active === false &&
              <EmergencyBoardRecoveryPanel key={userId} userId={userId} disabled={busy}/>}
            <section className="rounded-[14px] border border-line bg-white p-5 shadow-panel">
              <div className="flex items-center gap-2">
                <KeyRound size={16} className="text-brand" />
                <h2 className="text-[15px] font-semibold text-ink">Reset password</h2>
              </div>
              {user.is_staff ? (
                <p className="mt-2 text-[12px] leading-5 text-muted">
                  Staff credentials are managed through the privileged Django administration workflow.
                </p>
              ) : (
                <>
                  <p className="mt-2 text-[12px] leading-5 text-muted">
                    Leave the field blank to generate a secure temporary password. The user must replace it after sign-in.
                  </p>
                  <input
                    type="password"
                    value={temporaryPassword}
                    onChange={(event) => setTemporaryPassword(event.target.value)}
                    placeholder="Optional temporary password"
                    className="ui-control ui-control-md focus-ring mt-3 w-full"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={resetPassword}
                    className="focus-ring mt-2 h-9 rounded-control border border-danger/20 bg-white px-3 text-[11px] font-semibold text-danger hover:bg-danger-soft disabled:opacity-50"
                  >
                    Issue temporary password
                  </button>
                  {issuedPassword ? (
                    <div className="mt-3 rounded-[10px] border border-attention/20 bg-attention-soft px-3 py-2.5">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.05em] text-attention-strong">Show once</p>
                      <p className="mt-1 break-all font-mono text-[12px] font-semibold text-ink">{issuedPassword}</p>
                    </div>
                  ) : null}
                </>
              )}
            </section>
          </div>
        </div>
      ) : (
        <div className="rounded-[14px] border border-line bg-white p-6 text-[12px] text-muted shadow-panel">Loading account…</div>
      )}
    </AdminShell>
  )
}

export default AdminUserManagePage
