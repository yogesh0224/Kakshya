import {
  lazy,
  Suspense,
  useLayoutEffect,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Building2, ChevronDown, UserRound, Menu, ArrowRight, X } from 'lucide-react'
import { select } from 'd3-selection'
import 'd3-transition'
import { easeCubicOut } from 'd3-ease'
import { useReducedMotion } from '../components/landing/lessonMotion'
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
    <form onSubmit={join} noValidate>
      <label htmlFor="code">Class code</label>
      <input
        id="code"
        name="code"
        placeholder="Enter your code"
        autoCapitalize="characters"
        autoComplete="off"
        spellCheck="false"
        aria-describedby={invalid ? 'header-code-error' : undefined}
        required
        aria-invalid={invalid}
        onChange={() => setInvalid(false)}
      />
      <button>
        Join class <ArrowRight />
      </button>
      {invalid && (
        <span role="alert" id="header-code-error">
          Use 3–12 letters or numbers.
        </span>
      )}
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
  const [panel, setPanel] = useState('')
  const panelRef = useRef(null),
    menuButtonRef = useRef(null)
  const reduced = useReducedMotion()
  function toggle(e, key) {
    menuButtonRef.current = e.currentTarget
    setPanel(panel === key ? '' : key)
  }
  useLayoutEffect(() => {
    if (!panel) return
    const box = panelRef.current
    if (!box) return
    if (panel === 'code') box?.querySelector('input')?.focus({ preventScroll: true })
    const group = select(box)
    if (!reduced)
      group
        .style('opacity', 0)
        .style('transform', 'translateY(-6px)')
        .transition()
        .duration(190)
        .ease(easeCubicOut)
        .style('opacity', 1)
        .style('transform', 'translateY(0px)')
    function out(e) {
      if (!box.contains(e.target) && !menuButtonRef.current?.contains(e.target)) setPanel('')
    }
    function esc(event) {
      if (event.key !== 'Escape') return
      setPanel('')
      menuButtonRef.current?.focus()
    }
    function resize() {
      setPanel('')
    }
    const media = matchMedia('(max-width:559px)')
    media.addEventListener('change', resize)
    document.addEventListener('keydown', esc)
    document.addEventListener('pointerdown', out)
    document.addEventListener('focusin', out)
    return () => {
      group.interrupt().style('opacity', null).style('transform', null)
      media.removeEventListener('change', resize)
      document.removeEventListener('keydown', esc)
      document.removeEventListener('pointerdown', out)
      document.removeEventListener('focusin', out)
    }
  }, [panel, reduced])
  function selectStage(index) {
    setPanel('')
    onSelect({ index })
  }
  const login = (
    <Link to={signedIn ? '/app' : '/auth/login'}>{signedIn ? 'Workspace' : 'Sign in'}</Link>
  )
  const boards = (
    <>
      <Link to="/board">
        <UserRound />
        Personal board
      </Link>
      <Link to="/classroom">
        <Building2 />
        Institution board
      </Link>
    </>
  )

  return (
    <header
      id="top"
      className="mast"
      onClick={(e) => {
        if (e.target.closest('a')) setPanel('')
      }}
    >
      <div className="lineup">
        <Brand />
        <nav className="audiences" aria-label="Public navigation">
          <SectionLinks selectStage={selectStage} />
        </nav>
        <div className="slot join">
          <button onClick={(e) => toggle(e, 'code')} aria-expanded={panel === 'code'} aria-controls="landing-join-panel">
            Join class
          </button>
          {panel === 'code' && (
            <div ref={panelRef} className="popover" id="landing-join-panel">
              <ClassCode />
            </div>
          )}
        </div>
        <div className="account wide">{login}</div>
        <div className="slot wide">
          <button
            className="launch"
            onClick={(e) => toggle(e, 'board')}
            aria-expanded={panel === 'board'}
          >
            Open board <ChevronDown />
          </button>
          {panel === 'board' && (
            <nav ref={panelRef} className="popover right" aria-label="Open board">
              {boards}
            </nav>
          )}
        </div>
        <button
          aria-controls="landing-mobile-navigation"
          className="compact"
          aria-label={panel === 'menu' ? 'Close navigation' : 'Open navigation'}
          aria-expanded={panel === 'menu'}
          onClick={(e) => toggle(e, 'menu')}
        >
          {panel === 'menu' ? <X /> : <Menu />}
        </button>
        {panel === 'menu' && (
          <nav
            ref={panelRef}
            className="popover compact"
            id="landing-mobile-navigation"
            aria-label="Mobile navigation"
          >
            {login}
            <hr />
            {boards}
          </nav>
        )}
      </div>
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
      <main id="main" className="landing-content">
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
