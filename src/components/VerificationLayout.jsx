import { ArrowLeft } from 'lucide-react'
import { Link } from 'react-router-dom'
import BrandMark from './BrandMark'

/**
 * Concept B: intentionally quiet, product-aligned authentication layout.
 * Reuses Kakshya's Manrope font, canvas/ink/brand/line tokens, and BrandMark.
 * The progress marks describe the signup journey, not server verification.
 */
export default function VerificationLayout({
  children,
  title,
  subtitle,
  backTo = '/auth/login',
  backLabel = 'Back to sign in',
  stage = 2,
}) {
  return (
    <main className="auth-page flex min-h-screen flex-col items-center bg-canvas px-4 pb-10 pt-10 font-sans text-ink sm:px-6 sm:pt-14">
      <header className="mb-9 flex items-center justify-center">
        <Link
          to="/"
          aria-label="Kakshya home"
          className="focus-ring rounded-lg p-1"
        >
          <BrandMark />
        </Link>
      </header>

      <section className="auth-surface w-full max-w-[474px] rounded-[16px] border border-line bg-surface px-6 pb-7 pt-8 shadow-[0_18px_44px_rgba(18,38,63,0.055)] sm:px-10 sm:pb-9 sm:pt-10">
        <div
          role="img"
          aria-label={`Step ${stage} of 3 in account setup`}
          className="mb-8 flex items-center gap-1.5"
        >
          {[1, 2, 3].map((step) => (
            <span
              key={step}
              className={`h-[3px] w-8 rounded-full ${step <= stage ? 'bg-brand' : 'bg-[#DDE4EE]'}`}
            />
          ))}
        </div>

        <h1 className="text-[30px] font-bold leading-tight tracking-[-0.045em] text-ink sm:text-[34px]">
          {title}
        </h1>
        {subtitle ? (
          <p className="mt-3 text-[14px] leading-[1.75] text-muted">
            {subtitle}
          </p>
        ) : null}

        <div className="mt-7">{children}</div>
      </section>

      {backTo ? (
        <Link
          to={backTo}
          className="focus-ring mt-6 inline-flex items-center gap-2 rounded-lg px-2 py-2 text-[13px] font-medium text-muted transition-colors hover:text-brand"
        >
          <ArrowLeft size={16} strokeWidth={1.8} aria-hidden="true" />
          {backLabel}
        </Link>
      ) : null}
    </main>
  )
}
