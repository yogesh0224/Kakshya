import { ArrowLeft } from 'lucide-react'
import { Link } from 'react-router-dom'
import BrandMark from './BrandMark'

function AuthShell({
  children,
  title,
  subtitle,
  backTo = '/',
  backLabel = 'Back to home',
  width = 'max-w-[500px]',
}) {
  return (
    <main className="auth-page min-h-screen bg-[#F4F7FB] px-4 py-5 text-ink sm:px-6 sm:py-7">
      <section className={'auth-surface mx-auto flex min-h-[calc(100vh-40px)] w-full ' + width + ' flex-col rounded-[18px] border border-[#E3E9F2] bg-white px-5 py-5 shadow-[0_20px_60px_rgba(27,46,94,0.08)] sm:min-h-[650px] sm:px-8 sm:py-7'}>
        <header className="flex items-center justify-between">
          <Link to="/" aria-label="Kakshya home" className="focus-ring rounded-[8px]">
            <BrandMark />
          </Link>
          <Link
            to="/join"
            className="focus-ring rounded-[7px] px-2 py-1.5 text-[12.5px] font-semibold text-[#526077] hover:bg-subtle hover:text-brand"
          >
            Join a class
          </Link>
        </header>

        <div className="mx-auto flex w-full max-w-[390px] flex-1 flex-col justify-start pb-7 pt-7 sm:pb-8 sm:pt-8">
          {backTo ? (
            <Link
              to={backTo}
              className="focus-ring mb-5 inline-flex w-fit items-center gap-2 rounded-[7px] px-1 py-1 text-[13px] font-medium text-muted transition-colors hover:text-brand"
            >
              <ArrowLeft size={16} strokeWidth={1.8} aria-hidden="true" />
              {backLabel}
            </Link>
          ) : null}

          <div className="text-center">
            <h1 className="text-[30px] font-semibold leading-[1.18] tracking-[-0.04em] text-ink sm:text-[34px]">
              {title}
            </h1>
            {subtitle ? (
              <p className="mx-auto mt-3 max-w-[360px] text-[14px] leading-[1.6] text-muted">{subtitle}</p>
            ) : null}
          </div>

          <div className="auth-content mt-7">{children}</div>
        </div>
      </section>
    </main>
  )
}

export default AuthShell
