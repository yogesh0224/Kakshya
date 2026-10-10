import { useEffect, useState } from 'react'
import { Check, UserPlus, X } from 'lucide-react'
import { addClassMembership } from '../lib/classroomsApi'

function ServerStudentEnrollmentDialog({ open, classItem, onClose, onCreated }) {
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [addedName, setAddedName] = useState('')

  useEffect(() => {
    if (!open) return
    setEmail('')
    setError('')
    setBusy(false)
    setAddedName('')
  }, [open, classItem?.id])

  if (!open) return null

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')

    const result = await addClassMembership(classItem.id, {
      email: email.trim(),
      role: 'student',
    })
    setBusy(false)

    if (!result.ok) {
      setError(result.error)
      return
    }

    setAddedName(result.membership.name || email.trim())
    onCreated?.(result)
  }

  return (
    <div
      className="fixed inset-0 z-[90] grid place-items-center bg-[#101828]/40 px-4 py-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="server-student-enrollment-title"
        className="auth-state-enter w-full max-w-[500px] overflow-hidden rounded-[16px] border border-line bg-surface shadow-[0_24px_70px_rgba(16,24,40,0.24)]"
      >
        <header className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div>
            <p className="ui-label text-brand">Class membership</p>
            <h2 id="server-student-enrollment-title" className="mt-1 text-[20px] font-semibold tracking-[-0.025em] text-ink">
              {addedName ? 'Student added' : 'Add a student'}
            </h2>
            <p className="mt-1 ui-body-sm text-muted">
              {addedName
                ? addedName + ' now has access to ' + classItem.name + '.'
                : 'Add an existing Kakshya account by email.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="focus-ring grid h-9 w-9 shrink-0 place-items-center rounded-control text-muted hover:bg-subtle"
          >
            <X size={17} strokeWidth={1.8} />
          </button>
        </header>

        <div className="p-5">
          {addedName ? (
            <>
              <div className="rounded-row border border-success/25 bg-success-soft/50 p-4">
                <div className="flex items-center gap-2 text-success-strong">
                  <Check size={18} strokeWidth={2} />
                  <p className="ui-label text-ink">{addedName} is enrolled</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="ui-control ui-control-md ui-button focus-ring mt-4 w-full border-brand bg-brand text-white hover:bg-brand-strong"
              >
                Done
              </button>
            </>
          ) : (
            <form onSubmit={submit}>
              <label className="block">
                <span className="ui-field-label">Kakshya account email</span>
                <input
                  type="email"
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value)
                    setError('')
                  }}
                  placeholder="student@example.com"
                  autoComplete="email"
                  required
                  autoFocus
                  className="ui-control ui-control-lg focus-ring w-full placeholder:text-muted"
                />
                <span className="ui-field-help">The learner must already have a Kakshya account.</span>
              </label>

              {error ? (
                <p role="alert" className="ui-field-error mt-4">{error}</p>
              ) : null}

              <button
                type="submit"
                disabled={busy || !email.trim()}
                className="ui-control ui-control-lg ui-button focus-ring mt-5 w-full border-brand bg-brand text-white hover:bg-brand-strong disabled:cursor-not-allowed disabled:opacity-60"
              >
                <UserPlus size={16} strokeWidth={1.9} />
                {busy ? 'Adding…' : 'Add student'}
              </button>

              <p className="mt-3 ui-meta text-muted">
                Creating teacher-managed learner credentials is not migrated yet; this server-backed flow only enrolls existing accounts.
              </p>
            </form>
          )}
        </div>
      </section>
    </div>
  )
}

export default ServerStudentEnrollmentDialog
