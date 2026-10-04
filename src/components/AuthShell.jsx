import { ArrowLeft, BookOpen, ShieldCheck, Wifi } from 'lucide-react'
import { Link } from 'react-router-dom'
import BrandMark from './BrandMark'

function AuthShell({
  children,
  eyebrow,
  title,
  subtitle,
  backTo = '/auth',
  backLabel = 'Back',
  compact = false,
}) {
  return (
    <main className="min-h-screen bg-[#EDF2F8] p-3 sm:p-5 lg:p-7">
      <div className="mx-auto grid min-h-[calc(100vh-24px)] max-w-[1180px] overflow-hidden rounded-[18px] border border-line bg-surface shadow-app lg:grid-cols-[0.92fr_1.08fr]">
        <aside className="hidden bg-[#0B1220] p-8 text-white lg:flex lg:flex-col">
          <Link to="/auth" className="focus-ring w-fit rounded-[8px]" aria-label="Kakshya">
            <BrandMark inverse />
          </Link>

          <div className="my-auto max-w-[390px]">
            <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#84ADFF]">Kakshya</p>
            <h2 className="mt-3 text-[31px] font-semibold leading-[1.08] tracking-[-0.04em]">
              Teach with your material already in the room.
            </h2>
            <p className="mt-4 text-[12px] leading-5 text-[#98A2B3]">
              One classroom for live teaching, reusable resources, student access and teaching continuity.
            </p>

            <div className="mt-7 space-y-3">
              {[
                [BookOpen, 'Upload once, reuse across classes'],
                [Wifi, 'Designed for lower-bandwidth teaching'],
                [ShieldCheck, 'Teacher-owned classes and controlled resource access'],
              ].map(([Icon, text]) => (
                <div key={text} className="flex items-center gap-3 rounded-[10px] border border-white/10 bg-white/[0.04] px-3 py-3">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[8px] bg-white/[0.06] text-[#84ADFF]">
                    <Icon size={15} strokeWidth={1.8} aria-hidden="true" />
                  </span>
                  <span className="text-[10px] font-medium text-[#D0D5DD]">{text}</span>
                </div>
              ))}
            </div>
          </div>

          <p className="text-[9px] text-[#667085]">Teacher-first hybrid classroom · Nepal-ready</p>
        </aside>

        <section className="flex min-h-full flex-col bg-[#FBFCFE]">
          <div className="flex h-[64px] items-center justify-between border-b border-line px-5 sm:px-7 lg:border-b-0">
            <div className="lg:hidden">
              <Link to="/auth" className="focus-ring rounded-[8px]" aria-label="Kakshya">
                <BrandMark />
              </Link>
            </div>
            {backTo ? (
              <Link
                to={backTo}
                className="focus-ring ml-auto inline-flex items-center gap-1.5 rounded-[7px] px-2 py-1.5 text-[9.5px] font-semibold text-muted hover:bg-subtle hover:text-brand"
              >
                <ArrowLeft size={13.5} strokeWidth={1.8} aria-hidden="true" />
                {backLabel}
              </Link>
            ) : null}
          </div>

          <div className={'flex flex-1 justify-center px-5 py-7 sm:px-8 ' + (compact ? 'items-start lg:pt-12' : 'items-center')}>
            <div className="w-full max-w-[430px]">
              {eyebrow ? <p className="text-[9.5px] font-semibold uppercase tracking-[0.06em] text-brand">{eyebrow}</p> : null}
              <h1 className="mt-1 text-[28px] font-semibold tracking-[-0.04em] text-ink sm:text-[32px]">{title}</h1>
              {subtitle ? <p className="mt-2 text-[11px] leading-[18px] text-muted">{subtitle}</p> : null}
              <div className="mt-6">{children}</div>
            </div>
          </div>
        </section>
      </div>
    </main>
  )
}

export default AuthShell
