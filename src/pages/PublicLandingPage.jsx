import { useEffect, useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  Check,
  FileText,
  Github,
  GraduationCap,
  Layers3,
  Menu,
  Presentation,
  Send,
  Sparkles,
  UsersRound,
  Video,
  Wifi,
  X,
  Youtube,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import BrandMark from '../components/BrandMark'
import { getAuthSession } from '../lib/localAuth'

const featureItems = [
  {
    title: 'Organised resources',
    copy: 'Keep everything ready',
    icon: Layers3,
    tone: 'blue',
  },
  {
    title: 'Live teaching',
    copy: 'Smooth and reliable',
    icon: Video,
    tone: 'green',
  },
  {
    title: 'Student access',
    copy: 'Simple, teacher-controlled',
    icon: UsersRound,
    tone: 'violet',
  },
  {
    title: 'Lightweight & fast',
    copy: 'Built for uneven bandwidth',
    icon: Sparkles,
    tone: 'mint',
  },
]

const steps = [
  {
    number: '01',
    title: 'Prepare',
    copy: 'Keep the material for a class ready before the session starts.',
    icon: FileText,
    tone: 'blue',
  },
  {
    number: '02',
    title: 'Teach',
    copy: 'Start class and move between resources without breaking the lesson.',
    icon: Presentation,
    tone: 'violet',
  },
  {
    number: '03',
    title: 'Continue',
    copy: 'Students return to the same class, material and learning context.',
    icon: BookOpen,
    tone: 'green',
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
    <header className="landing-v3-nav relative z-50">
      <div className="mx-auto flex h-[74px] max-w-[1220px] items-center px-5 sm:px-7 lg:px-8">
        <Link to="/" aria-label="Kakshya home" className="focus-ring rounded-[10px]">
          <BrandMark />
        </Link>

        <nav
          className="landing-v3-nav-pill absolute left-1/2 hidden -translate-x-1/2 items-center gap-8 rounded-full border border-[#E4EAF2] bg-white/92 px-7 py-2.5 text-[12px] font-semibold text-[#24334D] shadow-[0_8px_26px_rgba(38,61,99,0.06)] backdrop-blur-xl md:flex"
          aria-label="Public navigation"
        >
          {navItems.map(([label, href]) => (
            <a key={href} href={href} className="landing-v3-nav-link focus-ring rounded-[6px] px-1 py-1">
              {label}
            </a>
          ))}
        </nav>

        <div className="ml-auto hidden items-center gap-2.5 md:flex">
          <Link
            to="/auth"
            className="landing-v3-ghost focus-ring inline-flex h-10 items-center justify-center rounded-[10px] border border-[#D5DEEA] bg-white px-4 text-[12.5px] font-semibold text-[#24334D]"
          >
            Sign in
          </Link>
          <Link
            to={signedIn ? workspaceHref : '/auth/teacher/register'}
            className="landing-v3-primary focus-ring inline-flex h-10 items-center justify-center gap-2 rounded-[10px] bg-brand px-4 text-[12.5px] font-semibold text-white"
          >
            {signedIn ? 'Open workspace' : 'Get started'}
            <ArrowRight className="landing-v3-arrow" size={15} strokeWidth={2} aria-hidden="true" />
          </Link>
        </div>

        <button
          type="button"
          aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((value) => !value)}
          className="focus-ring ml-auto grid h-10 w-10 place-items-center rounded-[10px] border border-line bg-white text-ink md:hidden"
        >
          {menuOpen ? <X size={20} strokeWidth={1.8} /> : <Menu size={20} strokeWidth={1.8} />}
        </button>
      </div>

      {menuOpen ? (
        <div className="landing-v3-mobile-menu mx-4 rounded-[16px] border border-line bg-white p-3 shadow-[0_18px_50px_rgba(19,38,71,0.12)] md:hidden">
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
            <Link to="/auth" className="focus-ring inline-flex h-11 items-center justify-center rounded-[10px] border border-line text-[12px] font-semibold text-ink">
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

function FloatingCard({ className = '', icon: Icon, title, copy, tone = 'blue', status }) {
  return (
    <div className={'landing-v3-float-card ' + className}>
      <span className={'landing-v3-float-icon tone-' + tone}>
        <Icon size={17} strokeWidth={1.9} aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-[10px] font-semibold text-[#172A4A]">{title}</p>
        <p className="mt-0.5 text-[8.5px] text-[#7B8799]">{copy}</p>
      </div>
      {status ? <span className="ml-auto h-2 w-2 shrink-0 rounded-full bg-success" /> : null}
    </div>
  )
}

function HeroArt() {
  return (
    <div className="landing-v3-art pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      <div className="landing-v3-blob landing-v3-blob-left-a" />
      <div className="landing-v3-blob landing-v3-blob-left-b" />
      <div className="landing-v3-blob landing-v3-blob-left-c" />
      <div className="landing-v3-blob landing-v3-blob-right-a" />
      <div className="landing-v3-blob landing-v3-blob-right-b" />
      <div className="landing-v3-blob landing-v3-blob-right-c" />

      <div className="landing-v3-orbit landing-v3-orbit-left" />
      <div className="landing-v3-orbit landing-v3-orbit-right" />

      <span className="landing-v3-orbit-dot landing-v3-dot-a" />
      <span className="landing-v3-orbit-dot landing-v3-dot-b" />
      <span className="landing-v3-orbit-dot landing-v3-dot-c" />
      <span className="landing-v3-orbit-dot landing-v3-dot-d" />

      <FloatingCard
        className="landing-v3-card-live"
        icon={Video}
        title="Live class"
        copy="Teach in real time"
        tone="blue"
        status
      />
      <FloatingCard
        className="landing-v3-card-resource"
        icon={FileText}
        title="Resources"
        copy="Notes, PDFs, links"
        tone="blue"
      />
      <div className="landing-v3-icon-tile landing-v3-cap-tile">
        <GraduationCap size={22} strokeWidth={1.8} />
      </div>

      <FloatingCard
        className="landing-v3-card-student"
        icon={UsersRound}
        title="Students"
        copy="All in one place"
        tone="green"
      />
      <FloatingCard
        className="landing-v3-card-code"
        icon={ArrowRight}
        title="Join with code"
        copy="Quick access request"
        tone="blue"
      />
      <div className="landing-v3-icon-tile landing-v3-send-tile">
        <Send size={20} strokeWidth={1.8} />
      </div>
    </div>
  )
}

function FeatureRail() {
  return (
    <div className="landing-v3-feature-rail grid overflow-hidden rounded-[20px] border border-[#E3E9F2] bg-white/92 shadow-[0_16px_50px_rgba(31,59,105,0.08)] backdrop-blur-xl sm:grid-cols-2 lg:grid-cols-4">
      {featureItems.map(({ title, copy, icon: Icon, tone }, index) => (
        <div
          key={title}
          className="landing-v3-feature-cell"
          style={{ '--feature-delay': index * 80 + 'ms' }}
        >
          <span className={'landing-v3-feature-icon tone-' + tone}>
            <Icon size={18} strokeWidth={1.9} aria-hidden="true" />
          </span>
          <div>
            <p className="text-[11px] font-semibold text-[#172A4A]">{title}</p>
            <p className="mt-0.5 text-[9px] text-[#7B8799]">{copy}</p>
          </div>
        </div>
      ))}
    </div>
  )
}

function TeacherMockup() {
  return (
    <div className="landing-v3-teacher-mockup" aria-hidden="true">
      <div className="landing-v3-mini-brand">
        <span className="h-4 w-4 rounded-[4px] bg-brand" />
        <span>Kakshya</span>
      </div>
      <div className="mt-4 space-y-2">
        {['My Classes', 'Resources', 'Students', 'Settings'].map((label, index) => (
          <div key={label} className={'landing-v3-mini-row ' + (index === 0 ? 'is-active' : '')}>
            <span className="h-2.5 w-2.5 rounded-[3px] border border-current" />
            {label}
          </div>
        ))}
      </div>
      <div className="landing-v3-mini-panel">
        <div className="h-2 w-[58%] rounded-full bg-[#DCE6F5]" />
        <div className="mt-3 h-2 w-[82%] rounded-full bg-[#EEF2F7]" />
        <div className="mt-2 h-2 w-[66%] rounded-full bg-[#EEF2F7]" />
      </div>
    </div>
  )
}

function StudentMockup() {
  return (
    <div className="landing-v3-student-mockup" aria-hidden="true">
      <span className="grid h-11 w-11 place-items-center rounded-full bg-brand-soft text-brand">
        <UsersRound size={18} strokeWidth={1.9} />
      </span>
      <div className="mt-5 flex items-center gap-2 rounded-[10px] border border-[#DCE5F0] bg-white px-3 py-2.5 shadow-[0_8px_20px_rgba(25,54,102,0.05)]">
        <span className="flex-1 text-[8.5px] text-[#98A2B3]">Enter class code</span>
        <span className="grid h-7 w-7 place-items-center rounded-[7px] bg-brand text-white">
          <ArrowRight size={13} strokeWidth={2} />
        </span>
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
    <div className="landing-v3 min-h-screen bg-white text-ink">
      <LandingHeader signedIn={signedIn} workspaceHref={workspaceHref} />

      <main>
        <section className="landing-v3-hero relative overflow-hidden">
          <HeroArt />

          <div className="relative z-10 mx-auto max-w-[1220px] px-5 pb-8 pt-[68px] sm:px-7 sm:pt-[82px] lg:px-8 lg:pt-[92px]">
            <div className="mx-auto flex min-h-[500px] max-w-[720px] flex-col items-center justify-center pb-16 text-center">
              <div className="landing-v3-eyebrow flex items-center gap-3">
                <span className="h-px w-7 bg-brand/55" />
                <span className="font-mono text-[9px] font-semibold uppercase tracking-[0.2em] text-brand">
                  Teach · Share · Grow
                </span>
                <span className="h-px w-7 bg-brand/55" />
              </div>

              <h1 className="landing-v3-title mt-5 text-balance text-[46px] font-semibold leading-[0.98] tracking-[-0.06em] text-[#102344] sm:text-[60px] lg:text-[70px]">
                A calmer way
                <br />
                to <span className="landing-v3-title-accent text-brand">teach.</span>
              </h1>

              <p className="landing-v3-subtitle mt-6 max-w-[560px] text-balance text-[14px] leading-6 text-[#53627A] sm:text-[15px]">
                Keep your class, materials and students in one place.
                <br className="hidden sm:block" />
                <span className="landing-v3-typewriter">Prepare. Teach. Continue.</span>
              </p>

              <div className="landing-v3-actions mt-7 flex w-full max-w-[500px] flex-col gap-3 sm:flex-row">
                <Link
                  to={signedIn && session?.role === 'teacher' ? '/app' : '/auth/teacher/login'}
                  className="landing-v3-primary focus-ring inline-flex h-[48px] flex-1 items-center justify-center gap-2.5 rounded-[10px] bg-brand px-5 text-[13.5px] font-semibold text-white"
                >
                  {signedIn && session?.role === 'teacher' ? 'Open teacher workspace' : "I'm a teacher"}
                  <ArrowRight className="landing-v3-arrow" size={16} strokeWidth={2} aria-hidden="true" />
                </Link>

                <Link
                  to={signedIn && session?.role === 'student' ? '/student' : '/auth/student/login'}
                  className="landing-v3-secondary focus-ring inline-flex h-[48px] flex-1 items-center justify-center gap-2.5 rounded-[10px] border border-[#BFCBDD] bg-white px-5 text-[13.5px] font-semibold text-[#193252]"
                >
                  {signedIn && session?.role === 'student' ? 'Open student workspace' : 'Join as a student'}
                  <ArrowRight className="landing-v3-arrow" size={16} strokeWidth={2} aria-hidden="true" />
                </Link>
              </div>

              <Link
                to="/join"
                className="landing-v3-code-link focus-ring mt-4 inline-flex items-center gap-2 rounded-[7px] px-2 py-1.5 text-[11.5px] font-semibold text-brand"
              >
                Join with a class code
                <ArrowRight className="landing-v3-arrow" size={13} strokeWidth={2} aria-hidden="true" />
              </Link>
            </div>

            <div className="landing-v3-rail-wrap">
              <FeatureRail />
            </div>
          </div>
        </section>

        <section id="how-it-works" className="scroll-mt-20 bg-white px-5 pb-16 pt-16 sm:px-7 lg:px-8 lg:pb-20 lg:pt-20">
          <div className="mx-auto max-w-[1120px]">
            <div data-landing-reveal className="landing-v3-reveal mx-auto max-w-[640px] text-center">
              <div className="flex items-center justify-center gap-3">
                <span className="h-px w-6 bg-brand/55" />
                <p className="font-mono text-[9px] font-semibold uppercase tracking-[0.2em] text-brand">How it works</p>
                <span className="h-px w-6 bg-brand/55" />
              </div>
              <h2 className="mt-3 text-[30px] font-semibold tracking-[-0.045em] text-[#102344] sm:text-[38px]">
                One rhythm for every class.
              </h2>
            </div>

            <div className="mt-10 grid gap-4 md:grid-cols-3">
              {steps.map(({ number, title, copy, icon: Icon, tone }, index) => (
                <article
                  key={title}
                  data-landing-reveal
                  style={{ '--landing-delay': index * 85 + 'ms' }}
                  className={'landing-v3-reveal landing-v3-step-card tone-' + tone}
                >
                  <div className="relative z-10 flex items-center gap-2.5">
                    <span className={'landing-v3-step-number tone-' + tone}>{number}</span>
                    <span className={'landing-v3-step-icon tone-' + tone}>
                      <Icon size={18} strokeWidth={1.9} aria-hidden="true" />
                    </span>
                  </div>
                  <div className="relative z-10 mt-5">
                    <h3 className="text-[17px] font-semibold text-[#102344]">{title}</h3>
                    <p className="mt-2 max-w-[250px] text-[12px] leading-5 text-[#667085]">{copy}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="bg-white px-5 pb-16 sm:px-7 lg:px-8 lg:pb-20">
          <div className="mx-auto grid max-w-[1120px] gap-4 lg:grid-cols-2">
            <article
              id="teachers"
              data-landing-reveal
              className="landing-v3-reveal landing-v3-role-card landing-v3-teacher-card scroll-mt-20"
            >
              <div className="relative z-10 max-w-[52%] min-w-[280px]">
                <p className="font-mono text-[9px] font-semibold uppercase tracking-[0.18em] text-brand">For teachers</p>
                <h2 className="mt-3 text-[28px] font-semibold leading-[1.05] tracking-[-0.045em] text-[#102344]">
                  Keep the class ready.
                </h2>
                <p className="mt-3 text-[12px] leading-5 text-[#5F6C80]">
                  Classes, materials, live teaching and student access stay connected in one place.
                </p>

                <div className="mt-5 space-y-2.5">
                  {['Organise lessons and resources', 'Teach live with ease', 'Share with your students'].map((item) => (
                    <div key={item} className="flex items-center gap-2 text-[10.5px] font-medium text-[#40506A]">
                      <span className="grid h-5 w-5 place-items-center rounded-full bg-brand-soft text-brand">
                        <Check size={12} strokeWidth={2.2} />
                      </span>
                      {item}
                    </div>
                  ))}
                </div>

                <Link
                  to={signedIn && session?.role === 'teacher' ? '/app' : '/auth/teacher/login'}
                  className="landing-v3-primary focus-ring mt-7 inline-flex h-11 items-center gap-2 rounded-[9px] bg-brand px-4 text-[12px] font-semibold text-white"
                >
                  {signedIn && session?.role === 'teacher' ? 'Open workspace' : 'Teacher sign in'}
                  <ArrowRight className="landing-v3-arrow" size={15} strokeWidth={2} />
                </Link>
              </div>

              <div className="landing-v3-role-art landing-v3-teacher-art" aria-hidden="true">
                <div className="landing-v3-role-orb landing-v3-role-orb-blue" />
                <TeacherMockup />
              </div>
            </article>

            <article
              id="students"
              data-landing-reveal
              style={{ '--landing-delay': '80ms' }}
              className="landing-v3-reveal landing-v3-role-card landing-v3-student-card scroll-mt-20"
            >
              <div className="relative z-10 max-w-[54%] min-w-[280px]">
                <p className="font-mono text-[9px] font-semibold uppercase tracking-[0.18em] text-success-strong">For students</p>
                <h2 className="mt-3 text-[28px] font-semibold leading-[1.05] tracking-[-0.045em] text-[#102344]">
                  Enter the class directly.
                </h2>
                <p className="mt-3 text-[12px] leading-5 text-[#5F6C80]">
                  Use teacher-provided credentials, see only your classes and keep the learning material close.
                </p>

                <div className="mt-5 space-y-2.5">
                  {['Sign in with teacher access', 'Access your class materials', 'Learn without switching tools'].map((item) => (
                    <div key={item} className="flex items-center gap-2 text-[10.5px] font-medium text-[#40506A]">
                      <span className="grid h-5 w-5 place-items-center rounded-full bg-success-soft text-success">
                        <Check size={12} strokeWidth={2.2} />
                      </span>
                      {item}
                    </div>
                  ))}
                </div>

                <Link
                  to={signedIn && session?.role === 'student' ? '/student' : '/auth/student/login'}
                  className="landing-v3-green focus-ring mt-7 inline-flex h-11 items-center gap-2 rounded-[9px] bg-success px-4 text-[12px] font-semibold text-white"
                >
                  {signedIn && session?.role === 'student' ? 'Open student workspace' : 'Student sign in'}
                  <ArrowRight className="landing-v3-arrow" size={15} strokeWidth={2} />
                </Link>
              </div>

              <div className="landing-v3-role-art landing-v3-student-art" aria-hidden="true">
                <div className="landing-v3-role-orb landing-v3-role-orb-green" />
                <StudentMockup />
              </div>
            </article>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#E5EAF1] bg-white px-5 py-8 sm:px-7 lg:px-8">
        <div className="mx-auto max-w-[1120px]">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <BrandMark />
              <p className="mt-2 text-[10px] text-[#7B8799]">Teach · Share · Grow</p>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
              <a href="#how-it-works" className="focus-ring rounded-[5px] text-[10.5px] font-medium text-[#4F5D73] hover:text-brand">How it works</a>
              <a href="#teachers" className="focus-ring rounded-[5px] text-[10.5px] font-medium text-[#4F5D73] hover:text-brand">For teachers</a>
              <a href="#students" className="focus-ring rounded-[5px] text-[10.5px] font-medium text-[#4F5D73] hover:text-brand">For students</a>
              <span className="hidden h-4 w-px bg-[#D8E0EB] sm:block" />
              <a href="https://www.youtube.com" aria-label="YouTube" className="focus-ring text-[#667085] hover:text-brand">
                <Youtube size={15} strokeWidth={1.8} />
              </a>
              <a href="https://github.com" aria-label="GitHub" className="focus-ring text-[#667085] hover:text-brand">
                <Github size={15} strokeWidth={1.8} />
              </a>
              <span aria-label="Kakshya social" className="text-[13px] font-semibold text-[#667085]">𝕏</span>
            </div>
          </div>

          <div className="mt-6 flex flex-col gap-3 border-t border-[#E8EDF4] pt-4 text-[9.5px] text-[#8792A4] sm:flex-row sm:items-center sm:justify-between">
            <p>© 2026 Kakshya. All rights reserved.</p>
            <div className="flex gap-4">
              <span>Privacy</span>
              <span>Terms</span>
              <span>Contact</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  )
}

export default PublicLandingPage
