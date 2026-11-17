import { useEffect, useState } from 'react'
import { CheckCircle2, KeyRound, UserPlus } from 'lucide-react'
import { Link } from 'react-router-dom'
import AdminShell from '../components/AdminShell'
import { createManagedAccount, fetchAdminInstitutions } from '../lib/adminApi'

function AdminAccountCreatePage() {
  const [mode, setMode] = useState('student')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [username, setUsername] = useState('')
  const [institutionId, setInstitutionId] = useState('')
  const [temporaryPassword, setTemporaryPassword] = useState('')
  const [teachingEnabled, setTeachingEnabled] = useState(false)
  const [institutions, setInstitutions] = useState([])
  const [created, setCreated] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    fetchAdminInstitutions()
      .then((payload) => setInstitutions((payload.results || []).filter((item) => item.active)))
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    const teacher = mode === 'teacher'
    setTeachingEnabled(teacher)
    if (!teacher) setInstitutionId('')
  }, [mode])

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setCreated(null)

    try {
      const result = await createManagedAccount({
        name,
        email,
        username,
        account_mode: mode,
        teaching_enabled: teachingEnabled,
        institution_id: institutionId,
        ...(temporaryPassword ? { temporary_password: temporaryPassword } : {}),
      })
      setCreated(result)
      setName('')
      setEmail('')
      setUsername('')
      setInstitutionId('')
      setTemporaryPassword('')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AdminShell
      title="Create managed account"
      description="Provision a learner or teacher account. Kakshya can generate a temporary password that the user must replace after first sign-in."
    >
      <div className="grid gap-4 xl:grid-cols-[minmax(0,.9fr)_minmax(320px,.55fr)] xl:items-start">
        <section className="rounded-[14px] border border-line bg-white p-5 shadow-panel">
          <form onSubmit={submit} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="ui-field-label">Initial account use</span>
                <select
                  value={mode}
                  onChange={(event) => setMode(event.target.value)}
                  className="ui-control ui-control-md focus-ring w-full"
                >
                  <option value="student">Student / learner</option>
                  <option value="teacher">Teacher</option>
                </select>
              </label>

              <label className="block">
                <span className="ui-field-label">Full name *</span>
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  required
                  maxLength={150}
                  className="ui-control ui-control-md focus-ring w-full"
                  placeholder="Full name"
                />
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="ui-field-label">Email</span>
                <input
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="ui-control ui-control-md focus-ring w-full"
                  placeholder="Optional if username is provided"
                />
              </label>

              <label className="block">
                <span className="ui-field-label">Username</span>
                <input
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  className="ui-control ui-control-md focus-ring w-full"
                  placeholder="Required when there is no email"
                />
              </label>
            </div>

            {mode === 'teacher' ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="ui-field-label">Institution</span>
                  <select
                    value={institutionId}
                    onChange={(event) => setInstitutionId(event.target.value)}
                    className="ui-control ui-control-md focus-ring w-full"
                  >
                    <option value="">Independent teacher</option>
                    {institutions.map((item) => (
                      <option key={item.id} value={item.id}>{item.name}</option>
                    ))}
                  </select>
                </label>

                <label className="flex min-h-[44px] items-center gap-2 rounded-control border border-line bg-[#F8FAFD] px-3 sm:mt-[21px]">
                  <input
                    type="checkbox"
                    checked={teachingEnabled}
                    onChange={(event) => setTeachingEnabled(event.target.checked)}
                  />
                  <span className="text-[12px] font-medium text-[#42516A]">Enable teaching immediately</span>
                </label>
              </div>
            ) : null}

            <label className="block">
              <span className="ui-field-label">Temporary password</span>
              <input
                type="password"
                value={temporaryPassword}
                onChange={(event) => setTemporaryPassword(event.target.value)}
                className="ui-control ui-control-md focus-ring w-full"
                placeholder="Leave blank to generate securely"
              />
              <span className="mt-1 block text-[10px] text-muted">
                Kakshya never reveals an existing password. This temporary credential is shown once after creation.
              </span>
            </label>

            {error ? <p className="ui-field-error">{error}</p> : null}

            <button
              type="submit"
              disabled={busy || !name.trim() || (!email.trim() && !username.trim())}
              className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong disabled:opacity-50"
            >
              <UserPlus size={15.5} strokeWidth={1.9} />
              {busy ? 'Creating…' : 'Create account'}
            </button>
          </form>
        </section>

        <aside className="rounded-[14px] border border-line bg-white p-5 shadow-panel">
          {created ? (
            <div>
              <span className="grid h-10 w-10 place-items-center rounded-[10px] bg-success-soft text-success">
                <CheckCircle2 size={19} strokeWidth={1.9} />
              </span>
              <h2 className="mt-3 text-[15px] font-semibold text-ink">Account created</h2>
              <p className="mt-1 text-[12px] leading-5 text-muted">
                Share these credentials through an appropriate private channel. The temporary password must be replaced at first sign-in.
              </p>

              <div className="mt-4 space-y-2 rounded-[11px] border border-line bg-[#F8FAFD] p-3">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.05em] text-muted">Sign-in</p>
                  <p className="mt-1 break-all font-mono text-[12px] font-semibold text-ink">
                    {created.account.email || created.account.username}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.05em] text-muted">Temporary password</p>
                  <p className="mt-1 break-all font-mono text-[12px] font-semibold text-ink">{created.temporary_password}</p>
                </div>
              </div>

              <Link
                to={'/staff-console-9f3c2a71/users/' + created.account.id}
                className="focus-ring mt-4 inline-flex h-9 items-center rounded-control border border-line bg-white px-3 text-[11px] font-semibold text-brand hover:bg-brand-soft"
              >
                Manage this account
              </Link>
            </div>
          ) : (
            <div>
              <span className="grid h-10 w-10 place-items-center rounded-[10px] bg-brand-soft text-brand">
                <KeyRound size={19} strokeWidth={1.8} />
              </span>
              <h2 className="mt-3 text-[15px] font-semibold text-ink">Credential safety</h2>
              <p className="mt-1 text-[12px] leading-5 text-muted">
                Admins can create or replace a temporary password, but cannot retrieve a user’s current password. Passwords remain hashed by Django.
              </p>
            </div>
          )}
        </aside>
      </div>
    </AdminShell>
  )
}

export default AdminAccountCreatePage
