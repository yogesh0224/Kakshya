import { ArrowLeft } from 'lucide-react'
import { Link } from 'react-router-dom'
import BrandMark from './BrandMark'

// Account pages share the same card, brand and back navigation.
// Only the verification journey supplies progress marks.
export function AccountLayout({
  children,
  title,
  subtitle,
  backTo = '/auth/login',
  backLabel = 'Back to sign in',
  stage,
  width = 'max-w-[474px]',
}) {
  return (
    <main className="auth-page flex min-h-screen flex-col items-center bg-canvas px-4 py-6 font-sans text-ink sm:px-6 sm:py-10">
      <header className="mb-5 flex items-center justify-center">
        <Link
          to="/"
          aria-label="Kakshya home"
          className="focus-ring rounded-lg p-1"
        >
          <BrandMark />
        </Link>
      </header>

      <section className={'auth-surface w-full rounded-2xl border border-line bg-surface p-5 shadow-app sm:p-8 ' + width}>
        {stage && <div
          role="img"
          aria-label={`Step ${stage} of 3 in account setup`}
          className="mb-5 flex items-center gap-1.5"
        >
          {[1, 2, 3].map((step) => (
            <span
              key={step}
              className={`h-[3px] w-8 rounded-full ${step <= stage ? 'bg-brand' : 'bg-line'}`}
            />
          ))}
        </div>}

        <h1 className="ui-page-title text-ink">
          {title}
        </h1>
        {subtitle ? (
          <p className="mt-2 text-[14px] leading-6 text-muted">
            {subtitle}
          </p>
        ) : null}

        <div className="auth-content mt-6">{children}</div>
      </section>

      {backTo ? (
        <Link
          to={backTo}
          className="focus-ring mt-4 inline-flex items-center gap-2 rounded-lg px-2 py-2 text-[13px] font-medium text-muted transition-colors hover:text-brand"
        >
          <ArrowLeft size={16} strokeWidth={1.8} aria-hidden="true" />
          {backLabel}
        </Link>
      ) : null}
    </main>
  )
}

export default function VerificationLayout({ stage = 2, ...props }) {
  return <AccountLayout {...props} stage={stage} />
}
