import { useEffect, useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  Check,
  FileText,
  Gauge,
  Menu,
  MonitorPlay,
  Presentation,
  ShieldCheck,
  Sparkles,
  UsersRound,
  Video,
  Wifi,
  X,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import BrandMark from '../components/BrandMark'
import { getAuthSession } from '../lib/localAuth'

const teachingFlow = [
  {
    number: '01',
    title: 'Prepare once',
    copy: 'Keep notes, slides, diagrams and reference links inside the class. Reuse them whenever that class meets.',
    icon: FileText,
  },
  {
    number: '02',
    title: 'Teach from the same space',
    copy: 'Start the live session, open prepared material, present, annotate, switch resources or use the whiteboard.',
    icon: Presentation,
  },
  {
    number: '03',
    title: 'Continue after class',
    copy: 'Students return to the same class for shared materials, announcements and the next session.',
    icon: BookOpen,
  },
]

const productPoints = [
  {
    title: 'Your material stays ready',
    copy: 'Upload once. Use the same resource across classes without searching Drive folders or your laptop during teaching.',
    icon: FileText,
  },
  {
    title: 'Live teaching starts from the class',
    copy: 'The class owns its teaching context, so starting live teaching does not begin with copying meeting links around.',
    icon: Video,
  },
  {
    title: 'Teachers control student access',
    copy: 'Create student credentials, enroll the same student across classes, reset access and approve class-code requests.',
    icon: ShieldCheck,
  },
  {
    title: 'Designed around uneven connections',
    copy: 'Teaching material remains the primary stage, with a product model that can reduce media quality before disrupting the lesson.',
    icon: Wifi,
  },
]

function useReveal() {
  useEffect(() => {
    const nodes = Array.from(document.querySelectorAll('[data-landing-reveal]'))
    if (!nodes.length) return undefined

    if (
      !('IntersectionObserver' in window) ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ||
      document.documentElement.dataset.reducedMotion === 'true'
    ) {
      nodes.forEach((node) => node.classList.add('is-visible'))
      return undefined
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return
          entry.target.classList.add('is-visible')
          observer.unobserve(entry.target)
        })
      },
      { threshold: 0.14, rootMargin: '0px 0px -40px 0px' },
    )

    nodes.forEach((node) => observer.observe(node))
    return () => observer.disconnect()
  }, [])
}

function LandingHeader({ workspaceHref, signedIn }) {
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <header className="landing-nav sticky top-0 z-50 border-b border-transparent bg-white/88 backdrop-blur-xl">
      <div className="mx-auto flex h-[72px] max-w-[1240px] items-center px-5 sm:px-7 lg:px-8">
        <Link to="/" aria-label="Kakshya home" className="focus-ring rounded-[9px]">
          <BrandMark />
        </Link>

        <nav className="ml-10 hidden items-center gap-7 text-[13px] font-medium text-[#4B5870] md:flex" aria-label="Public navigation">
          <a href="#product" className="landing-nav-link focus-ring rounded-[6px] px-1 py-1">Product</a>
          <a href="#how-it-works" className="landing-nav-link focus-ring rounded-[6px] px-1 py-1">How it works</a>
          <a href="#students" className="landing-nav-link focus-ring rounded-[6px] px-1 py-1">For students</a>
        </nav>

        <div className="ml-auto hidden items-center gap-2.5 md:flex">
          <Link
            to="/auth"
            className="focus-ring inline-flex h-10 items-center justify-center rounded-[9px] px-4 text-[13px] font-semibold text-[#35425A] transition-colors hover:bg-subtle"
          >
            Sign in
          </Link>
          <Link
            to={signedIn ? workspaceHref : '/auth/teacher/register'}
            className="landing-primary focus-ring inline-flex h-10 items-center justify-center gap-2 rounded-[9px] bg-brand px-4 text-[13px] font-semibold text-white"
          >
            {signedIn ? 'Open workspace' : 'Create account'}
            <ArrowRight size={15} strokeWidth={2} aria-hidden="true" />
          </Link>
        </div>

        <button
          type="button"
          aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((value) => !value)}
          className="focus-ring ml-auto grid h-10 w-10 place-items-center rounded-[9px] text-ink hover:bg-subtle md:hidden"
        >
          {menuOpen ? <X size={20} strokeWidth={1.8} /> : <Menu size={20} strokeWidth={1.8} />}
        </button>
      </div>

      {menuOpen ? (
        <div className="landing-mobile-menu border-t border-line bg-white px-5 pb-5 pt-3 md:hidden">
          <nav className="space-y-1" aria-label="Mobile public navigation">
            {[
              ['Product', '#product'],
              ['How it works', '#how-it-works'],
              ['For students', '#students'],
            ].map(([label, href]) => (
              <a
                key={href}
                href={href}
                onClick={() => setMenuOpen(false)}
                className="focus-ring block rounded-[9px] px-3 py-3 text-[14px] font-medium text-[#42516A] hover:bg-subtle"
              >
                {label}
              </a>
            ))}
          </nav>
          <div className="mt-3 grid gap-2">
            <Link
              to="/auth"
              className="focus-ring inline-flex h-11 items-center justify-center rounded-[9px] border border-line bg-white text-[13px] font-semibold text-ink"
            >
              Sign in
            </Link>
            <Link
              to={signedIn ? workspaceHref : '/auth/teacher/register'}
              className="focus-ring inline-flex h-11 items-center justify-center gap-2 rounded-[9px] bg-brand text-[13px] font-semibold text-white"
            >
              {signedIn ? 'Open workspace' : 'Create teacher account'}
              <ArrowRight size={15} strokeWidth={2} />
            </Link>
          </div>
        </div>
      ) : null}
    </header>
  )
}

