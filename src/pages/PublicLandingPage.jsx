import { useEffect, useState } from 'react'
import '@fontsource/manrope/400.css'
import '@fontsource/manrope/500.css'
import '@fontsource/manrope/600.css'
import '@fontsource/manrope/700.css'
import '@fontsource/manrope/800.css'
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

const features = [
  { label: 'Live teaching', icon: Video, tone: 'blue' },
  { label: 'Rich resources', icon: FileText, tone: 'green' },
  { label: 'Student access', icon: UsersRound, tone: 'violet' },
  { label: 'Built lightweight', icon: Gauge, tone: 'orange' },
]

const steps = [
  { number: '1', label: 'Create a class', icon: Plus, tone: 'blue' },
  { number: '2', label: 'Teach live', icon: Video, tone: 'violet' },
  { number: '3', label: 'Keep learning', icon: BookOpen, tone: 'green' },
]

const teacherItems = [
  { label: 'Create classes', icon: Plus, tone: 'blue' },
  { label: 'Reuse resources', icon: Layers3, tone: 'green' },
  { label: 'Teach live', icon: Video, tone: 'violet' },
  { label: 'Share simply', icon: Send, tone: 'orange' },
]

const studentItems = [
  { label: 'Join a class', icon: UsersRound, tone: 'blue' },
  { label: 'Access resources', icon: BookOpen, tone: 'green' },
  { label: 'Follow live', icon: Video, tone: 'violet' },
  { label: 'Keep learning', icon: Repeat2, tone: 'orange' },
]

function toneClass(tone) {
  return `landing-v5-tone-${tone}`
}

function useLandingMotion() {
  useEffect(() => {
    const nodes = Array.from(document.querySelectorAll('[data-landing-motion]'))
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
      { threshold: 0.16, rootMargin: '0px 0px -48px 0px' },
    )

    nodes.forEach((node) => observer.observe(node))
    return () => observer.disconnect()
  }, [])
}

function LandingHeader({ signedIn, workspaceHref }) {
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <header className="landing-v5-header">
      <div className="landing-v5-shell landing-v5-header-inner">
        <Link to="/" aria-label="Kakshya home" className="focus-ring rounded-xl">
          <BrandMark />
        </Link>

        <nav className="landing-v5-nav" aria-label="Public navigation">
          <a href="#how-it-works">How it works</a>
          <a href="#teachers">For teachers</a>
          <a href="#students">For students</a>
        </nav>

        <div className="landing-v5-header-actions">
          <Link to="/auth" className="landing-v5-btn landing-v5-btn-ghost focus-ring">
            Sign in
          </Link>
          <Link
            to={signedIn ? workspaceHref : '/auth/teacher/register'}
            className="landing-v5-btn landing-v5-btn-primary focus-ring"
          >
            {signedIn ? 'Open workspace' : 'Get started'}
            <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
          </Link>
        </div>

        <button
          type="button"
          className="landing-v5-menu-button focus-ring"
          aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((value) => !value)}
        >
          {menuOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>

      {menuOpen ? (
        <div className="landing-v5-mobile-menu">
          <a href="#how-it-works" onClick={() => setMenuOpen(false)}>How it works</a>
          <a href="#teachers" onClick={() => setMenuOpen(false)}>For teachers</a>
          <a href="#students" onClick={() => setMenuOpen(false)}>For students</a>
          <div className="landing-v5-mobile-actions">
            <Link to="/auth" className="landing-v5-btn landing-v5-btn-ghost focus-ring">Sign in</Link>
            <Link
              to={signedIn ? workspaceHref : '/auth/teacher/register'}
              className="landing-v5-btn landing-v5-btn-primary focus-ring"
            >
              {signedIn ? 'Workspace' : 'Get started'}
            </Link>
          </div>
        </div>
      ) : null}
    </header>
  )
}

function HeroCard({ icon: Icon, label, tone, className }) {
  return (
    <div className={`landing-v5-hero-card ${toneClass(tone)} ${className}`} aria-hidden="true">
      <Icon size={30} strokeWidth={1.9} />
      <span>{label}</span>
    </div>
  )
}

