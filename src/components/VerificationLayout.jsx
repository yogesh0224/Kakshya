import { ArrowLeft, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import BrandMark from './BrandMark'

// A focused layout for email ownership checks. It intentionally leaves the
// authentication API and token handling to the pages using it.
export default function VerificationLayout({
  children,
  title,
  subtitle,
  icon: HeroIcon,
  eyebrow = 'ACCOUNT SECURITY',
  backTo = '/auth/login',
  backLabel = 'Back to sign in',
  tone = 'brand',
}) {
  const iconTone =
    tone === 'success'
      ? 'border-[#BDECD3] bg-[#ECFDF3] text-[#039855]'
      : tone === 'danger'
        ? 'border-[#FBD4D0] bg-[#FEF3F2] text-[#D92D20]'
        : 'border-[#DAE7FF] bg-[#EDF4FF] text-[#155EEF]'

  return (
    <main className="auth-page relative isolate min-h-screen overflow-hidden bg-[#F6F9FF] px-4 pb-8 pt-7 text-ink sm:px-6 sm:pb-12 sm:pt-10">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-36 top-1/4 h-[420px] w-[420px] rounded-full bg-[#DFEAFE]/80 blur-[110px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-40 -top-32 h-[480px] w-[480px] rounded-full bg-[#E4EBFF] blur-[110px]"
      />

      <div className="relative mx-auto w-full max-w-[610px]">
        <header className="mb-4 flex items-center justify-center">
          <Link to="/" aria-label="Kakshya home" className="focus-ring rounded-lg p-1">
            <BrandMark />
          </Link>
        </header>

        <section className="auth-surface rounded-[22px] border border-[#DFE7F4] bg-white px-5 pb-6 pt-5 shadow-[0_24px_70px_rgba(25,52,104,0.10)] sm:rounded-[26px] sm:px-9 sm:pb-8 sm:pt-6">
          {backTo ? (
            <Link
              to={backTo}
              className="focus-ring inline-flex items-center gap-2 rounded-lg px-1 py-1 text-[13px] font-semibold text-[#4A5970] transition-colors hover:text-brand"
            >
              <ArrowLeft size={17} strokeWidth={1.9} aria-hidden="true" />
              {backLabel}
            </Link>
          ) : null}

          <div className="mx-auto mt-4 flex max-w-[520px] flex-col items-center text-center sm:mt-4">
            <div
              aria-hidden="true"
              className={'flex h-[70px] w-[70px] items-center justify-center rounded-[22px] border shadow-[0_12px_30px_rgba(20,75,160,0.08)] ' + iconTone}
            >
              <HeroIcon size={34} strokeWidth={1.7} />
            </div>
            <p className="mt-4 text-[10.5px] font-extrabold tracking-[0.16em] text-brand">
              {eyebrow}
            </p>
            <h1 className="mt-1.5 text-[29px] font-bold leading-[1.18] tracking-[-0.045em] text-ink sm:text-[34px]">
              {title}
            </h1>
            {subtitle ? (
              <p className="mt-2 max-w-[460px] text-[14px] leading-[1.75] text-[#65738B] sm:text-[15px]">
                {subtitle}
              </p>
            ) : null}
          </div>

          <div className="mx-auto mt-5 w-full max-w-[520px] sm:mt-6">
            {children}
          </div>
        </section>

        <p className="mt-4 flex items-center justify-center gap-2 text-center text-[12px] font-medium text-[#71809A]">
          <ShieldCheck size={15} strokeWidth={1.9} aria-hidden="true" />
          Kakshya account security
        </p>
      </div>
    </main>
  )
}
