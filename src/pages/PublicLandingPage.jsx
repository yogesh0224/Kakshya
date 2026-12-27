import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  Accessibility,
  ArrowRight,
  BookOpen,
  ChevronUp,
  FileText,
  Layers3,
  NotebookTabs,
  PenLine,
  Menu,
  Plus,
  Repeat2,
  School,
  Sparkles,
  UsersRound,
  Video,
  X,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import BrandMark from '../components/BrandMark'
import { getAuthSession, getAuthRevision, subscribeToAuthChanges } from '../lib/localAuth'
import { getLearningClassIds } from '../lib/localMemberships'
import { canCreateClass } from '../lib/localTeachingAccess'
import '../styles/PublicLandingPage.css'

const features = [
  { label: 'In-person teaching', icon: School, tone: 'blue' },
  { label: 'Slides, PDFs & boards', icon: FileText, tone: 'green' },
  { label: 'Live annotations', icon: PenLine, tone: 'violet' },
  { label: 'Class Memory', icon: NotebookTabs, tone: 'orange' },
]

const steps = [
  { number: '1', label: 'Prepare materials', icon: Plus, tone: 'blue' },
  { number: '2', label: 'Present & annotate', icon: Video, tone: 'violet' },
  { number: '3', label: 'Revisit lessons by date', icon: BookOpen, tone: 'green' },
]

const teacherItems = [
  { label: 'Create classes', icon: Plus, tone: 'blue' },
  { label: 'Reuse resources', icon: Layers3, tone: 'green' },
  { label: 'Present & annotate', icon: Video, tone: 'violet' },
  { label: 'Save Class Memory', icon: NotebookTabs, tone: 'orange' },
]

const studentItems = [
  { label: 'Join a class', icon: UsersRound, tone: 'blue' },
  { label: 'Open shared materials', icon: BookOpen, tone: 'green' },
  { label: 'Follow shared lessons', icon: Video, tone: 'violet' },
  { label: 'Find notes by date', icon: Repeat2, tone: 'orange' },
]

function toneClass(tone) {
  return `landing-v6-tone-${tone}`
}

// Leave content in its final position. Only the decorative paths need measurement.
function useOrbitMotion(heroRef) {
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const root = document.documentElement
    if (preference.matches || root.dataset.reducedMotion === 'true') return
    const animations = []
    const orbitPaths = heroRef.current.querySelectorAll('[data-orbit-path]')
    orbitPaths.forEach((path, index) => {
      if (!path.animate) return
      let length
      try {
        if (!path.getClientRects().length) return
        length = path.getTotalLength?.() || 900
      } catch {
        return
      }
      animations.push(path.animate([
        { strokeDasharray: String(length), strokeDashoffset: length, opacity: .25 },
        { strokeDasharray: String(length), strokeDashoffset: 0, opacity: 1 },
      ], { duration: 360, delay: index * 35, fill: 'backwards', easing: 'cubic-bezier(.22,.8,.2,1)' }))
    })
    if (!animations.length) return
    function cancel() { animations.forEach(animation => animation.cancel()) }
    const observer = new MutationObserver(() => {
      if (root.dataset.reducedMotion === 'true') cancel()
    })
    observer.observe(root, { attributes: true, attributeFilter: ['data-reduced-motion'] })
    preference.addEventListener('change', cancel)
    return () => {
      preference.removeEventListener('change', cancel)
      observer.disconnect()
      cancel()
    }
  }, [heroRef])
}

