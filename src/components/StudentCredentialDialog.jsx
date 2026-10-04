import { useEffect, useMemo, useState } from 'react'
import {
  Check,
  Copy,
  KeyRound,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react'
import { provisionStudentAccount } from '../lib/localAuth'
import { enrollStudentAccount } from '../lib/localMemberships'

function StudentCredentialDialog({ open, classItem, existingNames = [], onClose, onCreated }) {
  const [name, setName] = useState('')
  const [contact, setContact] = useState('')
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)
  const [copied, setCopied] = useState('')

  useEffect(() => {
    if (!open) return
    setName('')
    setContact('')
    setError('')
    setResult(null)
    setCopied('')
  }, [open, classItem?.id])

  const credentialText = useMemo(() => {
    if (!result) return ''
    return [
      'Kakshya student access',
      'Class: ' + classItem.title,
      'Username: ' + result.credentials.username,
      'Temporary password: ' + result.credentials.password,
      'Sign in: ' + (typeof window === 'undefined' ? '/auth/student/login' : window.location.origin + '/auth/student/login'),
    ].join('\n')
  }, [result, classItem])

  if (!open) return null

  async function copyValue(value, label) {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(label)
      window.setTimeout(() => setCopied(''), 1500)
    } catch {
      setCopied('')
    }
  }

  function createAccess(event) {
    event.preventDefault()
    setError('')

    const normalizedName = name.trim().toLowerCase()
    if (existingNames.some((item) => String(item).trim().toLowerCase() === normalizedName)) {
      setError('This student is already in the class.')
      return
    }

    const provision = provisionStudentAccount({ name, contact })
    if (!provision.ok) {
      setError(provision.error)
      return
    }

    const enrollment = enrollStudentAccount({
      classId: classItem.id,
      classCode: classItem.classCode || classItem.joinCode,
      studentAccount: provision.account,
      method: 'Teacher added',
    })

    if (!enrollment.ok) {
      setError(enrollment.error)
      return
    }

    const next = {
      account: provision.account,
      credentials: provision.credentials,
      membership: enrollment.membership,
    }
    setResult(next)
    onCreated?.(next)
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
        aria-labelledby="student-access-title"
        className="auth-state-enter w-full max-w-[520px] overflow-hidden rounded-[16px] border border-line bg-surface shadow-[0_24px_70px_rgba(16,24,40,0.24)]"
      >
        <header className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.05em] text-brand">Student access</p>
            <h2 id="student-access-title" className="mt-1 text-[20px] font-semibold tracking-[-0.025em] text-ink">
              {result ? 'Credentials ready' : 'Add student'}
            </h2>
            <p className="mt-1 text-[11px] leading-5 text-muted">
              {result
                ? 'Share these credentials privately with the student.'
                : 'Add the student to this class and Kakshya will create their sign-in credentials.'}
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

        {result ? (
          <div className="p-5">
            <div className="rounded-[12px] border border-success/25 bg-success-soft/50 p-4">
              <div className="flex items-center gap-2 text-success-strong">
                <ShieldCheck size={18} strokeWidth={1.9} aria-hidden="true" />
                <p className="text-[12px] font-semibold">{result.account.name} can now sign in</p>
              </div>

              <div className="mt-4 space-y-2.5">
                <div className="flex items-center justify-between gap-3 rounded-[9px] bg-white px-3.5 py-3">
                  <div>
                    <p className="text-[9px] font-semibold uppercase tracking-[0.05em] text-muted">Username</p>
                    <p className="mt-1 text-[14px] font-semibold text-ink">{result.credentials.username}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyValue(result.credentials.username, 'username')}
                    className="focus-ring inline-flex h-8 items-center gap-1.5 rounded-[7px] px-2.5 text-[10px] font-semibold text-brand hover:bg-brand-soft"
                  >
                    {copied === 'username' ? <Check size={13} /> : <Copy size={13} />}
                    {copied === 'username' ? 'Copied' : 'Copy'}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-3 rounded-[9px] bg-white px-3.5 py-3">
                  <div>
                    <p className="text-[9px] font-semibold uppercase tracking-[0.05em] text-muted">Temporary password</p>
                    <p className="mt-1 font-mono text-[14px] font-semibold tracking-[0.03em] text-ink">{result.credentials.password}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyValue(result.credentials.password, 'password')}
                    className="focus-ring inline-flex h-8 items-center gap-1.5 rounded-[7px] px-2.5 text-[10px] font-semibold text-brand hover:bg-brand-soft"
                  >
                    {copied === 'password' ? <Check size={13} /> : <Copy size={13} />}
                    {copied === 'password' ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>
            </div>

            <div className="mt-4 rounded-[10px] bg-[#F8FAFD] px-3.5 py-3 text-[10px] leading-[16px] text-muted">
              The student signs in with this username and password. This prototype stores credentials locally; the backend will later replace this with secure account provisioning.
            </div>

            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => copyValue(credentialText, 'all')}
                className="focus-ring inline-flex h-10 items-center justify-center gap-2 rounded-control border border-brand/30 bg-white text-[11px] font-semibold text-brand hover:bg-brand-soft"
              >
                {copied === 'all' ? <Check size={15} /> : <Copy size={15} />}
                {copied === 'all' ? 'Copied details' : 'Copy login details'}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="focus-ring inline-flex h-10 items-center justify-center rounded-control bg-brand text-[11px] font-semibold text-white hover:bg-brand-strong"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={createAccess} className="p-5">
            <div className="space-y-4">
              <label className="block">
                <span className="mb-1.5 block text-[11px] font-semibold text-ink">Student name</span>
                <div className="relative">
                  <UserPlus size={16} strokeWidth={1.8} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
                  <input
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder="e.g. Sagar Thapa"
                    autoComplete="off"
                    required
                    autoFocus
                    className="focus-ring h-11 w-full rounded-control border border-line bg-white pl-10 pr-3.5 text-[12px] text-ink outline-none placeholder:text-muted"
                  />
                </div>
              </label>

              <label className="block">
                <span className="mb-1.5 block text-[11px] font-semibold text-ink">Phone or email <span className="font-normal text-muted">(optional)</span></span>
                <input
                  value={contact}
                  onChange={(event) => setContact(event.target.value)}
                  placeholder="For teacher reference only"
                  autoComplete="off"
                  className="focus-ring h-11 w-full rounded-control border border-line bg-white px-3.5 text-[12px] text-ink outline-none placeholder:text-muted"
                />
                <span className="mt-1.5 block text-[9.5px] leading-[15px] text-muted">
                  Kakshya does not require a student email to create class access.
                </span>
              </label>
            </div>

            {error ? (
              <p role="alert" className="mt-4 rounded-control border border-danger/15 bg-danger-soft px-3 py-2.5 text-[10px] font-medium text-danger">
                {error}
              </p>
            ) : null}

            <button
              type="submit"
              className="focus-ring mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-control bg-brand text-[11.5px] font-semibold text-white shadow-[0_7px_18px_rgba(21,94,239,0.15)] hover:bg-brand-strong"
            >
              <KeyRound size={16} strokeWidth={1.9} aria-hidden="true" />
              Create student access
            </button>
          </form>
        )}
      </section>
    </div>
  )
}

export default StudentCredentialDialog
