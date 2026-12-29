import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Menu, ArrowRight, X, ChevronDown } from 'lucide-react'
import BrandIcon from '../components/BrandIcon'
import { getAuthSession, getAuthRevision, subscribeToAuthChanges } from '../lib/localAuth'
import { getLearningClassIds, normalizeJoinCode } from '../lib/localMemberships'
import { canCreateClass } from '../lib/localTeachingAccess'
import '../styles/PublicLandingPage.css'
import '../styles/TeachingHero.css'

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

function ClassCode() {
  const navigate = useNavigate()
  const [invalid, setInvalid] = useState(false)
  const [open, setOpen] = useState(false)
  const group = useRef(null)
  const trigger = useRef(null)
  const field = useRef(null)

  useEffect(() => {
    if (!open) return
    field.current?.focus()
    function dismiss(event) {
      if (!group.current?.contains(event.target)) setOpen(false)
    }
    function escape(event) {
      if (event.key !== 'Escape') return
      setOpen(false)
      trigger.current?.focus()
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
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
    setOpen(false)
    navigate('/join/' + code)
  }
  return (
    <div className="join-control" ref={group}>
      <button
        className="join-trigger"
        type="button"
        ref={trigger}
        aria-expanded={open}
        aria-controls="landing-join-panel"
        onClick={() => { setInvalid(false); setOpen((value) => !value) }}
      >
        Join class <ChevronDown size={15} aria-hidden="true" />
      </button>
      {open && (
        <form id="landing-join-panel" className="join-panel" onSubmit={join}>
          <label htmlFor="code">Class code</label>
          <input
            id="code"
            name="code"
            ref={field}
            placeholder="Enter code"
            required
            aria-invalid={invalid}
            onChange={() => setInvalid(false)}
          />
          <button type="submit">Join <ArrowRight aria-hidden="true" /></button>
          {invalid && <span role="alert">Check the class code</span>}
        </form>
      )}
    </div>
  )
}
function SectionLinks({ selectStage }) {
  return (
    <>
      <button onClick={() => selectStage(0)}>For teachers</button>
      <button onClick={() => selectStage(2)}>For students</button>
      <a href="#schools">Institutions</a>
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
        <ClassCode />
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
          <Link to="/board" className="mobile-board-link">Open board</Link>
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
      </div>
      <main id="main">
        <Suspense
          fallback={
            <div className="teaching-hero">
              <div className="hero-content">
                <h1>
                  Teach once, <span>revisit anytime.</span>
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
        <div className="public-landing">
          <section id="schools">
            <div className="bound school">
              <h2>Teaching on a shared screen?</h2>
              <div>
                <p>
                  Use a daily PIN for your own class, or connect the room’s board to your institution’s
                  timetable.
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
        </div>
      </main>
      <div className="public-landing">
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
            <Link to={studentHref}>{studentLabel}</Link>
            <Link to="/classroom">Institution board</Link>
          </nav>
        </footer>
      </div>
    </>
  )
}
