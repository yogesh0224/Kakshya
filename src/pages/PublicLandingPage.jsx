import { useEffect, useRef, useState } from 'react'
import {
  Accessibility,
  ArrowRight,
  BookOpen,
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
  X,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import BrandMark from '../components/BrandMark'
import { getAuthSession } from '../lib/localAuth'
import { getLearningClassIds } from '../lib/localMemberships'
import { canCreateClass } from '../lib/localTeachingAccess'
import '../styles/PublicLandingPage.css'

const features = [
  { label: 'In-person teaching', icon: School, tone: 'blue' },
  { label: 'Slides, PDFs & boards', icon: FileText, tone: 'green' },
  { label: 'Saved Class Memory', icon: NotebookTabs, tone: 'violet' },
  { label: 'Reusable lessons', icon: Repeat2, tone: 'orange' },
]

const steps = [
  { number: '1', label: 'Prepare your materials', icon: FileText, tone: 'blue' },
  { number: '2', label: 'Teach and write', icon: PenLine, tone: 'violet' },
  { number: '3', label: 'Keep Class Memory', icon: NotebookTabs, tone: 'green' },
  { number: '4', label: 'Revisit or teach again', icon: Repeat2, tone: 'orange' },
]

const teacherItems = [
  { label: 'Bring your materials', icon: FileText, tone: 'blue' },
  { label: 'Present and annotate', icon: PenLine, tone: 'violet' },
  { label: 'Keep lesson history', icon: NotebookTabs, tone: 'green' },
  { label: 'Reuse for the next class', icon: Repeat2, tone: 'orange' },
]

const studentItems = [
  { label: 'Join your class', icon: UsersRound, tone: 'blue' },
  { label: 'Open shared materials', icon: BookOpen, tone: 'green' },
  { label: 'Follow teaching moments', icon: NotebookTabs, tone: 'violet' },
  { label: 'Continue where you left off', icon: Repeat2, tone: 'orange' },
]

const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)'
const EASE_SMOOTH = 'cubic-bezier(0.16, 1, 0.3, 1)'

function toneClass(tone) {
  return `landing-v6-tone-${tone}`
}

function animateElement(element, keyframes, options) {
  if (!element?.animate) return null
  return element.animate(keyframes, {
    fill: 'forwards',
    ...options,
  })
}

