import { useEffect, useState } from 'react'
import {
  Accessibility,
  ArrowRight,
  BookOpen,
  FileText,
  Gauge,
  Layers3,
  Menu,
  Plus,
  Repeat2,
  Send,
  Sparkles,
  UsersRound,
  Video,
  X,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import BrandMark from '../components/BrandMark'
import { getAuthSession } from '../lib/localAuth'
import '../styles/PublicLandingPage.css'

const featureItems = [
  { label: 'Live teaching', icon: Video, tone: 'blue' },
  { label: 'Rich resources', icon: FileText, tone: 'green' },
  { label: 'Student access', icon: UsersRound, tone: 'violet' },
  { label: 'Built lightweight', icon: Gauge, tone: 'orange' },
]

const steps = [
  { number: '1', label: 'Create class', icon: Plus, tone: 'blue' },
  { number: '2', label: 'Teach live', icon: Video, tone: 'violet' },
  { number: '3', label: 'Keep learning', icon: BookOpen, tone: 'green' },
]

const teacherBullets = [
  { label: 'Create', icon: Plus, tone: 'blue' },
  { label: 'Reuse', icon: Layers3, tone: 'green' },
  { label: 'Teach', icon: Video, tone: 'violet' },
  { label: 'Share', icon: Send, tone: 'orange' },
]

const studentBullets = [
  { label: 'Join', icon: UsersRound, tone: 'blue' },
  { label: 'Follow', icon: Video, tone: 'violet' },
  { label: 'Access', icon: BookOpen, tone: 'green' },
  { label: 'Continue', icon: Repeat2, tone: 'orange' },
]

function toneClass(tone) {
  return `landing-v4-tone-${tone}`
}

function useLandingReveal() {
  useEffect(() => {
    const nodes = Array.from(document.querySelectorAll('[data-landing-reveal]'))
    if (!nodes.length) return undefined

    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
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
      { threshold: 0.16, rootMargin: '0px 0px -45px 0px' },
    )

    nodes.forEach((node) => observer.observe(node))
    return () => observer.disconnect()
  }, [])
}

function LandingHeader({ signedIn, workspaceHref }) {
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <header className="landing-v4-nav">
      <div className="landing-v4-shell landing-v4-nav-inner">
        <Link to="/" aria-label="Kakshya home" className="focus-ring rounded-[10px]">
          <BrandMark />
        </Link>

        <nav className="landing-v4-nav-links" aria-label="Public navigation">
          <a href="#how-it-works">How it works</a>
          <a href="#teachers">For teachers</a>
          <a href="#students">For students</a>
        </nav>

        <div className="landing-v4-desktop-actions ml-auto gap-2.5">
          <Link to="/auth" className="landing-v4-button landing-v4-button-secondary focus-ring">
            Sign in
          </Link>
          <Link
            to={signedIn ? workspaceHref : '/auth/teacher/register'}
            className="landing-v4-button landing-v4-button-primary focus-ring"
          >
            {signedIn ? 'Open workspace' : 'Get started'}
          </Link>
        </div>

        <button
          type="button"
          className="landing-v4-mobile-toggle focus-ring ml-auto h-10 w-10 rounded-[11px] border border-[#d8e1ed] bg-white text-[#193252]"
          aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((value) => !value)}
        >
          {menuOpen ? <X size={19} strokeWidth={1.9} /> : <Menu size={19} strokeWidth={1.9} />}
        </button>
      </div>

      {menuOpen ? (
        <div className="landing-v4-mobile-panel">
          <a href="#how-it-works" onClick={() => setMenuOpen(false)}>How it works</a>
          <a href="#teachers" onClick={() => setMenuOpen(false)}>For teachers</a>
          <a href="#students" onClick={() => setMenuOpen(false)}>For students</a>
          <div className="landing-v4-mobile-actions">
            <Link to="/auth" className="landing-v4-button landing-v4-button-secondary focus-ring">
              Sign in
            </Link>
            <Link
              to={signedIn ? workspaceHref : '/auth/teacher/register'}
              className="landing-v4-button landing-v4-button-primary focus-ring"
            >
              {signedIn ? 'Workspace' : 'Get started'}
            </Link>
          </div>
        </div>
      ) : null}
    </header>
  )
}

