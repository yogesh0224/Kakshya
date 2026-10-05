import { useMemo, useState } from 'react'
import {
  Check,
  Copy,
  KeyRound,
  Power,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react'
import {
  resetStudentCredentialPassword,
  setStudentAccountActive,
} from '../lib/localAuth'

function StudentAccessManagerDialog({ open, account, classItem, onClose, onChanged }) {
  const [copied, setCopied] = useState('')
  const [newPassword, setNewPassword] = useState('')

  const shareText = useMemo(() => {
    if (!account) return ''
    const passwordLine = newPassword ? '\nTemporary password: ' + newPassword : ''
    return [
      'Kakshya managed learner access',
      'Learner: ' + account.name,
      'Class: ' + classItem.title,
      'Username: ' + account.username + passwordLine,
      'Sign in: ' + (typeof window === 'undefined' ? '/auth/login' : window.location.origin + '/auth/login'),
    ].join('\n')
  }, [account, classItem, newPassword])

  if (!open || !account) return null

  async function copy(value, label) {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(label)
      window.setTimeout(() => setCopied(''), 1500)
    } catch {
      setCopied('')
    }
  }

  function resetPassword() {
    const result = resetStudentCredentialPassword(account.id)
    if (!result.ok) return
    setNewPassword(result.credentials.password)
    onChanged?.(result.account)
  }

  function toggleActive() {
    const result = setStudentAccountActive(account.id, account.active === false)
    if (!result.ok) return
    onChanged?.(result.account)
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
        aria-labelledby="student-access-manager-title"
        className="auth-state-enter w-full max-w-[500px] overflow-hidden rounded-[16px] border border-line bg-surface shadow-[0_24px_70px_rgba(16,24,40,0.24)]"
      >
        <header className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.05em] text-brand">Managed learner access</p>
            <h2 id="student-access-manager-title" className="mt-1 text-[20px] font-semibold tracking-[-0.025em] text-ink">
              {account.name}
            </h2>
            <p className="mt-1 text-[11px] text-muted">{classItem.title}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="focus-ring grid h-9 w-9 place-items-center rounded-control text-muted hover:bg-subtle">
            <X size={17} strokeWidth={1.8} />
          </button>
        </header>

        <div className="p-5">
          <div className="rounded-[11px] border border-line bg-[#F8FAFD] p-4">
            <div className="flex items-center gap-2">
              <ShieldCheck size={17} strokeWidth={1.9} className={account.active === false ? 'text-muted' : 'text-success'} />
              <p className="text-[11px] font-semibold text-ink">
                {account.active === false ? 'Access paused' : 'Access active'}
              </p>
            </div>

            <div className="mt-3 flex items-center justify-between gap-3 rounded-[9px] bg-white px-3.5 py-3">
              <div>
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.05em] text-muted">Username</p>
                <p className="mt-1 text-[14px] font-semibold text-ink">{account.username}</p>
              </div>
              <button type="button" onClick={() => copy(account.username, 'username')} className="focus-ring inline-flex h-8 items-center gap-1.5 rounded-[7px] px-2.5 text-[10px] font-semibold text-brand hover:bg-brand-soft">
                {copied === 'username' ? <Check size={13} /> : <Copy size={13} />}
                {copied === 'username' ? 'Copied' : 'Copy'}
              </button>
            </div>

            {newPassword ? (
              <div className="auth-state-enter mt-2.5 flex items-center justify-between gap-3 rounded-[9px] border border-attention/20 bg-attention-soft/60 px-3.5 py-3">
                <div>
                  <p className="text-[10.5px] font-semibold uppercase tracking-[0.05em] text-attention-strong">New temporary password</p>
                  <p className="mt-1 font-mono text-[14px] font-semibold tracking-[0.03em] text-ink">{newPassword}</p>
                </div>
                <button type="button" onClick={() => copy(newPassword, 'password')} className="focus-ring inline-flex h-8 items-center gap-1.5 rounded-[7px] px-2.5 text-[10px] font-semibold text-brand hover:bg-white">
                  {copied === 'password' ? <Check size={13} /> : <Copy size={13} />}
                  {copied === 'password' ? 'Copied' : 'Copy'}
                </button>
              </div>
            ) : null}
          </div>

          <div className="mt-4 grid gap-2">
            <button
              type="button"
              onClick={resetPassword}
              className="focus-ring flex h-10 items-center justify-center gap-2 rounded-control border border-line bg-white text-[10.5px] font-semibold text-brand hover:bg-subtle"
            >
              <RotateCcw size={15} strokeWidth={1.8} />
              Reset temporary password
            </button>

            {newPassword ? (
              <button
                type="button"
                onClick={() => copy(shareText, 'all')}
                className="focus-ring flex h-10 items-center justify-center gap-2 rounded-control border border-brand/30 bg-brand-soft/30 text-[10.5px] font-semibold text-brand hover:bg-brand-soft"
              >
                {copied === 'all' ? <Check size={15} /> : <KeyRound size={15} strokeWidth={1.8} />}
                {copied === 'all' ? 'Login details copied' : 'Copy updated login details'}
              </button>
            ) : null}

            <button
              type="button"
              onClick={toggleActive}
              className={
                'focus-ring flex h-10 items-center justify-center gap-2 rounded-control border text-[10.5px] font-semibold ' +
                (account.active === false
                  ? 'border-success/30 bg-success-soft text-success-strong hover:bg-success-soft'
                  : 'border-danger/20 bg-white text-danger hover:bg-danger-soft')
              }
            >
              <Power size={15} strokeWidth={1.8} />
              {account.active === false ? 'Restore managed account' : 'Pause managed account'}
            </button>
          </div>

          <p className="mt-4 text-[10.5px] leading-[15px] text-muted">
            These credential controls apply only to a teacher-provisioned managed account. Normal Kakshya accounts manage their own credentials. Production must store password hashes and enforce this boundary on the backend.
          </p>
        </div>
      </section>
    </div>
  )
}

export default StudentAccessManagerDialog