function usePremiumLandingMotion(heroRef) {
  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

    if (reduced) {
      document.querySelectorAll('[data-motion-hidden]').forEach((node) => {
        node.style.opacity = '1'
        node.style.transform = 'none'
        node.style.clipPath = 'none'
        node.style.filter = 'none'
      })
      document.querySelectorAll('[data-orbit-path]').forEach((path) => {
        path.style.strokeDashoffset = '0'
      })
      return undefined
    }

    const hero = heroRef.current
    if (hero) {
      const eyebrow = hero.querySelector('[data-hero-eyebrow]')
      const titleLines = Array.from(hero.querySelectorAll('[data-hero-line]'))
      const underline = hero.querySelector('[data-hero-underline]')
      const actions = hero.querySelector('[data-hero-actions]')
      const note = hero.querySelector('[data-hero-note]')
      const code = hero.querySelector('[data-hero-code]')
      const orbitPaths = Array.from(hero.querySelectorAll('[data-orbit-path]'))
      const orbitCards = Array.from(hero.querySelectorAll('[data-orbit-card]'))
      const orbitDots = Array.from(hero.querySelectorAll('[data-orbit-dot]'))

      animateElement(
        eyebrow,
        [
          { opacity: 0, transform: 'translateY(10px)', filter: 'blur(6px)', letterSpacing: '.34em' },
          { opacity: 1, transform: 'translateY(0)', filter: 'blur(0)', letterSpacing: '.28em' },
        ],
        { duration: 520, delay: 80, easing: EASE_OUT },
      )

      titleLines.forEach((line, index) => {
        animateElement(
          line,
          [
            { opacity: 0, transform: 'translateY(105%)', filter: 'blur(8px)' },
            { opacity: 1, transform: 'translateY(0)', filter: 'blur(0)' },
          ],
          { duration: 760, delay: 150 + index * 105, easing: EASE_OUT },
        )
      })

      animateElement(
        underline,
        [
          { transform: 'scaleX(0)', opacity: .25 },
          { transform: 'scaleX(1)', opacity: 1 },
        ],
        { duration: 640, delay: 650, easing: EASE_OUT },
      )

      animateElement(
        note,
        [
          { opacity: 0, transform: 'translateY(10px)' },
          { opacity: 1, transform: 'translateY(0)' },
        ],
        { duration: 500, delay: 390, easing: EASE_OUT },
      )

      animateElement(
        actions,
        [
          { opacity: 0, transform: 'translateY(18px) scale(.985)' },
          { opacity: 1, transform: 'translateY(0) scale(1)' },
        ],
        { duration: 560, delay: 440, easing: EASE_OUT },
      )

      animateElement(
        code,
        [
          { opacity: 0, transform: 'translateY(10px)' },
          { opacity: 1, transform: 'translateY(0)' },
        ],
        { duration: 460, delay: 540, easing: EASE_OUT },
      )

      orbitPaths.forEach((path, index) => {
        const length = path.getTotalLength?.() || 900
        path.style.strokeDasharray = String(length)
        path.style.strokeDashoffset = String(length)
        animateElement(
          path,
          [
            { strokeDashoffset: length, opacity: .15 },
            { strokeDashoffset: 0, opacity: 1 },
          ],
          { duration: 1100, delay: 220 + index * 80, easing: EASE_SMOOTH },
        )
      })

      orbitCards.forEach((card, index) => {
        const side = card.dataset.side === 'left' ? -1 : 1
        animateElement(
          card,
          [
            {
              opacity: 0,
              transform: `translate3d(${side * 18}px, 12px, 0) scale(.94) rotate(${side * -1.4}deg)`,
              filter: 'blur(4px)',
            },
            {
              opacity: 1,
              transform: 'translate3d(0,0,0) scale(1) rotate(0deg)',
              filter: 'blur(0)',
            },
          ],
          { duration: 720, delay: 360 + index * 95, easing: EASE_OUT },
        )
      })

      orbitDots.forEach((dot, index) => {
        animateElement(
          dot,
          [
            { opacity: 0, transform: 'scale(.2)' },
            { opacity: 1, transform: 'scale(1)' },
          ],
          { duration: 420, delay: 740 + index * 70, easing: EASE_OUT },
        )
      })
    }

    const sections = Array.from(document.querySelectorAll('[data-motion-section]'))
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return

          const section = entry.target
          section.classList.add('is-motion-visible')
          const items = Array.from(section.querySelectorAll('[data-motion-item]'))

          items.forEach((item, index) => {
            const kind = item.dataset.motionKind || 'rise'
            let frames

            if (kind === 'heading') {
              frames = [
                { opacity: 0, transform: 'translateY(18px)', clipPath: 'inset(0 0 20% 0)', filter: 'blur(3px)' },
                { opacity: 1, transform: 'translateY(0)', clipPath: 'inset(0 0 0 0)', filter: 'blur(0)' },
              ]
            } else if (kind === 'left') {
              frames = [
                { opacity: 0, transform: 'translateX(-18px) scale(.995)', filter: 'blur(2px)' },
                { opacity: 1, transform: 'translateX(0) scale(1)', filter: 'blur(0)' },
              ]
            } else if (kind === 'right') {
              frames = [
                { opacity: 0, transform: 'translateX(18px) scale(.995)', filter: 'blur(2px)' },
                { opacity: 1, transform: 'translateX(0) scale(1)', filter: 'blur(0)' },
              ]
            } else if (kind === 'scale') {
              frames = [
                { opacity: 0, transform: 'translateY(9px) scale(.97)' },
                { opacity: 1, transform: 'translateY(0) scale(1)' },
              ]
            } else {
              frames = [
                { opacity: 0, transform: 'translateY(16px)' },
                { opacity: 1, transform: 'translateY(0)' },
              ]
            }

            animateElement(item, frames, {
              duration: kind === 'heading' ? 760 : 620,
              delay: Number(item.dataset.motionDelay || index * 80),
              easing: EASE_OUT,
            })
          })

          observer.unobserve(section)
        })
      },
      { threshold: .18, rootMargin: '0px 0px -8% 0px' },
    )

    sections.forEach((section) => observer.observe(section))

    const pointerTarget = heroRef.current
    let frame = null

    const updateParallax = (event) => {
      if (!pointerTarget) return
      if (frame) cancelAnimationFrame(frame)

      frame = requestAnimationFrame(() => {
        const rect = pointerTarget.getBoundingClientRect()
        const x = (event.clientX - rect.left) / rect.width - .5
        const y = (event.clientY - rect.top) / rect.height - .5
        pointerTarget.style.setProperty('--hero-x', `${(x * 6).toFixed(2)}px`)
        pointerTarget.style.setProperty('--hero-y', `${(y * 4).toFixed(2)}px`)
      })
    }

    const resetParallax = () => {
      if (!pointerTarget) return
      pointerTarget.style.setProperty('--hero-x', '0px')
      pointerTarget.style.setProperty('--hero-y', '0px')
    }

    pointerTarget?.addEventListener('pointermove', updateParallax)
    pointerTarget?.addEventListener('pointerleave', resetParallax)

    return () => {
      observer.disconnect()
      if (frame) cancelAnimationFrame(frame)
      pointerTarget?.removeEventListener('pointermove', updateParallax)
      pointerTarget?.removeEventListener('pointerleave', resetParallax)
    }
  }, [heroRef])
}