function LandingHeader({ signedIn, workspaceHref }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const [activeSection, setActiveSection] = useState('')
  const menuButtonRef = useRef(null)
  const headerRef = useRef(null)

  useEffect(() => {
    if (!menuOpen) return
    const desktop = window.matchMedia('(min-width: 1100px)')
    function close() { setMenuOpen(false) }
    function closeOutside(event) {
      if (!headerRef.current?.contains(event.target)) close()
    }
    function closeWithEscape(event) {
      if (event.key !== 'Escape') return
      close()
      menuButtonRef.current?.focus()
    }
    document.addEventListener('keydown', closeWithEscape)
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('focusin', closeOutside)
    desktop.addEventListener('change', close)
    return () => {
      document.removeEventListener('keydown', closeWithEscape)
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('focusin', closeOutside)
      desktop.removeEventListener('change', close)
    }
  }, [menuOpen])

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 15)

      const sections = ['how-it-works', 'teachers', 'students']
      const scrollPos = window.scrollY + 120
      let current = ''
      for (const id of sections) {
        const el = document.getElementById(id)
        if (el) {
          const rect = el.getBoundingClientRect()
          const top = rect.top + window.scrollY
          const height = rect.height
          if (scrollPos >= top && scrollPos < top + height) {
            if (id === 'students' && current === 'teachers') {
              current = window.location.hash === '#students' ? 'students' : 'teachers'
              continue
            }
            current = id
          }
        }
      }
      setActiveSection(current)
    }

    window.addEventListener('scroll', handleScroll, { passive: true })
    window.addEventListener('hashchange', handleScroll)
    handleScroll()
    return () => {
      window.removeEventListener('scroll', handleScroll)
      window.removeEventListener('hashchange', handleScroll)
    }
  }, [])

  const handleNavClick = (event, targetId) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    setActiveSection(targetId)
    setMenuOpen(false)
  }

  return (
    <header ref={headerRef} className={`landing-v6-header ${scrolled ? 'is-scrolled' : ''}`}>
      <div className="landing-v6-shell landing-v6-header-inner">
        <a href="#top" onClick={() => setMenuOpen(false)} aria-label="Kakshya home" className="focus-ring rounded-xl">
          <BrandMark />
        </a>

        <nav className="landing-v6-nav" aria-label="Public navigation">
          <a
            href="#how-it-works"
            onClick={(e) => handleNavClick(e, 'how-it-works')}
            className={activeSection === 'how-it-works' ? 'is-active' : ''}
          >
            How it works
          </a>
          <a
            href="#teachers"
            onClick={(e) => handleNavClick(e, 'teachers')}
            className={activeSection === 'teachers' ? 'is-active' : ''}
          >
            For teachers
          </a>
          <a
            href="#students"
            onClick={(e) => handleNavClick(e, 'students')}
            className={activeSection === 'students' ? 'is-active' : ''}
          >
            For students
          </a>
          <Link to="/for-institutions">For Institutions</Link>
        </nav>

        <div className="landing-v6-header-actions">
          {!signedIn ? (
            <Link to="/auth/login" className="landing-v6-btn landing-v6-btn-ghost focus-ring">
              Sign in
            </Link>
          ) : null}
          <Link
            to={signedIn ? workspaceHref : '/auth/register'}
            className="landing-v6-btn landing-v6-btn-primary focus-ring"
          >
            {signedIn ? 'Open workspace' : 'Get started'}
            <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
          </Link>
        </div>

        <button
          type="button"
          className="landing-v6-menu-button focus-ring"
          ref={menuButtonRef}
          aria-controls="landing-mobile-navigation"
          aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((value) => !value)}
        >
          {menuOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>

      {menuOpen ? (
        <nav id="landing-mobile-navigation" aria-label="Mobile navigation" className="landing-v6-mobile-menu">
          <a href="#how-it-works" onClick={(e) => handleNavClick(e, 'how-it-works')}>How it works</a>
          <a href="#teachers" onClick={(e) => handleNavClick(e, 'teachers')}>For teachers</a>
          <a href="#students" onClick={(e) => handleNavClick(e, 'students')}>For students</a>
          <Link to="/for-institutions" onClick={() => setMenuOpen(false)}>For Institutions</Link>
          <div className="landing-v6-mobile-actions">
            {!signedIn ? (
              <Link to="/auth/login" onClick={() => setMenuOpen(false)} className="landing-v6-btn landing-v6-btn-ghost focus-ring">Sign in</Link>
            ) : null}
            <Link
              to={signedIn ? workspaceHref : '/auth/register'}
              onClick={() => setMenuOpen(false)}
              className="landing-v6-btn landing-v6-btn-primary focus-ring"
            >
              {signedIn ? 'Workspace' : 'Get started'}
            </Link>
          </div>
        </nav>
      ) : null}
    </header>
  )
}

function OrbitCard({ icon: Icon, label, tone, className }) {
  return (
    <div className={`landing-v6-orbit-card ${toneClass(tone)} ${className}`}>
      <Icon size={30} strokeWidth={1.9} />
      <span>{label}</span>
    </div>
  )
}