function ProductPreview() {
  return (
    <div className="landing-product-shell mx-auto max-w-[1080px] overflow-hidden rounded-[22px] border border-[#DCE5F1] bg-white shadow-[0_30px_90px_rgba(34,62,118,0.14)]">
      <div className="flex h-10 items-center gap-2 border-b border-line bg-[#FBFCFE] px-4">
        <span className="h-2.5 w-2.5 rounded-full bg-[#FCA5A5]" />
        <span className="h-2.5 w-2.5 rounded-full bg-[#FCD34D]" />
        <span className="h-2.5 w-2.5 rounded-full bg-[#86EFAC]" />
        <div className="mx-auto hidden rounded-full bg-[#F2F5FA] px-5 py-1 text-[9px] font-medium text-muted sm:block">
          Kakshya · Teacher workspace
        </div>
      </div>

      <div className="grid min-h-[420px] grid-cols-1 lg:grid-cols-[176px_minmax(0,1fr)]">
        <aside className="hidden border-r border-line bg-white p-4 lg:block">
          <div className="mb-6">
            <BrandMark compact />
          </div>
          <div className="space-y-1.5">
            {[
              ['Home', true],
              ['Classes', false],
              ['Library', false],
              ['Settings', false],
            ].map(([label, active]) => (
              <div
                key={label}
                className={
                  'rounded-[9px] px-3 py-2.5 text-[10px] font-medium ' +
                  (active ? 'bg-brand-soft text-brand' : 'text-muted')
                }
              >
                {label}
              </div>
            ))}
          </div>
        </aside>

        <div className="bg-[#F8FAFD] p-4 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[9px] font-medium text-muted">Saturday, 3 October</p>
              <h3 className="mt-1 text-[22px] font-semibold tracking-[-0.035em] text-ink sm:text-[25px]">Your teaching day</h3>
              <p className="mt-1 text-[10px] text-muted">3 classes today · Next class at 6:00 PM</p>
            </div>
            <span className="rounded-full border border-line bg-white px-3 py-1.5 text-[9px] font-semibold text-[#42516A]">
              Ready for class
            </span>
          </div>

          <div className="mt-5 grid gap-3 xl:grid-cols-[minmax(0,1.65fr)_minmax(220px,.75fr)]">
            <section className="overflow-hidden rounded-[14px] border border-success/30 bg-white">
              <div className="flex items-center justify-between border-b border-success/20 bg-success-soft/55 px-4 py-3">
                <div className="flex items-center gap-2 text-[11px] font-semibold text-ink">
                  <span className="grid h-7 w-7 place-items-center rounded-[7px] bg-white text-success">
                    <MonitorPlay size={14} strokeWidth={1.9} />
                  </span>
                  Next Class
                </div>
                <span className="rounded-full bg-[#DDF8E9] px-2.5 py-1 text-[8.5px] font-semibold text-success-strong">Today</span>
              </div>

              <div className="p-4">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                  <div className="flex items-center gap-3">
                    <span className="grid h-12 w-12 shrink-0 place-items-center rounded-[11px] bg-brand-soft text-brand">
                      <BookOpen size={21} strokeWidth={1.8} />
                    </span>
                    <div>
                      <p className="text-[16px] font-semibold tracking-[-0.02em] text-ink">DBMS Tuition</p>
                      <p className="mt-1 text-[9px] font-medium text-[#36445C]">6:00 PM – 7:00 PM</p>
                      <p className="mt-1 text-[8.5px] text-muted">12 students · Class code 7K4B9D</p>
                    </div>
                  </div>
                  <button type="button" tabIndex={-1} className="inline-flex h-10 items-center justify-center gap-2 rounded-[9px] bg-success px-4 text-[10px] font-semibold text-white shadow-start">
                    <Video size={14} strokeWidth={2} />
                    Start Class
                  </button>
                </div>

                <div className="mt-4 flex items-center gap-2 rounded-[9px] bg-[#F4F7FB] px-3 py-2.5 text-[8.8px] text-[#4E5D74]">
                  <BookOpen size={13} strokeWidth={1.8} />
                  Last taught: <strong className="font-semibold text-ink">Normalization — page 14</strong>
                </div>
              </div>
            </section>

            <section className="rounded-[14px] border border-line bg-white p-4">
              <div className="flex items-center gap-2 text-[11px] font-semibold text-ink">
                <UsersRound size={15} strokeWidth={1.8} className="text-brand" />
                Class access
              </div>
              <div className="mt-3 space-y-2">
                <div className="rounded-[9px] bg-[#F6F8FC] px-3 py-2.5">
                  <p className="text-[8px] font-semibold uppercase tracking-[0.04em] text-muted">Students</p>
                  <p className="mt-1 text-[14px] font-semibold text-ink">12 active</p>
                </div>
                <div className="rounded-[9px] bg-[#F6F8FC] px-3 py-2.5">
                  <p className="text-[8px] font-semibold uppercase tracking-[0.04em] text-muted">Pending</p>
                  <p className="mt-1 text-[10px] font-semibold text-ink">2 access requests</p>
                </div>
              </div>
            </section>
          </div>

          <section className="mt-3 rounded-[14px] border border-line bg-white p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[11px] font-semibold text-ink">
                <FileText size={15} strokeWidth={1.8} className="text-brand" />
                Quick Resources
              </div>
              <span className="text-[8.5px] font-semibold text-brand">View all</span>
            </div>

            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              {[
                ['DBMS Notes.pdf', 'PDF · 2.4 MB'],
                ['Normalization Slides', 'PPTX · 5.1 MB'],
                ['ER Diagram', 'PNG · 1.2 MB'],
              ].map(([title, meta], index) => (
                <div key={title} className="flex items-center gap-2.5 rounded-[10px] border border-line px-3 py-3">
                  <span className={'grid h-9 w-9 shrink-0 place-items-center rounded-[8px] ' + (index === 1 ? 'bg-attention-soft text-attention-strong' : 'bg-brand-soft text-brand')}>
                    {index === 1 ? <Presentation size={15} /> : <FileText size={15} />}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[9px] font-semibold text-ink">{title}</p>
                    <p className="mt-1 text-[7.5px] text-muted">{meta}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}

function PublicLandingPage() {
  useReveal()

  const session = getAuthSession()
  const signedIn = Boolean(session)
  const workspaceHref = session?.role === 'student' ? '/student' : '/app'

  return (
    <div className="landing-page min-h-screen bg-white text-ink">
      <LandingHeader workspaceHref={workspaceHref} signedIn={signedIn} />

      <main>
        <section className="landing-hero relative overflow-hidden px-5 pb-20 pt-16 sm:px-7 sm:pb-24 sm:pt-20 lg:px-8 lg:pb-28 lg:pt-24">
          <div className="landing-grid-glow pointer-events-none absolute inset-x-0 top-0 mx-auto h-[520px] max-w-[1180px]" />

          <div className="relative mx-auto max-w-[920px] text-center">
            <div className="landing-kicker mx-auto inline-flex items-center gap-2 rounded-full border border-brand/15 bg-brand-soft/60 px-3 py-1.5 text-[11px] font-semibold text-brand">
              <Sparkles size={13.5} strokeWidth={1.9} aria-hidden="true" />
              Built around the way teachers already teach
            </div>

            <h1 className="landing-hero-title mx-auto mt-7 max-w-[860px] text-balance text-[42px] font-semibold leading-[1.02] tracking-[-0.055em] text-ink sm:text-[56px] lg:text-[68px]">
              One teaching space for every class.
            </h1>

            <p className="landing-typed-line mx-auto mt-5 font-mono text-[12px] font-semibold tracking-[-0.02em] text-brand sm:text-[13px]">
              Prepare. Teach. Continue.
            </p>

            <p className="landing-hero-copy mx-auto mt-5 max-w-[700px] text-balance text-[16px] leading-7 text-[#5C687D] sm:text-[18px]">
              Keep your materials, students and live teaching context together—so starting a class feels like continuing your classroom, not setting up another tool.
            </p>

            <div className="landing-hero-actions mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link
                to={signedIn ? workspaceHref : '/auth/teacher/register'}
                className="landing-primary focus-ring inline-flex h-[50px] w-full items-center justify-center gap-2.5 rounded-[11px] bg-brand px-6 text-[14px] font-semibold text-white sm:w-auto"
              >
                {signedIn ? 'Open my workspace' : 'Create teacher account'}
                <ArrowRight size={17} strokeWidth={2} aria-hidden="true" />
              </Link>
              <Link
                to="/auth/student/login"
                className="landing-secondary focus-ring inline-flex h-[50px] w-full items-center justify-center rounded-[11px] border border-line-strong bg-white px-6 text-[14px] font-semibold text-[#35425A] sm:w-auto"
              >
                Student sign in
              </Link>
            </div>

            <Link
              to="/join"
              className="focus-ring mt-4 inline-flex items-center gap-1.5 rounded-[7px] px-2 py-1 text-[12px] font-semibold text-brand hover:bg-brand-soft"
            >
              Have a class code? Request access
              <ArrowRight size={13} strokeWidth={2} />
            </Link>
          </div>

          <div className="landing-preview-wrap relative mx-auto mt-14 max-w-[1160px] sm:mt-16">
            <div className="landing-preview-halo pointer-events-none absolute inset-x-[8%] bottom-[-18px] h-20 rounded-full bg-brand/10 blur-3xl" />
            <ProductPreview />
          </div>
        </section>

        <section id="how-it-works" className="scroll-mt-24 border-y border-line bg-[#F8FAFD] px-5 py-20 sm:px-7 lg:px-8 lg:py-24">
          <div className="mx-auto max-w-[1160px]">
            <div data-landing-reveal className="landing-reveal max-w-[650px]">
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-brand">One continuous classroom</p>
              <h2 className="mt-3 text-[32px] font-semibold tracking-[-0.045em] text-ink sm:text-[40px]">
                Before, during and after class stay connected.
              </h2>
              <p className="mt-4 text-[15px] leading-7 text-muted">
                Kakshya is structured around the teaching loop instead of making teachers rebuild context every time class starts.
              </p>
            </div>

            <div className="mt-12 grid gap-4 md:grid-cols-3">
              {teachingFlow.map(({ number, title, copy, icon: Icon }, index) => (
                <article
                  key={title}
                  data-landing-reveal
                  style={{ '--landing-delay': index * 70 + 'ms' }}
                  className="landing-reveal rounded-[18px] border border-line bg-white p-6 shadow-[0_10px_34px_rgba(26,51,94,0.045)]"
                >
                  <div className="flex items-start justify-between">
                    <span className="grid h-11 w-11 place-items-center rounded-[11px] bg-brand-soft text-brand">
                      <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
                    </span>
                    <span className="font-mono text-[11px] font-semibold text-[#A5B0C0]">{number}</span>
                  </div>
                  <h3 className="mt-7 text-[18px] font-semibold tracking-[-0.025em] text-ink">{title}</h3>
                  <p className="mt-2.5 text-[13px] leading-6 text-muted">{copy}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="product" className="scroll-mt-24 px-5 py-20 sm:px-7 lg:px-8 lg:py-28">
          <div className="mx-auto max-w-[1160px]">
            <div data-landing-reveal className="landing-reveal mx-auto max-w-[720px] text-center">
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-brand">The useful parts, together</p>
              <h2 className="mt-3 text-[32px] font-semibold tracking-[-0.045em] text-ink sm:text-[42px]">
                Less setup between you and the lesson.
              </h2>
              <p className="mx-auto mt-4 max-w-[620px] text-[15px] leading-7 text-muted">
                Kakshya focuses on the friction teachers actually feel: finding material, starting live class, keeping students organized and continuing from where the last class ended.
              </p>
            </div>

            <div className="mt-12 grid gap-4 md:grid-cols-2">
              {productPoints.map(({ title, copy, icon: Icon }, index) => (
                <article
                  key={title}
                  data-landing-reveal
                  style={{ '--landing-delay': index * 55 + 'ms' }}
                  className="landing-reveal group rounded-[18px] border border-line bg-[#FBFCFE] p-6 transition-[border-color,box-shadow,transform] duration-300 hover:-translate-y-1 hover:border-brand/20 hover:shadow-[0_16px_42px_rgba(30,59,112,0.07)]"
                >
                  <span className="grid h-11 w-11 place-items-center rounded-[11px] border border-brand/10 bg-white text-brand shadow-[0_5px_16px_rgba(30,59,112,0.05)]">
                    <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
                  </span>
                  <h3 className="mt-5 text-[17px] font-semibold tracking-[-0.02em] text-ink">{title}</h3>
                  <p className="mt-2 text-[13px] leading-6 text-muted">{copy}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="px-5 pb-20 sm:px-7 lg:px-8 lg:pb-28">
          <div data-landing-reveal className="landing-reveal mx-auto max-w-[1160px] overflow-hidden rounded-[24px] bg-[#0D1730] p-6 text-white sm:p-8 lg:p-10">
            <div className="grid gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(360px,.9fr)] lg:items-center">
              <div>
                <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#8DB6FF]">Made for real teaching conditions</p>
                <h2 className="mt-3 max-w-[620px] text-[31px] font-semibold tracking-[-0.045em] sm:text-[40px]">
                  The class should survive a weak connection better than the video does.
                </h2>
                <p className="mt-4 max-w-[620px] text-[14px] leading-7 text-[#B8C3D7]">
                  Kakshya treats teaching material and class context as the core experience. Media can adapt around them instead of making the whole lesson depend on perfect bandwidth.
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
                {[
                  [Gauge, 'Material-first stage', 'The document or teaching canvas stays central.'],
                  [Wifi, 'Bandwidth-aware direction', 'Reduce media pressure before disrupting content.'],
                  [Check, 'Session continuity', 'Return to the resource and place you taught last.'],
                ].map(([Icon, title, copy]) => (
                  <div key={title} className="flex gap-3 rounded-[13px] border border-white/10 bg-white/[0.055] p-4">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[9px] bg-white/10 text-[#8DB6FF]">
                      <Icon size={16} strokeWidth={1.9} />
                    </span>
                    <div>
                      <p className="text-[12px] font-semibold text-white">{title}</p>
                      <p className="mt-1 text-[10.5px] leading-5 text-[#AEBBD1]">{copy}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section id="students" className="scroll-mt-24 border-y border-line bg-[#F8FAFD] px-5 py-20 sm:px-7 lg:px-8 lg:py-24">
          <div className="mx-auto grid max-w-[1160px] gap-4 lg:grid-cols-2">
            <article data-landing-reveal className="landing-reveal rounded-[20px] border border-brand/15 bg-white p-7 sm:p-8">
              <span className="grid h-12 w-12 place-items-center rounded-[12px] bg-brand-soft text-brand">
                <Presentation size={21} strokeWidth={1.8} />
              </span>
              <p className="mt-6 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-brand">For teachers</p>
              <h2 className="mt-2 text-[28px] font-semibold tracking-[-0.04em] text-ink">Own the classroom workflow.</h2>
              <p className="mt-3 text-[13px] leading-6 text-muted">
                Create classes, keep material ready, control student access and carry the same teaching context into the live session.
              </p>
              <Link
                to={signedIn && session?.role === 'teacher' ? '/app' : '/auth/teacher/register'}
                className="focus-ring mt-7 inline-flex h-11 items-center gap-2 rounded-[9px] bg-brand px-4 text-[13px] font-semibold text-white"
              >
                {signedIn && session?.role === 'teacher' ? 'Open teacher workspace' : 'Create teacher account'}
                <ArrowRight size={15} strokeWidth={2} />
              </Link>
            </article>

            <article data-landing-reveal style={{ '--landing-delay': '70ms' }} className="landing-reveal rounded-[20px] border border-success/20 bg-white p-7 sm:p-8">
              <span className="grid h-12 w-12 place-items-center rounded-[12px] bg-success-soft text-success">
                <UsersRound size={21} strokeWidth={1.8} />
              </span>
              <p className="mt-6 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-success-strong">For students</p>
              <h2 className="mt-2 text-[28px] font-semibold tracking-[-0.04em] text-ink">Enter the class, not another system.</h2>
              <p className="mt-3 text-[13px] leading-6 text-muted">
                Sign in with teacher-provided credentials, see only your enrolled classes, join live teaching and return to shared class material afterward.
              </p>
              <Link
                to={signedIn && session?.role === 'student' ? '/student' : '/auth/student/login'}
                className="focus-ring mt-7 inline-flex h-11 items-center gap-2 rounded-[9px] bg-success px-4 text-[13px] font-semibold text-white"
              >
                {signedIn && session?.role === 'student' ? 'Open student workspace' : 'Student sign in'}
                <ArrowRight size={15} strokeWidth={2} />
              </Link>
            </article>
          </div>
        </section>

        <section className="px-5 py-20 sm:px-7 lg:px-8 lg:py-24">
          <div data-landing-reveal className="landing-reveal mx-auto max-w-[820px] text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-[13px] bg-brand-soft text-brand">
              <BookOpen size={21} strokeWidth={1.8} />
            </span>
            <h2 className="mt-5 text-[32px] font-semibold tracking-[-0.045em] text-ink sm:text-[42px]">
              Start with one class.
            </h2>
            <p className="mx-auto mt-4 max-w-[600px] text-[15px] leading-7 text-muted">
              Create the class, add the students you already teach and bring the material you already use. Kakshya should reduce setup—not create another one.
            </p>
            <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
              <Link
                to={signedIn ? workspaceHref : '/auth/teacher/register'}
                className="landing-primary focus-ring inline-flex h-[50px] items-center justify-center gap-2.5 rounded-[11px] bg-brand px-6 text-[14px] font-semibold text-white"
              >
                {signedIn ? 'Open workspace' : 'Create teacher account'}
                <ArrowRight size={17} strokeWidth={2} />
              </Link>
              <Link
                to="/auth"
                className="landing-secondary focus-ring inline-flex h-[50px] items-center justify-center rounded-[11px] border border-line-strong bg-white px-6 text-[14px] font-semibold text-[#35425A]"
              >
                Sign in
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line bg-[#FBFCFE] px-5 py-8 sm:px-7 lg:px-8">
        <div className="mx-auto flex max-w-[1160px] flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <BrandMark />
            <p className="mt-2 text-[11px] text-muted">Teach · Share · Grow</p>
          </div>

          <div className="flex flex-wrap gap-x-5 gap-y-2 text-[11px] font-medium text-[#526078]">
            <Link to="/auth/teacher/login" className="focus-ring rounded-[5px] hover:text-brand">Teacher sign in</Link>
            <Link to="/auth/student/login" className="focus-ring rounded-[5px] hover:text-brand">Student sign in</Link>
            <Link to="/join" className="focus-ring rounded-[5px] hover:text-brand">Join with code</Link>
          </div>
        </div>
      </footer>
    </div>
  )
}

export default PublicLandingPage
