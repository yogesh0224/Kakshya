import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Menu, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import BrandMark from '../components/BrandMark'
import { getAuthSession } from '../lib/localAuth'
import { getLearningClassIds } from '../lib/localMemberships'
import { canCreateClass } from '../lib/localTeachingAccess'
import '../styles/PublicLandingPage.css'

// A calm, benefit-led welcome. Specific teaching mechanics belong in the
// product, not in an oversized marketing feature inventory.
const benefits = [
  {
    number: '01',
    title: 'Stay in your flow.',
    description: 'Spend more time on the class in front of you, not on switching screens.',
  },
  {
    number: '02',
    title: 'Keep everyone in step.',
    description: 'A simpler space for teachers and students to find their way.',
  },
  {
    number: '03',
    title: 'Pick up with ease.',
    description: 'Make it easier to return to learning whenever you are ready.',
  },
]

function PublicLandingPage() {
  const [menuOpen, setMenuOpen] = useState(false)
  const pageRef = useRef(null)

  // Progressive enhancement. The page is readable even without an observer
  // or JavaScript, and reduced-motion visitors never receive reveal effects.
  useEffect(() => {
    const root = pageRef.current
    if (!root || !('IntersectionObserver' in window)
      || window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return undefined
    const elements = root.querySelectorAll('[data-reveal]')
    if (!elements.length) return undefined
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        entry.target.classList.add('is-visible')
        observer.unobserve(entry.target)
      }
    }, { threshold: 0.1, rootMargin: '0px 0px -6% 0px' })
    root.classList.add('is-motion-ready')
    elements.forEach((element) => observer.observe(element))
    return () => {
      observer.disconnect()
      root.classList.remove('is-motion-ready')
    }
  }, [])

  const session = getAuthSession()
  const signedIn = Boolean(session)
  const creationAvailable = canCreateClass(session?.userId)
  const teacherHref = signedIn ? (creationAvailable ? '/classes/new' : '/teach') : '/auth/register'
  const hasLearningClasses = signedIn && getLearningClassIds(session?.userId).length > 0
  const studentHref = hasLearningClasses ? '/classes?view=learning' : '/join'

  function closeMenu() {
    setMenuOpen(false)
  }

  return (
    <div className="landing-v7" ref={pageRef}>
      <header className="landing-v7-header">
        <div className="landing-v7-shell landing-v7-header-inner">
          <Link to="/" className="landing-v7-logo focus-ring" aria-label="Kakshya home" onClick={closeMenu}>
            <BrandMark />
          </Link>

          <nav className="landing-v7-nav" aria-label="Public navigation">
            <a href="#why-kakshya">Why Kakshya</a>
            <a href="#teachers">For teachers</a>
            <a href="#students">For students</a>
          </nav>

          <div className="landing-v7-header-actions">
            {!signedIn ? <Link to="/auth/login" className="landing-v7-sign-in focus-ring">Sign in</Link> : null}
            <Link to={signedIn ? '/app' : '/auth/register'} className="landing-v7-button landing-v7-button-dark focus-ring">
              {signedIn ? 'Open workspace' : 'Get started'}
              <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
            </Link>
          </div>

          <button
            type="button"
            className="landing-v7-mobile-toggle focus-ring"
            onClick={() => setMenuOpen((open) => !open)}
            aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
            aria-expanded={menuOpen}
            aria-controls="landing-mobile-menu"
          >
            {menuOpen ? <X size={21} aria-hidden="true" /> : <Menu size={21} aria-hidden="true" />}
          </button>
        </div>

        <div id="landing-mobile-menu" className={'landing-v7-mobile-menu ' + (menuOpen ? 'is-open' : '')} hidden={!menuOpen}>
          <a href="#why-kakshya" onClick={closeMenu}>Why Kakshya</a>
          <a href="#teachers" onClick={closeMenu}>For teachers</a>
          <a href="#students" onClick={closeMenu}>For students</a>
          {!signedIn ? <Link to="/auth/login" onClick={closeMenu}>Sign in</Link> : null}
          <Link to={signedIn ? '/app' : '/auth/register'} onClick={closeMenu}>
            {signedIn ? 'Open workspace' : 'Get started'} <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </header>

      <main>
        <section className="landing-v7-hero" aria-labelledby="landing-hero-title">
          <div className="landing-v7-hero-atmosphere" aria-hidden="true" />
          <div className="landing-v7-shell landing-v7-hero-inner">
            <p className="landing-v7-eyebrow">A better day in the classroom</p>
            <h1 id="landing-hero-title" className="landing-v7-hero-title">
              <span className="landing-v7-hero-line">Make every class</span>
              <span className="landing-v7-hero-line landing-v7-hero-line-accent">
                <em>count.</em>
              </span>
            </h1>
            <p className="landing-v7-hero-subtitle">
              Less juggling. More teaching, learning, and finding your flow.
            </p>
            <div className="landing-v7-hero-actions">
              <Link to={teacherHref} className="landing-v7-button landing-v7-button-primary landing-v7-button-large focus-ring">
                {signedIn && creationAvailable ? 'Create a class' : signedIn ? 'Request teaching access' : 'Get started'}
                <ArrowRight size={17} strokeWidth={2} aria-hidden="true" />
              </Link>
              <Link to={studentHref} className="landing-v7-button landing-v7-button-secondary landing-v7-button-large focus-ring">
                {hasLearningClasses ? 'Open your classes' : 'Join a class'}
              </Link>
            </div>
            <p className="landing-v7-hero-footnote">Made for teachers. Comfortable for students.</p>
          </div>
        </section>

        <section id="why-kakshya" className="landing-v7-section landing-v7-benefits" aria-labelledby="landing-benefits-title">
          <div className="landing-v7-shell">
            <div className="landing-v7-section-heading" data-reveal>
              <p className="landing-v7-kicker">Why Kakshya</p>
              <h2 id="landing-benefits-title">A little less friction. A lot more focus.</h2>
            </div>
            <div className="landing-v7-benefits-grid">
              {benefits.map((benefit) => (
                <article className="landing-v7-benefit" key={benefit.number} data-reveal>
                  <span className="landing-v7-benefit-number" aria-hidden="true">{benefit.number}</span>
                  <h3>{benefit.title}</h3>
                  <p>{benefit.description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="landing-v7-section landing-v7-audience" aria-label="Explore Kakshya">
          <div className="landing-v7-shell landing-v7-audience-grid">
            <article id="teachers" className="landing-v7-audience-card landing-v7-audience-teacher" data-reveal>
              <p className="landing-v7-kicker">For teachers</p>
              <h2>More room to teach.</h2>
              <p>Stay with your students and the ideas you want to share.</p>
              <Link to={teacherHref} className="landing-v7-text-link focus-ring">
                {signedIn && creationAvailable ? 'Create a class' : signedIn ? 'Request teaching access' : 'Explore teaching'}
                <ArrowRight size={17} aria-hidden="true" />
              </Link>
            </article>

            <article id="students" className="landing-v7-audience-card landing-v7-audience-student" data-reveal>
              <p className="landing-v7-kicker">For students</p>
              <h2>More room to learn.</h2>
              <p>Find your place, stay focused, and return when you need to.</p>
              <Link to={studentHref} className="landing-v7-text-link focus-ring">
                {hasLearningClasses ? 'Open your classes' : 'Join a class'}
                <ArrowRight size={17} aria-hidden="true" />
              </Link>
            </article>
          </div>
        </section>
      </main>

      <footer className="landing-v7-footer">
        <div className="landing-v7-shell landing-v7-footer-inner">
          <div className="landing-v7-footer-brand">
            <BrandMark />
            <span>Made for better days in class.</span>
          </div>
          <nav aria-label="Footer navigation">
            <a href="#why-kakshya">Why Kakshya</a>
            <a href="#teachers">Teachers</a>
            <a href="#students">Students</a>
          </nav>
          <small>© 2026 Kakshya</small>
        </div>
      </footer>
    </div>
  )
}

export default PublicLandingPage