function OrbitChip({ className, icon: Icon, label }) {
  return (
    <div className={`landing-v4-orbit-chip ${className}`}>
      <span>
        <Icon size={29} strokeWidth={1.85} aria-hidden="true" />
        <span className="block">{label}</span>
      </span>
    </div>
  )
}

function HeroOrbits() {
  return (
    <>
      <div className="landing-v4-orbit landing-v4-orbit-left" aria-hidden="true">
        <div className="landing-v4-orbit-line" />
        <OrbitChip className="landing-v4-orbit-chip-a" icon={Video} label="Live" />
        <OrbitChip className="landing-v4-orbit-chip-b" icon={FileText} label="Resources" />
      </div>

      <div className="landing-v4-orbit landing-v4-orbit-right" aria-hidden="true">
        <div className="landing-v4-orbit-line" />
        <OrbitChip className="landing-v4-orbit-chip-a" icon={UsersRound} label="Students" />
        <OrbitChip className="landing-v4-orbit-chip-b" icon={Gauge} label="Lightweight" />
      </div>
    </>
  )
}

function FeatureStrip() {
  return (
    <div className="landing-v4-feature-strip">
      {featureItems.map(({ label, icon: Icon, tone }) => (
        <div className="landing-v4-feature-item" key={label}>
          <span className={`landing-v4-feature-icon ${toneClass(tone)}`}>
            <Icon size={20} strokeWidth={1.9} aria-hidden="true" />
          </span>
          <span>{label}</span>
        </div>
      ))}
    </div>
  )
}

function StepCard({ number, label, icon: Icon, tone, delay = 0 }) {
  return (
    <article
      data-landing-reveal
      className="landing-v4-step landing-v4-reveal"
      style={{ '--landing-v4-delay': `${delay}ms` }}
    >
      <span className={`landing-v4-step-number ${toneClass(tone)}`}>{number}</span>
      <div className="landing-v4-step-content">
        <span className={`landing-v4-mini-icon ${toneClass(tone)}`}>
          <Icon size={22} strokeWidth={1.9} aria-hidden="true" />
        </span>
        <div>
          <h3>{label}</h3>
          <div className="landing-v4-pulse-lines" aria-hidden="true">
            <span />
            <span />
          </div>
        </div>
      </div>
    </article>
  )
}

function BulletGrid({ items }) {
  return (
    <div className="landing-v4-bullet-grid">
      {items.map(({ label, icon: Icon, tone }) => (
        <div className="landing-v4-bullet" key={label}>
          <span>
            <span className={`landing-v4-mini-icon ${toneClass(tone)}`}>
              <Icon size={18} strokeWidth={1.9} aria-hidden="true" />
            </span>
            <span className="block">{label}</span>
          </span>
        </div>
      ))}
    </div>
  )
}

