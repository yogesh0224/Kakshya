import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Menu, ArrowRight, X } from 'lucide-react'
import BrandIcon from '../components/BrandIcon'
import { getAuthSession, getAuthRevision, subscribeToAuthChanges } from '../lib/localAuth'
import { getLearningClassIds, normalizeJoinCode } from '../lib/localMemberships'
import { canCreateClass } from '../lib/localTeachingAccess'
import '../styles/PublicLandingPage.css'
import '../styles/TeachingHero.css'

// Other routes shouldn't pay for the interactive board or its fonts.
const LandingFooter = lazy(() => import('../components/landing/LandingFooter'))
const SharedBoardDemo = lazy(() => import('../components/landing/SharedBoardDemo'))
const LessonDemo = lazy(() => import('../components/landing/LessonDemo'))

function Brand() {
  return (
    <a href="#top" aria-label="Kakshya home" className="brand">
      <BrandIcon />
      Kakshya
    </a>
  )
}

function ClassCode({ footer = false }) {
  const navigate = useNavigate()
  const [invalid, setInvalid] = useState(false)
  function join(event) {
    event.preventDefault()
    const input = event.currentTarget.elements.code
    const raw = input.value.trim()
    const code = normalizeJoinCode(raw)
    if (!/^[a-z0-9 -]+$/i.test(raw) || raw.replace(/[ -]/g, '').length > 12 || code.length < 3) {
      setInvalid(true)
      input.focus()
      return
    }
    navigate('/join/' + code)
  }
  if (footer)
    return (
      <form onSubmit={join} noValidate>
        <div className="codebox">
          <input
            name="code"
            aria-label="Class code"
            placeholder="Enter class code"
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck="false"
            aria-invalid={invalid}
            aria-describedby={invalid ? 'footer-code-error' : undefined}
            onChange={() => setInvalid(false)}
          />
          <button>
            Join class <ArrowRight size={18} />
          </button>
        </div>
        {invalid && (
          <p role="alert" id="footer-code-error">
            Use 3–12 letters or numbers.
          </p>
        )}
      </form>
    )
  return (
    <form onSubmit={join}>
      <label htmlFor="code">Have a class code?</label>
      <input
        id="code"
        name="code"
        placeholder="Enter class code"
        required
        aria-invalid={invalid}
        onChange={() => setInvalid(false)}
      />
      <button>
        Join class <ArrowRight />
      </button>
      {invalid && <span role="alert">Use 3–12 letters or numbers.</span>}
    </form>
  )
}
function SectionLinks({ selectStage }) {
  return (
    <>
      <a href="#lesson" onClick={() => selectStage(0)}>
        For teachers
      </a>
      <a href="#notebook" onClick={() => selectStage(2)}>
        For students
      </a>
      <a href="#schools" onClick={() => selectStage(3)}>
        Institutions
      </a>
    </>
  )
}
function LandingHeader({ signedIn, onSelect }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const menuButtonRef = useRef(null)
  function selectStage(index) {
    if (menuOpen) menuButtonRef.current?.focus()
    setMenuOpen(false)
    onSelect({ index })
  }
  const headerRef = useRef(null)

  useEffect(() => {
    if (!menuOpen) return
    const desktop = window.matchMedia('(min-width: 821px)')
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
      <Brand />
      <nav className="desktop-links" aria-label="Public navigation">
        <SectionLinks selectStage={selectStage} />
      </nav>
      <div className="actions">
        {signedIn ? <Link to="/app">Workspace</Link> : <Link to="/auth/login">Sign in</Link>}
        <Link to="/board" className="dark">
          Open board
        </Link>
        <button
          type="button"
          className="menu"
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
        <nav className="shown" id="landing-mobile-navigation" aria-label="Mobile navigation">
          <SectionLinks selectStage={selectStage} />
        </nav>
      )}
    </header>
  )
}

export default function PublicLandingPage() {
  const [selection, onSelect] = useState(null)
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

  return (
    <>
      <div className="teaching-hero">
        <a className="sr-only focus:not-sr-only" href="#main">
          Skip to lesson
        </a>
        <LandingHeader signedIn={signedIn} onSelect={onSelect} />
        <ClassCode />
      </div>
      <main id="main" className="landing-content">
        <Suspense
          fallback={
            <div className="teaching-hero">
              <div className="hero-content">
                <h1>
                  Teach on <span>your own slides.</span>
                </h1>
                <div role="status" className="loading-board">
                  Loading sample lesson
                </div>
              </div>
            </div>
          }
        >
          <LessonDemo
            key={revision}
            selection={selection}
            studentHref={studentHref}
            studentLabel={studentLabel}
          >
            <Link to={teacherHref} className="start">
              {creationAvailable ? 'Create a class' : 'Start teaching'} <ArrowRight />
            </Link>
          </LessonDemo>
        </Suspense>
        <section id="schools">
          <Suspense
            fallback={
              <div className="shared-demo">
                <h2>Teaching on a shared screen?</h2>
                <Link to="/board">Open board</Link>
              </div>
            }
          >
            <SharedBoardDemo selection={selection}>
              <Link to="/board">
                Open board <ArrowRight />
              </Link>
              <Link to="/for-institutions">For institutions</Link>
            </SharedBoardDemo>
          </Suspense>
        </section>
      </main>
      <Suspense
        fallback={
          <footer className="public-landing">
            <Link to={studentHref}>{studentLabel}</Link>
          </footer>
        }
      >
        <LandingFooter signedIn={signedIn} studentHref={studentHref} studentLabel={studentLabel}>
          <ClassCode footer />
        </LandingFooter>
      </Suspense>
    </>
  )
}