function HeroOrbit({ side }) {
  const isLeft = side === 'left'

  return (
    <div className={`landing-v6-orbit landing-v6-orbit-${side}`} aria-hidden="true">
      <svg className="landing-v6-orbit-svg" viewBox="0 0 360 360" fill="none">
        <ellipse
          data-orbit-path
          className="landing-v6-orbit-path"
          cx="180"
          cy="180"
          rx="148"
          ry="108"
          transform={isLeft ? 'rotate(15 180 180)' : 'rotate(-15 180 180)'}
        />
      </svg>

      <span className="landing-v6-orbit-dot landing-v6-dot-a" />
      <span className="landing-v6-orbit-dot landing-v6-dot-b" />

      {isLeft ? (
        <>
          <OrbitCard className="landing-v6-card-a" icon={School} label="Teaching" tone="blue" />
          <OrbitCard className="landing-v6-card-b" icon={FileText} label="Materials" tone="green" />
        </>
      ) : (
        <>
          <OrbitCard className="landing-v6-card-a" icon={UsersRound} label="Students" tone="violet" />
          <OrbitCard className="landing-v6-card-b" icon={NotebookTabs} label="Class Memory" tone="orange" />
        </>
      )}
    </div>
  )
}

function FeatureStrip() {
  return (
    <div className="landing-v6-feature-strip">
      {features.map(({ label, icon: Icon, tone }) => (
        <div
          className="landing-v6-feature"
          key={label}
        >
          <span className={`landing-v6-feature-icon ${toneClass(tone)}`}>
            <Icon size={22} strokeWidth={1.9} aria-hidden="true" />
          </span>
          <span>{label}</span>
          <i className={toneClass(tone)} aria-hidden="true" />
        </div>
      ))}
    </div>
  )
}

function StepCard({ number, label, icon: Icon, tone }) {
  return (
    <article className="landing-v6-step">
      <span className={`landing-v6-step-number ${toneClass(tone)}`}>{number}</span>
      <span className={`landing-v6-step-icon ${toneClass(tone)}`}>
        <Icon size={25} strokeWidth={1.9} aria-hidden="true" />
      </span>
      <div>
        <h3>{label}</h3>
        <div className="landing-v6-step-lines" aria-hidden="true">
          <span />
          <span />
        </div>
      </div>
    </article>
  )
}

function ActionGrid({ items }) {
  return (
    <div className="landing-v6-action-grid">
      {items.map(({ label, icon: Icon, tone }) => (
        <div className="landing-v6-action-item" key={label}>
          <span className={`landing-v6-action-icon ${toneClass(tone)}`}>
            <Icon size={21} strokeWidth={1.9} aria-hidden="true" />
          </span>
          <span>{label}</span>
        </div>
      ))}
    </div>
  )
}


