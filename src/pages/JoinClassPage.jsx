import { useMemo, useState } from 'react'
import { ArrowRight, CheckCircle2, Hash, Link2, UsersRound } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import BrandMark from '../components/BrandMark'
import { findClassByJoinCode, joinClassByCode, normalizeJoinCode } from '../lib/localMemberships'
import { getUserProfile } from '../lib/localSettings'
import { createStudentJoinSession, getAuthSession } from '../lib/localAuth'

function JoinClassPage() {
  const { code: routeCode = '' } = useParams()
  const navigate = useNavigate()
  const authSession = getAuthSession()
  const studentProfile = getUserProfile('student')
  const [code, setCode] = useState(() => normalizeJoinCode(routeCode))
  const [name, setName] = useState(() =>
    authSession?.role === 'student' ? authSession.name || studentProfile.name || '' : '',
  )
  const [error, setError] = useState('')

  const classItem = useMemo(() => findClassByJoinCode(code), [code])
  const cameFromInviteLink = Boolean(routeCode)

  function submit(event) {
    event.preventDefault()
    const result = joinClassByCode({
      code,
      studentName: name,
      method: cameFromInviteLink ? 'Invite link' : 'Class code',
    })

    if (!result.ok) {
      setError(result.error)
      return
    }

    const session = createStudentJoinSession(name)
    if (!session.ok) {
      setError(session.error)
      return
    }

    navigate('/student/classes/' + result.classItem.id, {
      state: { joinedClass: result.classItem.title },
      replace: true,
    })
  }

  return (
    <main className="min-h-screen bg-[#F6F8FC] px-4 py-8 text-ink sm:px-6">
      <div className="mx-auto w-full max-w-[520px]">
        <div className="flex items-center justify-between">
          <Link to="/auth" aria-label="Kakshya" className="focus-ring rounded-[8px]">
            <BrandMark />
          </Link>
          <Link
            to="/auth/student/login"
            className="focus-ring rounded-[8px] px-2 py-1 text-[11px] font-semibold text-brand hover:bg-brand-soft"
          >
            Student sign in
          </Link>
        </div>

        <section className="mt-8 rounded-[18px] border border-line bg-surface p-5 shadow-panel sm:p-6">
          <span className="grid h-11 w-11 place-items-center rounded-control bg-brand-soft text-brand">
            <UsersRound size={20} strokeWidth={1.8} aria-hidden="true" />
          </span>

          <h1 className="mt-4 text-[28px] font-semibold tracking-[-0.035em]">Join a class</h1>
          <p className="mt-1.5 text-[11.5px] leading-5 text-muted">
            Use the class code or invite link your teacher shared. A personal email address is not required.
          </p>

          <form onSubmit={submit} className="mt-5 space-y-4">
            <label className="block">
              <span className="mb-1.5 block text-[11px] font-semibold text-ink">Class code</span>
              <div className="relative">
                <Hash
                  size={16}
                  strokeWidth={1.8}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-brand"
                  aria-hidden="true"
                />
                <input
                  value={code}
                  onChange={(event) => {
                    setCode(normalizeJoinCode(event.target.value))
                    setError('')
                  }}
                  autoCapitalize="characters"
                  autoComplete="off"
                  inputMode="text"
                  placeholder="e.g. 7K4B9D"
                  className="focus-ring h-11 w-full rounded-control border border-line bg-surface pl-10 pr-3 text-[13px] font-semibold tracking-[0.06em] text-ink outline-none placeholder:font-normal placeholder:tracking-normal placeholder:text-muted hover:border-line-strong"
                />
              </div>
            </label>

            <label className="block">
              <span className="mb-1.5 block text-[11px] font-semibold text-ink">Your name</span>
              <input
                value={name}
                onChange={(event) => {
                  setName(event.target.value)
                  setError('')
                }}
                autoComplete="name"
                placeholder="Enter your name"
                className="focus-ring h-11 w-full rounded-control border border-line bg-surface px-3.5 text-[12px] text-ink outline-none placeholder:text-muted hover:border-line-strong"
              />
              <span className="mt-1.5 block text-[9.8px] text-muted">This is the name your teacher sees in the class roster.</span>
            </label>

            {classItem ? (
              <div className="rounded-row border border-success/25 bg-success-soft/40 p-3.5">
                <div className="flex items-start gap-3">
                  <CheckCircle2 size={18} strokeWidth={1.9} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
                  <div>
                    <p className="text-[11.5px] font-semibold text-ink">{classItem.title}</p>
                    <p className="mt-0.5 text-[9.8px] text-muted">
                      {classItem.subject || classItem.context || 'Class'} · Ready to join
                    </p>
                  </div>
                </div>
              </div>
            ) : code.length >= 6 ? (
              <div className="rounded-row border border-line bg-subtle px-3.5 py-3 text-[10px] text-muted">
                Check the code and try again. Only active classes can be joined.
              </div>
            ) : null}

            {error ? (
              <p role="alert" className="rounded-control bg-danger-soft px-3 py-2.5 text-[10.5px] font-medium text-danger">
                {error}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={!classItem || !name.trim()}
              className="focus-ring inline-flex h-11 w-full items-center justify-center gap-2 rounded-control bg-brand px-4 text-[12px] font-semibold text-white shadow-[0_5px_14px_rgba(21,94,239,0.14)] hover:bg-brand-strong disabled:cursor-not-allowed disabled:opacity-45"
            >
              Join class
              <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
            </button>
          </form>

          <div className="mt-5 flex items-start gap-2 border-t border-line pt-4 text-[9.8px] leading-4 text-muted">
            <Link2 size={14} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden="true" />
            Invite links open this page with the class code already filled in. Repeat entry can reuse the saved membership on this device.
          </div>
        </section>
      </div>
    </main>
  )
}

export default JoinClassPage