function PublicLandingPage() {
  useLandingReveal()

  const session = getAuthSession()
  const signedIn = Boolean(session)
  const workspaceHref = session?.role === 'student' ? '/student' : '/app'
  const teacherHref = signedIn && session?.role === 'teacher' ? '/app' : '/auth/teacher/register'
  const studentHref = signedIn && session?.role === 'student' ? '/student' : '/join'

  return (
    <div className="landing-v4 min-h-screen">
      <LandingHeader signedIn={signedIn} workspaceHref={workspaceHref} />

      <main>
        <section className="landing-v4-hero">
          <div className="landing-v4-shell landing-v4-hero-inner">
            <HeroOrbits />

            <div className="landing-v4-hero-copy">
              <div className="landing-v4-eyebrow">Teach · Share · Grow</div>
              <h1 className="landing-v4-title">
                A calmer way
                <br />
                to <span className="landing-v4-title-accent">teach.</span>
              </h1>

              <div className="landing-v4-hero-actions">
                <Link to={teacherHref} className="landing-v4-button landing-v4-button-primary focus-ring">
                  {signedIn && session?.role === 'teacher' ? 'Open workspace' : 'Start teaching'}
                  <ArrowRight className="landing-v4-arrow" size={16} strokeWidth={2} aria-hidden="true" />
                </Link>

                <Link to={studentHref} className="landing-v4-button landing-v4-button-secondary focus-ring">
                  {signedIn && session?.role === 'student' ? 'Open your classes' : 'Join your class'}
                  <ArrowRight className="landing-v4-arrow" size={16} strokeWidth={2} aria-hidden="true" />
                </Link>
              </div>

              {!signedIn ? (
                <Link to="/join" className="landing-v4-code-link focus-ring">
                  Have a class code?
                  <ArrowRight className="landing-v4-arrow" size={13} strokeWidth={2} aria-hidden="true" />
                </Link>
              ) : null}
            </div>
          </div>

          <div className="landing-v4-shell">
            <FeatureStrip />
          </div>
        </section>

        <section id="how-it-works" className="landing-v4-section scroll-mt-20">
          <div className="landing-v4-shell">
            <div data-landing-reveal className="landing-v4-section-heading landing-v4-reveal">
              <p className="landing-v4-kicker">How Kakshya works</p>
              <h2>Prepare. Teach. Continue.</h2>
            </div>

            <div className="landing-v4-steps">
              {steps.map((step, index) => <StepCard key={step.label} {...step} delay={index * 90} />)}
            </div>
          </div>
        </section>

        <section className="landing-v4-section landing-v4-section-soft">
          <div className="landing-v4-shell landing-v4-role-grid">
            <article
              id="teachers"
              data-landing-reveal
              className="landing-v4-role-card landing-v4-role-teacher landing-v4-reveal scroll-mt-20"
            >
              <p className="landing-v4-kicker">For teachers</p>
              <h2>Create. Teach. Share.</h2>
              <BulletGrid items={teacherBullets} />
              <Link to={teacherHref} className="landing-v4-button landing-v4-button-primary focus-ring">
                {signedIn && session?.role === 'teacher' ? 'Open workspace' : 'Start teaching'}
                <ArrowRight className="landing-v4-arrow" size={15} strokeWidth={2} aria-hidden="true" />
              </Link>
            </article>

            <article
              id="students"
              data-landing-reveal
              className="landing-v4-role-card landing-v4-role-student landing-v4-reveal scroll-mt-20"
              style={{ '--landing-v4-delay': '90ms' }}
            >
              <p className="landing-v4-kicker !text-[#079455]">For students</p>
              <h2>Join. Follow. Continue.</h2>
              <BulletGrid items={studentBullets} />
              <Link to={studentHref} className="landing-v4-button landing-v4-button-green focus-ring">
                {signedIn && session?.role === 'student' ? 'Open your classes' : 'Join your class'}
                <ArrowRight className="landing-v4-arrow" size={15} strokeWidth={2} aria-hidden="true" />
              </Link>
            </article>
          </div>
        </section>

        <section className="landing-v4-commitment">
          <div data-landing-reveal className="landing-v4-shell landing-v4-reveal">
            <p className="landing-v4-kicker">Built with care</p>
            <div className="landing-v4-commitment-row">
              <div className="landing-v4-commitment-item">
                <span className="landing-v4-mini-icon landing-v4-tone-green">
                  <Accessibility size={17} strokeWidth={1.9} aria-hidden="true" />
                </span>
                Accessible
              </div>
              <div className="landing-v4-commitment-item">
                <span className="landing-v4-mini-icon landing-v4-tone-blue">
                  <UsersRound size={17} strokeWidth={1.9} aria-hidden="true" />
                </span>
                Student-friendly
              </div>
              <div className="landing-v4-commitment-item">
                <span className="landing-v4-mini-icon landing-v4-tone-violet">
                  <Sparkles size={17} strokeWidth={1.9} aria-hidden="true" />
                </span>
                Simple by design
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="landing-v4-footer">
        <div className="landing-v4-shell landing-v4-footer-inner">
          <div>
            <BrandMark />
            <p className="landing-v4-footer-tagline">A calmer way to teach.</p>
          </div>

          <nav className="landing-v4-footer-links" aria-label="Footer navigation">
            <a href="#how-it-works">How it works</a>
            <a href="#teachers">Teachers</a>
            <a href="#students">Students</a>
          </nav>

          <p className="landing-v4-copyright">© 2026 Kakshya</p>
        </div>
      </footer>
    </div>
  )
}

export default PublicLandingPage