function HeroVisuals() {
  return (
    <>
      <div className="landing-v5-orbit landing-v5-orbit-left" aria-hidden="true">
        <span className="landing-v5-orbit-line" />
        <span className="landing-v5-orbit-dot landing-v5-orbit-dot-a" />
        <span className="landing-v5-orbit-dot landing-v5-orbit-dot-b" />
        <HeroCard className="landing-v5-card-live" icon={Video} label="Live" tone="blue" />
        <HeroCard className="landing-v5-card-resource" icon={FileText} label="Resources" tone="green" />
      </div>

      <div className="landing-v5-orbit landing-v5-orbit-right" aria-hidden="true">
        <span className="landing-v5-orbit-line" />
        <span className="landing-v5-orbit-dot landing-v5-orbit-dot-a" />
        <span className="landing-v5-orbit-dot landing-v5-orbit-dot-b" />
        <HeroCard className="landing-v5-card-student" icon={UsersRound} label="Students" tone="violet" />
        <HeroCard className="landing-v5-card-light" icon={Gauge} label="Lightweight" tone="orange" />
      </div>
    </>
  )
}

function FeatureStrip() {
  return (
    <div data-landing-motion className="landing-v5-feature-strip landing-v5-motion">
      {features.map(({ label, icon: Icon, tone }) => (
        <div className="landing-v5-feature" key={label}>
          <span className={`landing-v5-feature-icon ${toneClass(tone)}`}>
            <Icon size={22} strokeWidth={1.9} aria-hidden="true" />
          </span>
          <span>{label}</span>
          <i className={toneClass(tone)} aria-hidden="true" />
        </div>
      ))}
    </div>
  )
}

function StepCard({ number, label, icon: Icon, tone, delay = 0 }) {
  return (
    <article
      data-landing-motion
      className="landing-v5-step landing-v5-motion"
      style={{ '--landing-motion-delay': `${delay}ms` }}
    >
      <span className={`landing-v5-step-number ${toneClass(tone)}`}>{number}</span>
      <span className={`landing-v5-step-icon ${toneClass(tone)}`}>
        <Icon size={25} strokeWidth={1.9} aria-hidden="true" />
      </span>
      <div>
        <h3>{label}</h3>
        <div className="landing-v5-step-lines" aria-hidden="true">
          <span />
          <span />
        </div>
      </div>
    </article>
  )
}

function ActionGrid({ items }) {
  return (
    <div className="landing-v5-action-grid">
      {items.map(({ label, icon: Icon, tone }) => (
        <div className="landing-v5-action-item" key={label}>
          <span className={`landing-v5-action-icon ${toneClass(tone)}`}>
            <Icon size={21} strokeWidth={1.9} aria-hidden="true" />
          </span>
          <span>{label}</span>
        </div>
      ))}
    </div>
  )
}

