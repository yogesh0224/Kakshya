import { useEffect, useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  FileText,
  Menu,
  Presentation,
  UsersRound,
  Video,
  Wifi,
  X,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import BrandMark from '../components/BrandMark'
import { getAuthSession } from '../lib/localAuth'

const heroFeatures = [
  { title: 'Reusable materials', icon: FileText, tone: 'blue' },
  { title: 'Live teaching', icon: Video, tone: 'green' },
  { title: 'Student control', icon: UsersRound, tone: 'violet' },
  { title: 'Learn anywhere', icon: BookOpen, tone: 'amber' },
]

const flow = [
  {
    number: '01',
    title: 'Prepare',
    copy: 'Keep the material for a class ready before the session starts.',
    icon: FileText,
  },
  {
    number: '02',
    title: 'Teach',
    copy: 'Start class and move between resources without breaking the lesson.',
    icon: Presentation,
  },
  {
    number: '03',
    title: 'Continue',
    copy: 'Students return to the same class, material and learning context.',
    icon: BookOpen,
  },
]

function useReveal() {
  useEffect(() => {
    const nodes = Array.from(document.querySelectorAll('[data-landing-reveal]'))
    if (!nodes.length) return undefined

    const reduced =
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ||
      document.documentElement.dataset.reducedMotion === 'true'

    if (reduced || !('IntersectionObserver' in window)) {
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
      { threshold: 0.14, rootMargin: '0px 0px -55px 0px' },
    )

    nodes.forEach((node) => observer.observe(node))
    return () => observer.disconnect()
  }, [])
}

function LandingHeader({ signedIn, workspaceHref }) {
  const [menuOpen, setMenuOpen] = useState(false)

  const navItems = [
    ['How it works', '#how-it-works'],
    ['For teachers', '#teachers'],
    ['For students', '#students'],
  ]

  return (
    <header className="landing-v2-nav absolute inset-x-0 top-0 z-40">
      <div className="mx-auto flex h-[76px] max-w-[1240px] items-center px-5 sm:px-7 lg:px-8">
        <Link to="/" aria-label="Kakshya home" className="focus-ring rounded-[9px] bg-white/70 px-2 py-1 backdrop-blur-sm">
          <BrandMark />
        </Link>

        <nav className="mx-auto hidden items-center gap-8 rounded-full border border-white/40 bg-white/55 px-6 py-2.5 text-[12.5px] font-semibold text-[#24334D] shadow-[0_8px_24px_rgba(31,49,78,0.06)] backdrop-blur-xl md:flex" aria-label="Public navigation">
          {navItems.map(([label, href]) => (
            <a key={href} href={href} className="landing-v2-nav-link focus-ring rounded-[6px] px-1 py-1">
              {label}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-2.5 md:flex">
          <Link
            to="/auth"
            className="landing-v2-ghost focus-ring inline-flex h-10 items-center justify-center rounded-[10px] border border-[#BFCBDD]/80 bg-white/72 px-4 text-[12.5px] font-semibold text-[#24334D] backdrop-blur-md"
          >
            Sign in
          </Link>
          <Link
            to={signedIn ? workspaceHref : '/auth/teacher/register'}
            className="landing-v2-primary focus-ring inline-flex h-10 items-center justify-center gap-2 rounded-[10px] bg-brand px-4 text-[12.5px] font-semibold text-white"
          >
            {signedIn ? 'Open workspace' : 'Get started'}
            <ArrowRight size={15} strokeWidth={2} aria-hidden="true" />
          </Link>
        </div>

        <button
          type="button"
          aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((value) => !value)}
          className="focus-ring ml-auto grid h-10 w-10 place-items-center rounded-[10px] border border-white/50 bg-white/72 text-ink backdrop-blur-md md:hidden"
        >
          {menuOpen ? <X size={20} strokeWidth={1.8} /> : <Menu size={20} strokeWidth={1.8} />}
        </button>
      </div>

      {menuOpen ? (
        <div className="landing-v2-mobile-menu mx-4 rounded-[16px] border border-white/70 bg-white/92 p-3 shadow-[0_18px_50px_rgba(19,38,71,0.13)] backdrop-blur-xl md:hidden">
          {navItems.map(([label, href]) => (
            <a
              key={href}
              href={href}
              onClick={() => setMenuOpen(false)}
              className="focus-ring block rounded-[10px] px-3 py-3 text-[13px] font-semibold text-[#35425A] hover:bg-subtle"
            >
              {label}
            </a>
          ))}
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Link
              to="/auth"
              className="focus-ring inline-flex h-11 items-center justify-center rounded-[10px] border border-line bg-white text-[12px] font-semibold text-ink"
            >
              Sign in
            </Link>
            <Link
              to={signedIn ? workspaceHref : '/auth/teacher/register'}
              className="focus-ring inline-flex h-11 items-center justify-center rounded-[10px] bg-brand text-[12px] font-semibold text-white"
            >
              {signedIn ? 'Workspace' : 'Get started'}
            </Link>
          </div>
        </div>
      ) : null}
    </header>
  )
}

function HeroFeatureBar() {
  return (
    <div className="landing-v2-featurebar mx-auto grid max-w-[1160px] grid-cols-2 overflow-hidden rounded-[20px] border border-white/65 bg-white/76 shadow-[0_20px_55px_rgba(56,68,90,0.14)] backdrop-blur-xl lg:grid-cols-4">
      {heroFeatures.map(({ title, icon: Icon, tone }, index) => (
        <div
          key={title}
          className="landing-v2-feature-item flex min-h-[88px] items-center gap-3 px-4 py-4 sm:px-6"
          style={{ '--feature-delay': index * 80 + 'ms' }}
        >
          <span className={'landing-v2-feature-icon tone-' + tone}>
            <Icon size={18} strokeWidth={1.9} aria-hidden="true" />
          </span>
          <p className="text-[12px] font-semibold text-[#24334D] sm:text-[13px]">{title}</p>
        </div>
      ))}
    </div>
  )
}

function PublicLandingPage() {
  useReveal()

  const session = getAuthSession()
  const signedIn = Boolean(session)
  const workspaceHref = session?.role === 'student' ? '/student' : '/app'

  return (
    <div className="landing-v2 min-h-screen bg-[#F7F9FC] text-ink">
      <section className="landing-v2-hero relative min-h-[900px] overflow-hidden">
        <div
          aria-hidden="true"
          className="landing-v2-photo absolute inset-0"
          style={{
            backgroundImage:
              'url("https://images.pexels.com/photos/33807234/pexels-photo-33807234/free-photo-of-sunlit-classroom-desks-by-the-window.jpeg?auto=compress&cs=tinysrgb&w=1800")',
          }}
        />
        <div aria-hidden="true" className="landing-v2-photo-wash absolute inset-0" />
        <div aria-hidden="true" className="landing-v2-sunwash absolute inset-0" />
        <div aria-hidden="true" className="landing-v2-grain absolute inset-0" />

        <LandingHeader signedIn={signedIn} workspaceHref={workspaceHref} />

        <div className="relative z-10 mx-auto flex min-h-[900px] max-w-[1240px] flex-col px-5 pb-8 pt-[132px] sm:px-7 sm:pt-[150px] lg:px-8">
          <div className="mx-auto flex max-w-[780px] flex-1 flex-col items-center justify-center pb-16 text-center">
            <div className="landing-v2-eyebrow mb-5 flex items-center gap-2">
              <span className="h-px w-7 bg-brand" />
              <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#42516A]">
                Kakshya
              </span>
            </div>

            <h1 className="landing-v2-title text-balance text-[46px] font-semibold leading-[0.98] tracking-[-0.058em] text-[#102344] sm:text-[60px] lg:text-[72px]">
              A calmer way
              <br />
              to <span className="landing-v2-title-accent text-brand">teach.</span>
            </h1>

            <p className="landing-v2-typewriter mt-6 font-mono text-[12px] font-semibold tracking-[0.01em] text-[#2E405E] sm:text-[13px]">
              Prepare. Teach. Continue.
            </p>

            <div className="landing-v2-actions mt-8 flex w-full max-w-[520px] flex-col gap-3 sm:flex-row sm:justify-center">
              <Link
                to={signedIn && session?.role === 'teacher' ? '/app' : '/auth/teacher/login'}
                className="landing-v2-primary focus-ring inline-flex h-[50px] flex-1 items-center justify-center gap-2.5 rounded-[11px] bg-brand px-5 text-[14px] font-semibold text-white"
              >
                {signedIn && session?.role === 'teacher' ? 'Open teacher workspace' : "I'm a teacher"}
                <ArrowRight className="landing-v2-arrow" size={17} strokeWidth={2} aria-hidden="true" />
              </Link>

              <Link
                to={signedIn && session?.role === 'student' ? '/student' : '/auth/student/login'}
                className="landing-v2-secondary focus-ring inline-flex h-[50px] flex-1 items-center justify-center gap-2.5 rounded-[11px] border border-[#BCC9DB] bg-white/82 px-5 text-[14px] font-semibold text-[#18345D] backdrop-blur-md"
              >
                {signedIn && session?.role === 'student' ? 'Open student workspace' : "I'm a student"}
                <ArrowRight className="landing-v2-arrow" size={17} strokeWidth={2} aria-hidden="true" />
              </Link>
            </div>

            <Link
              to="/join"
              className="landing-v2-code-link focus-ring mt-5 inline-flex items-center gap-2 rounded-[8px] px-3 py-2 text-[12.5px] font-semibold text-brand"
            >
              Join with a class code
              <ArrowRight className="landing-v2-arrow" size={14} strokeWidth={2} aria-hidden="true" />
            </Link>
          </div>

          <div className="landing-v2-featurebar-wrap">
            <HeroFeatureBar />
          </div>
        </div>
      </section>

      <main>
        <section id="how-it-works" className="scroll-mt-20 bg-white px-5 py-20 sm:px-7 lg:px-8 lg:py-24">
          <div className="mx-auto max-w-[1120px]">
            <div data-landing-reveal className="landing-v2-reveal mx-auto max-w-[650px] text-center">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-brand">How it works</p>
              <h2 className="mt-3 text-[30px] font-semibold tracking-[-0.04em] text-[#102344] sm:text-[38px]">
                One rhythm for every class.
              </h2>
            </div>

            <div className="landing-v2-flow mt-12 grid gap-4 md:grid-cols-3">
              {flow.map(({ number, title, copy, icon: Icon }, index) => (
                <article
                  key={title}
                  data-landing-reveal
                  style={{ '--landing-delay': index * 90 + 'ms' }}
                  className="landing-v2-reveal landing-v2-flow-card relative rounded-[20px] border border-[#E1E7F0] bg-[#FBFCFE] p-6 text-center"
                >
                  <span className="mx-auto grid h-11 w-11 place-items-center rounded-[12px] bg-brand-soft text-brand">
                    <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
                  </span>
                  <span className="mt-5 block font-mono text-[9px] font-semibold tracking-[0.1em] text-[#A0ABBB]">{number}</span>
                  <h3 className="mt-1.5 text-[17px] font-semibold text-[#102344]">{title}</h3>
                  <p className="mx-auto mt-2 max-w-[250px] text-[12.5px] leading-6 text-[#667085]">{copy}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="teachers" className="scroll-mt-20 border-y border-[#E8EDF4] bg-[#F7F9FC] px-5 py-20 sm:px-7 lg:px-8 lg:py-24">
          <div className="mx-auto grid max-w-[1120px] gap-5 lg:grid-cols-2">
            <article data-landing-reveal className="landing-v2-reveal landing-v2-role-card rounded-[22px] border border-[#DDE6F3] bg-white p-7 sm:p-8">
              <span className="grid h-11 w-11 place-items-center rounded-[12px] bg-brand-soft text-brand">
                <Presentation size={19} strokeWidth={1.8} aria-hidden="true" />
              </span>
              <p className="mt-6 font-mono text-[9.5px] font-semibold uppercase tracking-[0.14em] text-brand">For teachers</p>
              <h2 className="mt-2 text-[28px] font-semibold tracking-[-0.04em] text-[#102344]">Keep the class ready.</h2>
              <p className="mt-3 max-w-[450px] text-[13px] leading-6 text-[#667085]">
                Classes, materials, live teaching and student access stay connected instead of being scattered across separate tools.
              </p>
              <Link
                to={signedIn && session?.role === 'teacher' ? '/app' : '/auth/teacher/login'}
                className="landing-v2-primary focus-ring mt-7 inline-flex h-11 items-center gap-2 rounded-[10px] bg-brand px-4 text-[12.5px] font-semibold text-white"
              >
                {signedIn && session?.role === 'teacher' ? 'Open workspace' : 'Teacher sign in'}
                <ArrowRight className="landing-v2-arrow" size={15} strokeWidth={2} />
              </Link>
            </article>

            <article id="students" data-landing-reveal style={{ '--landing-delay': '90ms' }} className="landing-v2-reveal landing-v2-role-card rounded-[22px] border border-[#DDEAE4] bg-white p-7 sm:p-8">
              <span className="grid h-11 w-11 place-items-center rounded-[12px] bg-success-soft text-success">
                <UsersRound size={19} strokeWidth={1.8} aria-hidden="true" />
              </span>
              <p className="mt-6 font-mono text-[9.5px] font-semibold uppercase tracking-[0.14em] text-success-strong">For students</p>
              <h2 className="mt-2 text-[28px] font-semibold tracking-[-0.04em] text-[#102344]">Enter the class directly.</h2>
              <p className="mt-3 max-w-[450px] text-[13px] leading-6 text-[#667085]">
                Use teacher-provided credentials, see only your classes and keep the learning material close to the session.
              </p>
              <Link
                to={signedIn && session?.role === 'student' ? '/student' : '/auth/student/login'}
                className="landing-v2-green focus-ring mt-7 inline-flex h-11 items-center gap-2 rounded-[10px] bg-success px-4 text-[12.5px] font-semibold text-white"
              >
                {signedIn && session?.role === 'student' ? 'Open workspace' : 'Student sign in'}
                <ArrowRight className="landing-v2-arrow" size={15} strokeWidth={2} />
              </Link>
            </article>
          </div>
        </section>
      </main>

      <footer className="bg-white px-5 py-8 sm:px-7 lg:px-8">
        <div className="mx-auto flex max-w-[1120px] flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <BrandMark />
            <p className="mt-2 text-[10.5px] text-[#7B8799]">Teach · Share · Grow</p>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] font-medium text-[#59667B]">
            <Link to="/auth/teacher/login" className="focus-ring rounded-[5px] hover:text-brand">Teacher</Link>
            <Link to="/auth/student/login" className="focus-ring rounded-[5px] hover:text-brand">Student</Link>
            <Link to="/join" className="focus-ring rounded-[5px] hover:text-brand">Class code</Link>
          </div>
        </div>
      </footer>
    </div>
  )
}

export default PublicLandingPage
