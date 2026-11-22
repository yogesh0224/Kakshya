import { Link } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Building2, UsersRound } from 'lucide-react'

const secondaryClass = 'focus-ring inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line bg-white px-4 text-[13px] font-semibold text-ink hover:bg-subtle'

export function InstitutionIntentChooser({ onApply, onJoin }) {
  return (
    <div className="px-5 py-6 sm:px-9 sm:py-8">
            <h2 className="text-[18px] font-semibold tracking-tight text-ink">What would you like to do?</h2>
            <p className="mt-1 text-[13px] leading-6 text-muted">Choose one option to continue.</p>
            <div className="mt-5 grid gap-3">
              <button type="button" onClick={onApply}
                className="focus-ring group flex w-full items-start gap-4 rounded-2xl border border-brand/25 bg-[#F4F8FF] p-4 text-left transition-colors hover:border-brand/60 hover:bg-[#EDF4FF] sm:p-5">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-brand shadow-sm">
                  <Building2 size={22} aria-hidden="true"/>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold text-ink">Set up my school or college</span>
                  <span className="mt-1 block text-[13px] leading-6 text-muted">
                    I'm a principal, owner or authorized representative applying for school access.
                  </span>
                  <span className="mt-3 inline-flex items-center gap-1.5 text-[13px] font-semibold text-brand">
                    Start school application <ArrowRight size={16} aria-hidden="true"/>
                  </span>
                </span>
              </button>
              <button type="button" onClick={onJoin}
                className="focus-ring group flex w-full items-start gap-4 rounded-2xl border border-line bg-white p-4 text-left transition-colors hover:border-[#B9C9E4] hover:bg-subtle sm:p-5">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-subtle text-[#475467]">
                  <UsersRound size={21} aria-hidden="true"/>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold text-ink">Join a school already on Kakshya</span>
                  <span className="mt-1 block text-[13px] leading-6 text-muted">
                    I'm a teacher or staff member joining a school that already uses Kakshya.
                  </span>
                  <span className="mt-3 inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#344054]">
                    See how invitations work <ArrowRight size={16} aria-hidden="true"/>
                  </span>
                </span>
              </button>
            </div>
            <p className="mt-5 text-[12px] leading-5 text-muted">
              School access is reviewed by Kakshya. You won't be charged by choosing either path.
            </p>
          </div>
  )
}

export function JoinInstitutionGuide({ onBack }) {
  return (
    <div className="px-5 py-6 sm:px-9 sm:py-8">
            <button type="button" onClick={onBack}
              className="focus-ring inline-flex items-center gap-2 text-[13px] font-semibold text-brand hover:underline">
              <ArrowLeft size={16} aria-hidden="true"/> Back to choices
            </button>
            <span className="mt-7 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-brand">
              <UsersRound size={24} aria-hidden="true"/>
            </span>
            <h2 className="mt-5 text-[22px] font-semibold tracking-tight text-ink">Get invited by your school</h2>
            <p className="mt-2 text-[14px] leading-6 text-muted">
              You don't need to submit a school application. Your school's owner or coordinator
              can invite the Kakshya account you already use.
            </p>
            <ol className="mt-6 space-y-4 border-l-2 border-[#DCE7F8] pl-5 text-[13px] leading-6 text-ink">
              <li><span className="font-semibold">1. Share your Kakshya login email</span> with your school administrator.</li>
              <li><span className="font-semibold">2. Ask them to send an invitation</span> from their institution's People section.</li>
              <li><span className="font-semibold">3. Return here to accept it.</span> Invitations appear on your Institutions page once issued.</li>
            </ol>
            <div className="mt-7 flex flex-wrap items-center gap-3 border-t border-line pt-5">
              <Link className={secondaryClass} to="/settings/profile">
                Check my account email
              </Link>
              <button type="button" onClick={onBack}
                className="focus-ring text-[13px] font-semibold text-brand hover:underline">
                Choose another path
              </button>
            </div>
          </div>
  )
}