function PublicLandingPage() {
  useLandingMotion()

  const session = getAuthSession()
  const signedIn = Boolean(session)
  const workspaceHref = session?.role === 'student' ? '/student' : '/app'
  const teacherHref = signedIn && session?.role === 'teacher' ? '/app' : '/auth/teacher/register'
  const studentHref = signedIn && session?.role === 'student' ? '/student' : '/join'

  return (
    <div className="landing-v5">
      <LandingHeader signedIn={signedIn} workspaceHref={workspaceHref} />

      <main>
        <section className="landing-v5-hero">
          <div className="landing-v5-shell landing-v5-hero-inner">
            <HeroVisuals />

            <div className="landing-v5-hero-copy">
              <p className="landing-v5-eyebrow">Teach · Share · Grow</p>
              <h1>
                A calmer way
                <br />
                to <span>teach.</span>
              </h1>

              <div className="landing-v5-hero-actions">
                <Link to={teacherHref} className="landing-v5-btn landing-v5-btn-primary landing-v5-btn-large focus-ring">
                  {signedIn && session?.role === 'teacher' ? 'Open workspace' : 'Start teaching'}
                  <ArrowRight size={17} strokeWidth={2} aria-hidden="true" />
                </Link>

                <Link to={studentHref} className="landing-v5-btn landing-v5-btn-ghost landing-v5-btn-large focus-ring">
                  {signedIn && session?.role === 'student' ? 'Open your classes' : 'Join your class'}
                  <ArrowRight size={17} strokeWidth={2} aria-hidden="true" />
                </Link>
              </div>

              {!signedIn ? (
                <Link to="/join" className="landing-v5-code-link focus-ring">
                  Have a class code?
                  <span>Join here</span>
                  <ArrowRight size={14} strokeWidth={2} aria-hidden="true" />
                </Link>
              ) : null}
            </div>
          </div>

          <div className="landing-v5-shell">
            <FeatureStrip />
          </div>
        </section>

        <section id="how-it-works" className="landing-v5-section landing-v5-how scroll-mt-20">
          <div className="landing-v5-shell">
            <div data-landing-motion className="landing-v5-section-heading landing-v5-motion">
              <p className="landing-v5-kicker">How Kakshya works</p>
              <h2>Prepare. Teach. Continue.</h2>
              <p>One simple rhythm for every class.</p>
            </div>

            <div className="landing-v5-steps">
              {steps.map((step, index) => (
                <StepCard key={step.label} {...step} delay={index * 90} />
              ))}
            </div>
          </div>
        </section>

        <section className="landing-v5-section landing-v5-role-section">
          <div className="landing-v5-shell landing-v5-role-grid">
            <article
              id="teachers"
              data-landing-motion
              className="landing-v5-role-card landing-v5-role-teacher landing-v5-motion scroll-mt-20"
            >
              <p className="landing-v5-kicker">For teachers</p>
              <h2>Create. Teach. Share.</h2>
              <ActionGrid items={teacherItems} />
              <Link to={teacherHref} className="landing-v5-btn landing-v5-btn-primary focus-ring">
                {signedIn && session?.role === 'teacher' ? 'Open workspace' : 'Start teaching'}
                <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
              </Link>
            </article>

            <article
              id="students"
              data-landing-motion
              className="landing-v5-role-card landing-v5-role-student landing-v5-motion scroll-mt-20"
              style={{ '--landing-motion-delay': '90ms' }}
            >
              <p className="landing-v5-kicker landing-v5-kicker-green">For students</p>
              <h2>Join. Follow. Continue.</h2>
              <ActionGrid items={studentItems} />
              <Link to={studentHref} className="landing-v5-btn landing-v5-btn-green focus-ring">
                {signedIn && session?.role === 'student' ? 'Open your classes' : 'Join your class'}
                <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
              </Link>
            </article>
          </div>
        </section>

        <section className="landing-v5-commitment">
          <div data-landing-motion className="landing-v5-shell landing-v5-motion">
            <p className="landing-v5-kicker">Built with care</p>
            <div className="landing-v5-commitment-row">
              <div>
                <span className="landing-v5-commitment-icon landing-v5-tone-green"><Accessibility size={19} /></span>
                Accessible
              </div>
              <div>
                <span className="landing-v5-commitment-icon landing-v5-tone-blue"><UsersRound size={19} /></span>
                Student-friendly
              </div>
              <div>
                <span className="landing-v5-commitment-icon landing-v5-tone-violet"><Sparkles size={19} /></span>
                Simple by design
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="landing-v5-footer">
        <div className="landing-v5-shell landing-v5-footer-inner">
          <div>
            <BrandMark />
            <p>A calmer way to teach.</p>
          </div>

          <nav aria-label="Footer navigation">
            <a href="#how-it-works">How it works</a>
            <a href="#teachers">Teachers</a>
            <a href="#students">Students</a>
          </nav>

          <span>© 2026 Kakshya</span>
        </div>
      </footer>
    </div>
  )
}

export default PublicLandingPage
