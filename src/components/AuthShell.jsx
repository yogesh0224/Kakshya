import { ArrowLeft } from 'lucide-react'
import { Link } from 'react-router-dom'
import BrandMark from './BrandMark'
import { getLocaleSettings, saveLocaleSettings } from '../lib/localSettings'
import { useState } from 'react'

function AuthShell({
  children,
  title,
  subtitle,
  backTo = '/auth',
  backLabel = 'Back',
  role = 'teacher',
  width = 'max-w-[520px]',
  centerHeader = false,
}) {
  const [language, setLanguage] = useState(() => getLocaleSettings(role).language)

  function chooseLanguage(nextLanguage) {
    setLanguage(nextLanguage)
    saveLocaleSettings(role, { language: nextLanguage })
  }

  return (
    <main className="auth-page min-h-screen bg-[#F4F7FB] px-4 py-5 text-ink sm:px-6 sm:py-7">
      <section className={'auth-surface mx-auto flex min-h-[calc(100vh-40px)] w-full ' + width + ' flex-col rounded-[18px] border border-[#E3E9F2] bg-white px-5 py-5 shadow-[0_20px_60px_rgba(27,46,94,0.08)] sm:min-h-[680px] sm:px-8 sm:py-7'}>
        <header className="flex items-center justify-between">
          <Link to="/auth" aria-label="Kakshya" className="focus-ring rounded-[8px]">
            <BrandMark />
          </Link>

          <div className="flex items-center gap-2 text-[9px] font-semibold">
            <button
              type="button"
              onClick={() => chooseLanguage('en')}
              className={'focus-ring rounded-[6px] px-1.5 py-1 transition-colors ' + (language === 'en' ? 'text-brand' : 'text-muted hover:text-ink')}
            >
              EN
            </button>
            <span className="text-[#CBD5E1]">|</span>
            <button
              type="button"
              onClick={() => chooseLanguage('ne')}
              className={'focus-ring rounded-[6px] px-1.5 py-1 font-devanagari transition-colors ' + (language === 'ne' ? 'text-brand' : 'text-muted hover:text-ink')}
            >
              नेपाली
            </button>
          </div>
        </header>

        <div className="auth-panel-enter mx-auto flex w-full max-w-[390px] flex-1 flex-col justify-start pb-8 pt-9 sm:pb-10 sm:pt-10">
          {backTo ? (
            <Link
              to={backTo}
              className="focus-ring mb-5 inline-flex w-fit items-center gap-1.5 rounded-[7px] px-1 py-1 text-[9px] font-medium text-muted transition-colors hover:text-brand"
            >
              <ArrowLeft size={13} strokeWidth={1.8} aria-hidden="true" />
              {backLabel}
            </Link>
          ) : null}

          <div className={centerHeader ? 'text-center' : ''}>
            <h1 className="text-[25px] font-semibold tracking-[-0.035em] text-ink sm:text-[28px]">{title}</h1>
            {subtitle ? (
              <p className={'mt-2 text-[10.5px] leading-[17px] text-muted ' + (centerHeader ? 'mx-auto max-w-[340px]' : 'max-w-[390px]')}>{subtitle}</p>
            ) : null}
          </div>

          <div className="mt-6">{children}</div>
        </div>
      </section>
    </main>
  )
}

export default AuthShell
