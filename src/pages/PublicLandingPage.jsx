import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Link } from 'react-router-dom'
import { Menu, Monitor, X } from 'lucide-react'
import BrandIcon from '../components/BrandIcon'
import { getAuthSession, getAuthRevision, subscribeToAuthChanges } from '../lib/localAuth'
import { getLearningClassIds } from '../lib/localMemberships'
import { canCreateClass } from '../lib/localTeachingAccess'
import '../styles/PublicLandingPage.css'

// Other routes shouldn't pay for the interactive board or its fonts.
const LessonDemo = lazy(() => import('../components/landing/LessonDemo'))

function Brand() {
  return (
    <a href="#top" aria-label="Kakshya home" className="brand">
      <BrandIcon />
      Kakshya
    </a>
  )
}

function SectionLinks() {
  return (
    <>
      <a href="#lesson">Teaching board</a>
      <a href="#notebook">Class Notebook</a>
      <a href="#schools">Institutions</a>
    </>
  )
}

function LandingHeader({ signedIn }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const menuButtonRef = useRef(null)
  const headerRef = useRef(null)

  useEffect(() => {
    if (!menuOpen) return
    const desktop = window.matchMedia('(min-width: 841px)')
    function close() {
      setMenuOpen(false)
    }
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

  return (
    <header
      id="top"
      ref={headerRef}
      onClick={(event) => {
        if (event.target.closest('a')) setMenuOpen(false)
      }}
    >
      <div className="bound mast">
        <Brand />
        <nav className="desktop-links" aria-label="Public navigation">
          <SectionLinks />
        </nav>
        <div className="actions">
          {signedIn ? <Link to="/app">Workspace</Link> : <Link to="/auth/login">Sign in</Link>}
          <Link to="/board" className="board-link">
            <Monitor size={18} aria-hidden="true" />
            Open board
          </Link>
          <button
            type="button"
            className="landing-v6-menu-button"
            ref={menuButtonRef}
            aria-expanded={menuOpen}
            aria-controls="landing-mobile-navigation"
            aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
            onClick={() => setMenuOpen((value) => !value)}
          >
            {menuOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
        {menuOpen && (
          <nav id="landing-mobile-navigation" aria-label="Mobile navigation">
            <SectionLinks />
            <Link to="/board">Open board</Link>
          </nav>
        )}
      </div>
    </header>
  )
}

export default function PublicLandingPage() {
  const revision = useSyncExternalStore(subscribeToAuthChanges, getAuthRevision, getAuthRevision)
  const session = getAuthSession()
  const signedIn = Boolean(session)
  const creationAvailable = signedIn && canCreateClass(session.userId)
  const teacherHref = signedIn ? (creationAvailable ? '/classes/new' : '/teach') : '/auth/register'
  const hasLearningClasses = signedIn && getLearningClassIds(session.userId).length > 0
  const studentHref = hasLearningClasses ? '/classes?view=learning' : '/join'
  const studentLabel = hasLearningClasses ? 'Open your classes' : 'Join a class'

  useEffect(() => {
    const description = document.querySelector('meta[name="description"]')
    const oldDescription = description?.content
    const oldTitle = document.title
    document.title = 'Kakshya | Teach on a shared board and save class notes'
    if (description)
      description.content =
        'Teach with slides, PDFs and a whiteboard in Kakshya. Students can find the lesson by date and revisit your annotations in Class Notebook.'
    return () => {
      if (description) description.content = oldDescription
      document.title = oldTitle
    }
  }, [])

  const intro = (
    <div className="intro" id="teachers">
      <h1 id="headline">
        Take the{' '}
        <span>
          board
          <svg viewBox="0 0 218 18" aria-hidden="true">
            <path d="M5 14 Q79 -1 211 9 Q213 10 210 12 Q110 5 7 18Z" />
          </svg>
        </span>{' '}
        home.
      </h1>
      <p>Write on slides, PDFs or a whiteboard, and students can revisit every mark in Class Notebook.</p>
      <div className="cta">
        <Link to={teacherHref} className="primary">
          {creationAvailable ? 'Create a class' : 'Start teaching'}
        </Link>
        <Link to={studentHref} className="secondary">
          {studentLabel}
        </Link>
      </div>
    </div>
  )

  return (
    <div className="public-landing">
      <a href="#main" className="skip">
        Skip to lesson
      </a>
      <LandingHeader signedIn={signedIn} />
      <main id="main">
        <Suspense
          fallback={
            <div className="opening">
              {intro}
              <div className="lesson-placeholder" role="status">
                <span className="sr-only">Loading sample lesson</span>
              </div>
            </div>
          }
        >
          <LessonDemo key={revision} studentHref={studentHref} studentLabel={studentLabel}>
            {intro}
          </LessonDemo>
        </Suspense>
        <section id="schools">
          <div className="bound school">
            <h2>Teaching on a shared screen?</h2>
            <div>
              <p>
                Use a daily PIN for your own class, or connect the room’s board to your institution’s timetable.
              </p>
              <div className="cta">
                <Link className="primary" to="/board">
                  Open board
                </Link>
                <Link className="quiet" to="/for-institutions">
                  For institutions
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>
      <footer className="bound">
        <Brand />
        <nav aria-label="Footer">
          {signedIn ? (
            <Link to="/app">Open workspace</Link>
          ) : (
            <>
              <Link to="/auth/login">Sign in</Link>
              <Link to="/auth/register">Create account</Link>
            </>
          )}
          <Link to="/join">Join a class</Link>
          <Link to="/classroom">Institution board</Link>
        </nav>
      </footer>
    </div>
  )
}
