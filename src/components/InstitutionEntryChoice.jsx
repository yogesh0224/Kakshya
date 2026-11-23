import { Link } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Building2, UsersRound } from 'lucide-react'

const secondaryClass = 'focus-ring inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line bg-white px-4 text-[13px] font-semibold text-ink hover:bg-subtle'

export function InstitutionIntentChooser({ onApply, onJoin }) {
  return (
    <div className="institution-step-enter px-5 py-6 sm:px-9 sm:py-8">
      <h2 className="text-[18px] font-semibold tracking-tight text-ink">Choose your path</h2>
      <div className="mt-5 grid gap-3">
        <button type="button" onClick={onApply}
          className="focus-ring group flex w-full items-start gap-4 rounded-2xl border border-brand/25 bg-[#F4F8FF] p-4 text-left transition-colors hover:border-brand/60 hover:bg-[#EDF4FF] sm:p-5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-brand shadow-sm">
            <Building2 size={22} aria-hidden="true"/>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[16px] font-semibold text-ink">Request institution access</span>
            <span className="mt-1 block text-[14px] leading-6 text-[#475569]">
              For institution leaders and authorized representatives.
            </span>
            <span className="mt-3 inline-flex items-center gap-1.5 text-[13px] font-semibold text-brand">
              Start request <ArrowRight size={16} aria-hidden="true"/>
            </span>
          </span>
        </button>
        <button type="button" onClick={onJoin}
          className="focus-ring group flex w-full items-start gap-4 rounded-2xl border border-line bg-white p-4 text-left transition-colors hover:border-[#B9C9E4] hover:bg-subtle sm:p-5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-subtle text-[#475467]">
            <UsersRound size={21} aria-hidden="true"/>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[16px] font-semibold text-ink">Join an institution</span>
            <span className="mt-1 block text-[14px] leading-6 text-[#475569]">
              For teachers and staff invited by an institution.
            </span>
            <span className="mt-3 inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#344054]">
              How invitations work <ArrowRight size={16} aria-hidden="true"/>
            </span>
          </span>
        </button>
      </div>
    </div>
  )
}

export function JoinInstitutionGuide({ onBack, headingRef }) {
  return (
    <div className="institution-step-enter px-5 py-6 sm:px-9 sm:py-8">
      <button type="button" onClick={onBack}
        className="focus-ring inline-flex items-center gap-2 text-[13px] font-semibold text-brand hover:underline">
        <ArrowLeft size={16} aria-hidden="true"/> Back to choices
      </button>
      <span className="mt-7 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-brand">
        <UsersRound size={24} aria-hidden="true"/>
      </span>
      <h2 ref={headingRef} tabIndex={-1} className="mt-5 text-[22px] font-semibold tracking-tight text-ink focus:outline-none">Join your institution</h2>
      <p className="mt-2 text-[14px] leading-6 text-muted">
        Your institution administrator can invite the Kakshya account you already use.
      </p>
      <ol className="mt-6 space-y-4 border-l-2 border-[#DCE7F8] pl-5 text-[14px] leading-6 text-ink">
        <li><span className="font-semibold">1. Share your Kakshya login email</span> with your institution administrator.</li>
        <li><span className="font-semibold">2. Accept the invitation here</span> when it arrives.</li>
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