function LandingHeader({ signedIn, workspaceHref }) {
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <header className="landing-v6-header">
      <div className="landing-v6-shell landing-v6-header-inner">
        <Link to="/" aria-label="Kakshya home" className="focus-ring rounded-xl">
          <BrandMark />
        </Link>

        <nav className="landing-v6-nav" aria-label="Public navigation">
          <a href="#how-it-works">How it works</a>
          <a href="#class-memory">Class Memory</a>
          <a href="#teachers">For teachers</a>
          <a href="#students">For students</a>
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
          aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((value) => !value)}
        >
          {menuOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>

      {menuOpen ? (
        <div className="landing-v6-mobile-menu">
          <a href="#how-it-works" onClick={() => setMenuOpen(false)}>How it works</a>
          <a href="#class-memory" onClick={() => setMenuOpen(false)}>Class Memory</a>
          <a href="#teachers" onClick={() => setMenuOpen(false)}>For teachers</a>
          <a href="#students" onClick={() => setMenuOpen(false)}>For students</a>
          <div className="landing-v6-mobile-actions">
            {!signedIn ? (
              <Link to="/auth/login" className="landing-v6-btn landing-v6-btn-ghost focus-ring">Sign in</Link>
            ) : null}
            <Link
              to={signedIn ? workspaceHref : '/auth/register'}
              className="landing-v6-btn landing-v6-btn-primary focus-ring"
            >
              {signedIn ? 'Workspace' : 'Get started'}
            </Link>
          </div>
        </div>
      ) : null}
    </header>
  )
}

function OrbitCard({ icon: Icon, label, tone, side, className }) {
  return (
    <div
      data-motion-hidden
      data-orbit-card
      data-side={side}
      className={`landing-v6-orbit-card ${toneClass(tone)} ${className}`}
      aria-hidden="true"
    >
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

      <span data-motion-hidden data-orbit-dot className="landing-v6-orbit-dot landing-v6-dot-a" />
      <span data-motion-hidden data-orbit-dot className="landing-v6-orbit-dot landing-v6-dot-b" />

      {isLeft ? (
        <>
          <OrbitCard side="left" className="landing-v6-card-a" icon={School} label="In class" tone="blue" />
          <OrbitCard side="left" className="landing-v6-card-b" icon={FileText} label="Slides & PDFs" tone="green" />
        </>
      ) : (
        <>
          <OrbitCard side="right" className="landing-v6-card-a" icon={PenLine} label="Handwriting" tone="violet" />
          <OrbitCard side="right" className="landing-v6-card-b" icon={NotebookTabs} label="Class Memory" tone="orange" />
        </>
      )}
    </div>
  )
}

