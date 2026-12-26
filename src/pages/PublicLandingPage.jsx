import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ArrowRight, ArrowUp, Menu, Monitor, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import BrandMark from '../components/BrandMark'
import { getAuthSession, getAuthRevision, subscribeToAuthChanges } from '../lib/localAuth'
import { getLearningClassIds } from '../lib/localMemberships'
import { canCreateClass } from '../lib/localTeachingAccess'
import '../styles/PublicLandingPage.css'

function LandingHeader({ signedIn }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const menuButtonRef = useRef(null)
  const headerRef = useRef(null)

  useEffect(() => {
    if (!menuOpen) return
    const desktop = window.matchMedia('(min-width: 1040px)')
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

  const actions = <>
    {!signedIn && <Link to="/auth/login">Sign in</Link>}
    <Link to={signedIn ? '/app' : '/auth/register'} className="public-button">
      {signedIn ? 'Open workspace' : 'Get started'}
    </Link>
  </>

  return (
    <header className="public-header" ref={headerRef}>
      <div className="public-shell public-header-row">
        <a href="#top" aria-label="Kakshya home" onClick={() => setMenuOpen(false)}><BrandMark /></a>
        <nav aria-label="Public navigation">
          <a href="#how-it-works">How it works</a>
          <a href="#teachers">For teachers</a>
          <a href="#students">For students</a>
          <Link to="/for-institutions">For institutions</Link>
        </nav>
        <div className="public-account">{actions}</div>
        <button type="button" className="landing-v6-menu-button" ref={menuButtonRef}
          aria-controls="landing-mobile-navigation" aria-expanded={menuOpen}
          aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
          onClick={() => setMenuOpen(open => !open)}>
          {menuOpen ? <X size={22} /> : <Menu size={22} />}
        </button>
      </div>
      {menuOpen && (
        <nav id="landing-mobile-navigation" aria-label="Mobile navigation"
          onClick={event => { if (event.target.closest('a')) setMenuOpen(false) }}>
          <a href="#how-it-works">How it works</a>
          <a href="#teachers">For teachers</a>
          <a href="#students">For students</a>
          <Link to="/for-institutions">For institutions</Link>
          {actions}
        </nav>
      )}
    </header>
  )
}

// Equal compass radii from the two endpoints locate the perpendicular bisector.
function HeroOrbit({ side }) {
  return <circle data-orbit-path cx={side === 'left' ? 160 : 340} cy="150" r="120"
    fill="none" stroke="#7095de" strokeWidth="2" />
}

function LessonPreview() {
  const [annotated, setAnnotated] = useState(true)
  const diagram = useRef(null)

  useEffect(() => {
    if (!annotated || window.matchMedia('(prefers-reduced-motion: reduce)').matches
      || document.documentElement.dataset.reducedMotion === 'true') return
    const animations = []
    const orbitPaths = diagram.current.querySelectorAll('[data-orbit-path]')
    orbitPaths.forEach((path, index) => {
      if (!path.getClientRects().length) return
      let length
      try {
        length = path.getTotalLength?.() || 900
      } catch {
        return
      }
      const animation = path.animate?.([
        { strokeDasharray: String(length), strokeDashoffset: length },
        { strokeDasharray: String(length), strokeDashoffset: 0 },
      ], { duration: 240, delay: index * 40, fill: 'backwards', easing: 'cubic-bezier(.22,.8,.2,1)' })
      if (animation) animations.push(animation)
    })
    return () => animations.forEach(animation => animation.cancel())
  }, [annotated])

  return (
    <figure className="public-preview">
      <figcaption>Perpendicular bisector</figcaption>
      <svg viewBox="0 0 500 300" ref={diagram} role="img"
        aria-label={annotated ? 'Equal circles centered on A and B intersect on a line through the midpoint M, perpendicular to AB.' : 'Line segment from A to B.'}>
        {annotated && <>
          <HeroOrbit side="left" />
          <HeroOrbit side="right" />
          <path d="M250 21V279 M250 133h17v17" fill="none" stroke="#155eef" strokeWidth="3" />
          <g fill="#155eef">
            <circle cx="250" cy="70.63" r="5" />
            <circle cx="250" cy="229.37" r="5" />
            <text x="263" y="180">M</text>
          </g>
        </>}
        <g fill="#10254a">
          <path d="M160 150H340" stroke="#10254a" strokeWidth="3" />
          <circle cx="160" cy="150" r="5" />
          <circle cx="340" cy="150" r="5" />
          <text x="136" y="157">A</text>
          <text x="351" y="157">B</text>
        </g>
        {annotated && <path d="M205 142v16 M295 142v16" stroke="#155eef" strokeWidth="3" />}
      </svg>
      <div className="public-preview-controls" role="group" aria-label="Lesson preview">
        <button type="button" aria-pressed={!annotated} onClick={() => setAnnotated(false)}>Original</button>
        <button type="button" aria-pressed={annotated} onClick={() => setAnnotated(true)}>Teacher notes</button>
      </div>
    </figure>
  )
}

const steps = [
  ['Prepare materials', 'Add slides or PDFs from your library to a class.'],
  ['In-person teaching', 'Write on a slide or switch to the whiteboard as you explain.'],
  ['Revisit the lesson', 'Students can find the saved pages and teacher notes by date in their Class Notebook.'],
]

export default function PublicLandingPage() {
  useSyncExternalStore(subscribeToAuthChanges, getAuthRevision, getAuthRevision)
  const session = getAuthSession()
  const signedIn = Boolean(session)
  const creationAvailable = canCreateClass(session?.userId)
  const teacherHref = signedIn ? (creationAvailable ? '/classes/new' : '/teach') : '/auth/register'
  const hasLearningClasses = signedIn && getLearningClassIds(session?.userId).length > 0
  const studentHref = hasLearningClasses ? '/classes?view=learning' : '/join'
  const teacherLabel = signedIn && creationAvailable ? 'Create a class' : 'Teach on Kakshya'
  const studentLabel = hasLearningClasses ? 'Open your classes' : 'Join a class'

  return (
    <div id="top" className="landing-v6 public-home">
      <LandingHeader signedIn={signedIn} />
      <main className="public-shell">
        <section className="landing-v6-hero">
          <div>
            <h1>A calmer way to teach.</h1>
            <p>Teach in person with slides, PDFs and whiteboards. Students can revisit your annotations after class.</p>
            <div className="public-actions">
              <Link to={teacherHref} className="public-button">{teacherLabel} <ArrowRight size={18} aria-hidden="true" /></Link>
              <Link to={studentHref} className="public-button public-secondary">{studentLabel}</Link>
            </div>
            {!signedIn && <Link to="/board" className="public-board"><Monitor size={17} aria-hidden="true" /> Open shared board</Link>}
          </div>
          <LessonPreview />
        </section>
        <section id="how-it-works" tabIndex={-1} className="public-process">
          <h2>How it works</h2>
          <ol>
            {steps.map(([title, description]) => (
              <li key={title}><h3>{title}</h3><p>{description}</p></li>
            ))}
          </ol>
        </section>
        <div className="public-roles">
          <section id="teachers" tabIndex={-1}>
            <h2>For teachers</h2>
            <p>Reuse materials across classes and keep each class’s notes separate in Class Memory.</p>
            <Link to={teacherHref}>{teacherLabel} <ArrowRight size={17} aria-hidden="true" /></Link>
          </section>
          <section id="students" tabIndex={-1}>
            <h2>For students</h2>
            <p>Follow the lesson live, open shared resources and pick up where you left off.</p>
            <Link to={studentHref}>{studentLabel} <ArrowRight size={17} aria-hidden="true" /></Link>
          </section>
        </div>
      </main>
      <footer className="public-shell public-footer">
        <span>© 2026 Kakshya <span className="public-signoff">Teach · Connect · Continue</span></span>
        <Link to="/for-institutions">For institutions</Link>
        <a href="#top">Back to top <ArrowUp size={16} aria-hidden="true" /></a>
      </footer>
    </div>
  )
}