function PublicLandingPage() {
  const heroRef = useRef(null)
  useOrbitMotion(heroRef)
  useSyncExternalStore(subscribeToAuthChanges, getAuthRevision, getAuthRevision)

  const [showScrollTop, setShowScrollTop] = useState(false)

  useEffect(() => {
    const checkScroll = () => {
      setShowScrollTop(window.scrollY > 380)
    }
    window.addEventListener('scroll', checkScroll, { passive: true })
    checkScroll()
    return () => window.removeEventListener('scroll', checkScroll)
  }, [])

  const session = getAuthSession()
  const signedIn = Boolean(session)
  const workspaceHref = '/app'
  const creationAvailable = canCreateClass(session?.userId)
  const teacherHref = signedIn ? (creationAvailable ? '/classes/new' : '/teach') : '/auth/register'
  const hasLearningClasses = signedIn && getLearningClassIds(session?.userId).length > 0
  const studentHref = hasLearningClasses ? '/classes?view=learning' : '/join'

  return (
    <div id="top" className="landing-v6">
      <LandingHeader signedIn={signedIn} workspaceHref={workspaceHref} />
      <div className="landing-v6-header-spacer" aria-hidden="true" />

      <main>
        <section ref={heroRef} className="landing-v6-hero">
          <div className="landing-v6-shell landing-v6-hero-inner">
            <HeroOrbit side="left" />
            <HeroOrbit side="right" />

            <div className="landing-v6-hero-copy">
              <p className="landing-v6-eyebrow">Teach · Connect · Continue</p>

              <h1 aria-label="A calmer way to teach.">
                <span className="landing-v6-title-mask">
                  <span className="landing-v6-title-line">A calmer way</span>
                </span>
                <span className="landing-v6-title-mask">
                  <span className="landing-v6-title-line">
                    to <span className="landing-v6-title-accent">teach.</span>
                  </span>
                </span>
              </h1>

              <span
                className="landing-v6-hero-underline"
                aria-hidden="true"
              />

              <p className="landing-v6-hero-note">
                Teach in person with slides, PDFs and whiteboards. Save teaching materials and annotations so students can revisit lessons by date.
              </p>

              <div className="landing-v6-hero-actions">
                <Link to={teacherHref} className="landing-v6-btn landing-v6-btn-primary landing-v6-btn-large focus-ring">
                  {signedIn && creationAvailable ? 'Create a class' : 'Teach on Kakshya'}
                  <ArrowRight size={17} strokeWidth={2} aria-hidden="true" />
                </Link>

                <Link to={studentHref} className="landing-v6-btn landing-v6-btn-ghost landing-v6-btn-large focus-ring">
                  {hasLearningClasses ? 'Open your classes' : 'Join a class'}
                  <ArrowRight size={17} strokeWidth={2} aria-hidden="true" />
                </Link>
              </div>

              {!signedIn ? (
                <Link to="/board" className="landing-v6-code-link focus-ring">
                  Using a shared screen?
                  <span>Open board</span>
                  <ArrowRight size={14} strokeWidth={2} aria-hidden="true" />
                </Link>
              ) : null}
            </div>
          </div>

          <div className="landing-v6-shell">
            <FeatureStrip />
          </div>
        </section>

        <section
          id="how-it-works" tabIndex={-1}
          className="landing-v6-section landing-v6-how scroll-mt-20"
        >
          <div className="landing-v6-shell">
            <div
              className="landing-v6-section-heading"
            >
              <p className="landing-v6-kicker">How Kakshya works</p>
              <h2>Prepare. Teach. Continue.</h2>
              <p>One simple rhythm for every class.</p>
            </div>

            <div className="landing-v6-steps">
              {steps.map((step) => (
                <StepCard key={step.label} {...step} />
              ))}
            </div>
          </div>
        </section>

        <section
          className="landing-v6-section landing-v6-role-section"
        >
          <div className="landing-v6-shell landing-v6-role-grid">
            <article
              id="teachers" tabIndex={-1}
              className="landing-v6-role-card landing-v6-role-teacher scroll-mt-20"
            >
              <p className="landing-v6-kicker">For teachers</p>
              <h2>Prepare. Teach. Preserve.</h2>
              <ActionGrid items={teacherItems} />
              <Link to={teacherHref} className="landing-v6-btn landing-v6-btn-primary focus-ring">
                {signedIn && creationAvailable ? 'Create a class' : 'Teach on Kakshya'}
                <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
              </Link>
            </article>

            <article
              id="students" tabIndex={-1}
              className="landing-v6-role-card landing-v6-role-student scroll-mt-20"
            >
              <p className="landing-v6-kicker landing-v6-kicker-green">For students</p>
              <h2>Join. Follow. Revisit.</h2>
              <ActionGrid items={studentItems} />
              <Link to={studentHref} className="landing-v6-btn landing-v6-btn-green focus-ring">
                {hasLearningClasses ? 'Open your classes' : 'Join a class'}
                <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
              </Link>
            </article>
          </div>
        </section>

        <section className="landing-v6-commitment">
          <div className="landing-v6-shell">
            <p
              className="landing-v6-kicker"
            >
              Built with care
            </p>

            <div className="landing-v6-commitment-row">
              {[
                { label: 'Accessible', icon: Accessibility, tone: 'green' },
                { label: 'Student-friendly', icon: UsersRound, tone: 'blue' },
                { label: 'Simple by design', icon: Sparkles, tone: 'violet' },
              ].map(({ label, icon: Icon, tone }) => (
                <div
                  key={label}
                >
                  <span className={`landing-v6-commitment-icon ${toneClass(tone)}`}>
                    <Icon size={19} />
                  </span>
                  {label}
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="landing-v6-footer">
        <div className="landing-v6-shell landing-v6-footer-inner">
          <div>
            <BrandMark />
            <p>Teaching and learning, kept connected.</p>
          </div>

          <nav aria-label="Footer navigation">
            <a href="#how-it-works">How it works</a>
            <a href="#teachers">Teachers</a>
            <a href="#students">Students</a>
            <Link to="/for-institutions">For Institutions</Link>
          </nav>

          <span>© 2026 Kakshya</span>
        </div>
      </footer>

      {showScrollTop ? (
        <button
          type="button"
          onClick={() => {
            window.scrollTo({ top: 0 })
            document.querySelector('.landing-v6-header a')?.focus({ preventScroll: true })
          }}
          className="landing-v6-scroll-top focus-ring"
          aria-label="Back to top"
          title="Back to top"
        >
          <ChevronUp size={20} />
        </button>
      ) : null}
    </div>
  )
}

export default PublicLandingPage