function FeatureStrip() {
  return (
    <div className="landing-v6-feature-strip" data-motion-section>
      {features.map(({ label, icon: Icon, tone }, index) => (
        <div
          data-motion-hidden
          data-motion-item
          data-motion-kind="scale"
          data-motion-delay={index * 85}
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

function StepCard({ number, label, icon: Icon, tone, index }) {
  return (
    <article
      data-motion-hidden
      data-motion-item
      data-motion-kind="rise"
      data-motion-delay={index * 110}
      className="landing-v6-step"
    >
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


function LessonMemoryStory() {
  return (
    <section
      id="class-memory"
      data-motion-section
      className="landing-v6-story scroll-mt-20"
      aria-labelledby="landing-memory-title"
    >
      <div className="landing-v6-shell landing-v6-story-inner">
        <div className="landing-v6-story-intro" data-motion-hidden data-motion-item data-motion-kind="heading">
          <p className="landing-v6-kicker">Why Class Memory matters</p>
          <h2 id="landing-memory-title">Keep what happened in the room.</h2>
          <p>
            Sharing a file is useful. Remembering the explanations, writing and
            whiteboard moments around that file is what makes the next study
            session easier.
          </p>
        </div>

        <div className="landing-v6-story-comparison">
          <div className="landing-v6-story-board" data-motion-hidden data-motion-item data-motion-kind="left">
            <div className="landing-v6-story-board-heading">
              <span className="landing-v6-story-board-dot" aria-hidden="true" />
              <span>During class</span>
              <span className="landing-v6-story-board-type">Teaching canvas</span>
            </div>
            <div className="landing-v6-story-board-body" aria-label="Illustration of a teacher explaining a concept on the board">
              <p>Explain the idea.</p>
              <strong>Draw the connection.</strong>
              <svg viewBox="0 0 300 84" fill="none" aria-hidden="true" focusable="false">
                <path d="M12 58C62 20 84 79 128 42S207 12 285 38" stroke="#9AD8FF" strokeWidth="6" strokeLinecap="round" />
                <path d="M258 19L285 38L255 53" stroke="#9AD8FF" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span>Write directly as you teach.</span>
            </div>
          </div>

          <div className="landing-v6-story-memory" data-motion-hidden data-motion-item data-motion-kind="right">
            <div className="landing-v6-story-memory-heading">
              <NotebookTabs size={20} strokeWidth={1.8} aria-hidden="true" />
              <div>
                <p>After class</p>
                <h3>Class Memory</h3>
              </div>
            </div>
            <ol className="landing-v6-story-timeline">
              <li><span className="landing-v6-story-number">01</span><div><strong>Slide and explanation</strong><p>The material with teacher writing</p></div></li>
              <li><span className="landing-v6-story-number">02</span><div><strong>Whiteboard moment</strong><p>What was worked through in class</p></div></li>
              <li><span className="landing-v6-story-number">03</span><div><strong>Next part of the lesson</strong><p>Saved in the order it was taught</p></div></li>
            </ol>
            <p className="landing-v6-story-memory-footer">
              <Repeat2 size={16} strokeWidth={2} aria-hidden="true" />
              Revisit as a student. Reuse materials as a teacher.
            </p>
          </div>
        </div>
        <p className="landing-v6-story-caption">Illustrative workflow · Class Memory preserves teaching moments, not automatic notes or grades.</p>
      </div>
    </section>
  )
}

function PublicLandingPage() {
  const heroRef = useRef(null)
  usePremiumLandingMotion(heroRef)

  const session = getAuthSession()
  const signedIn = Boolean(session)
  const workspaceHref = '/app'
  const creationAvailable = canCreateClass(session?.userId)
  const teacherHref = signedIn ? (creationAvailable ? '/classes/new' : '/teach') : '/auth/register'
  const hasLearningClasses = signedIn && getLearningClassIds(session?.userId).length > 0
  const studentHref = hasLearningClasses ? '/classes?view=learning' : '/join'

  return (
    <div className="landing-v6">
      <LandingHeader signedIn={signedIn} workspaceHref={workspaceHref} />

      <main>
        <section ref={heroRef} className="landing-v6-hero">
          <div className="landing-v6-shell landing-v6-hero-inner">
            <HeroOrbit side="left" />
            <HeroOrbit side="right" />

            <div className="landing-v6-hero-copy">
              <p data-motion-hidden data-hero-eyebrow className="landing-v6-eyebrow">Made for in-person teaching</p>

              <h1 aria-label="Teach in class. Keep the lesson.">
                <span className="landing-v6-title-mask">
                  <span data-motion-hidden data-hero-line className="landing-v6-title-line">Teach in class.</span>
                </span>
                <span className="landing-v6-title-mask">
                  <span data-motion-hidden data-hero-line className="landing-v6-title-line">
                    Keep the <span className="landing-v6-title-accent">lesson.</span>
                  </span>
                </span>
              </h1>

              <span
                data-motion-hidden
                data-hero-underline
                className="landing-v6-hero-underline"
                aria-hidden="true"
              />

              <p data-motion-hidden data-hero-note className="landing-v6-hero-note">
                Present slides, PDFs and whiteboards, then write as you explain.
                Kakshya preserves the teaching sequence so students can revisit it
                and teachers can reuse materials next time.
              </p>

              <div data-motion-hidden data-hero-actions className="landing-v6-hero-actions">
                <Link to={teacherHref} className="landing-v6-btn landing-v6-btn-primary landing-v6-btn-large focus-ring">
                  {signedIn && creationAvailable ? 'Create a class' : signedIn ? 'Request teaching access' : 'Explore teaching'}
                  <ArrowRight size={17} strokeWidth={2} aria-hidden="true" />
                </Link>

                <Link to={studentHref} className="landing-v6-btn landing-v6-btn-ghost landing-v6-btn-large focus-ring">
                  {hasLearningClasses ? 'Open your classes' : 'Join a class'}
                  <ArrowRight size={17} strokeWidth={2} aria-hidden="true" />
                </Link>
              </div>

              {!signedIn ? (
                <Link data-motion-hidden data-hero-code to="/join" className="landing-v6-code-link focus-ring">
                  Have a class code?
                  <span>Join here</span>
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
          id="how-it-works"
          data-motion-section
          className="landing-v6-section landing-v6-how scroll-mt-20"
        >
          <div className="landing-v6-shell">
            <div
              data-motion-hidden
              data-motion-item
              data-motion-kind="heading"
              className="landing-v6-section-heading"
            >
              <p className="landing-v6-kicker">How Kakshya works</p>
              <h2>A lesson doesn't end when class does.</h2>
              <p>From today's explanation to tomorrow's revision, everything stays connected.</p>
            </div>

            <div className="landing-v6-steps">
              {steps.map((step, index) => (
                <StepCard key={step.label} {...step} index={index} />
              ))}
            </div>
          </div>
        </section>

        <LessonMemoryStory />

        <section
          data-motion-section
          className="landing-v6-section landing-v6-role-section"
        >
          <div className="landing-v6-shell landing-v6-role-grid">
            <article
              id="teachers"
              data-motion-hidden
              data-motion-item
              data-motion-kind="left"
              className="landing-v6-role-card landing-v6-role-teacher scroll-mt-20"
            >
              <p className="landing-v6-kicker">For teachers</p>
              <h2>Teach naturally. Reuse easily.</h2>
              <p className="landing-v6-role-description">
                Present and write in the room. Come back to what you taught and prepare the next class with materials you already have.
              </p>
              <ActionGrid items={teacherItems} />
              <Link to={teacherHref} className="landing-v6-btn landing-v6-btn-primary focus-ring">
                {signedIn && creationAvailable ? 'Create a class' : signedIn ? 'Request teaching access' : 'Explore teaching'}
                <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
              </Link>
            </article>

            <article
              id="students"
              data-motion-hidden
              data-motion-item
              data-motion-kind="right"
              data-motion-delay="100"
              className="landing-v6-role-card landing-v6-role-student scroll-mt-20"
            >
              <p className="landing-v6-kicker landing-v6-kicker-green">For students</p>
              <h2>Review the lesson, not just the file.</h2>
              <p className="landing-v6-role-description">
                Revisit the order of slides, whiteboard work and teacher writing, then pick up where you stopped.
              </p>
              <ActionGrid items={studentItems} />
              <Link to={studentHref} className="landing-v6-btn landing-v6-btn-green focus-ring">
                {hasLearningClasses ? 'Open your classes' : 'Join a class'}
                <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
              </Link>
            </article>
          </div>
        </section>

        <section data-motion-section className="landing-v6-commitment">
          <div className="landing-v6-shell">
            <p
              data-motion-hidden
              data-motion-item
              data-motion-kind="heading"
              className="landing-v6-kicker"
            >
              Built with care
            </p>

            <div className="landing-v6-commitment-row">
              {[
                { label: 'Accessible', icon: Accessibility, tone: 'green' },
                { label: 'Student-friendly', icon: UsersRound, tone: 'blue' },
                { label: 'Simple by design', icon: Sparkles, tone: 'violet' },
              ].map(({ label, icon: Icon, tone }, index) => (
                <div
                  key={label}
                  data-motion-hidden
                  data-motion-item
                  data-motion-kind="scale"
                  data-motion-delay={120 + index * 85}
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
            <p>A teaching workspace that remembers every class.</p>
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
