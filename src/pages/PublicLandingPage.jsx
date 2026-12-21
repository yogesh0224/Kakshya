import { useEffect, useRef, useState } from 'react'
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
import { getAuthSession } from '../lib/localAuth'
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
  { label: 'Follow live class', icon: Video, tone: 'violet' },
  { label: 'Find notes by date', icon: Repeat2, tone: 'orange' },
]

const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)'
const EASE_SMOOTH = 'cubic-bezier(0.16, 1, 0.3, 1)'
const MOTION_DURATION_SCALE = 0.35
const MOTION_DELAY_SCALE = 0.15

function toneClass(tone) {
  return `landing-v6-tone-${tone}`
}

function animateElement(element, keyframes, options) {
  if (!element?.animate) return null
  return element.animate(keyframes, {
    fill: 'forwards',
    ...options,
    duration: Math.round((options.duration || 0) * MOTION_DURATION_SCALE),
    delay: Math.round((options.delay || 0) * MOTION_DELAY_SCALE),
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
        let length = 900
        try {
          // Responsive breakpoints hide decorative SVGs. In Chromium,
          // measuring a non-rendered SVG path throws and must not break the page.
          if (!path.getClientRects().length) return
          length = path.getTotalLength?.() || 900
        } catch {
          return
        }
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
  const [scrolled, setScrolled] = useState(false)
  const [activeSection, setActiveSection] = useState('')
  const menuButtonRef = useRef(null)

  useEffect(() => {
    if (!menuOpen) return undefined
    function closeWithEscape(event) {
      if (event.key !== 'Escape') return
      setMenuOpen(false)
      menuButtonRef.current?.focus()
    }
    window.addEventListener('keydown', closeWithEscape)
    return () => window.removeEventListener('keydown', closeWithEscape)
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
            current = id
          }
        }
      }
      setActiveSection(current)
    }

    window.addEventListener('scroll', handleScroll, { passive: true })
    handleScroll()
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  const handleNavClick = (e, targetId) => {
    const el = document.getElementById(targetId)
    if (el) {
      e.preventDefault()
      const offset = 76
      const bodyRect = document.body.getBoundingClientRect().top
      const elementRect = el.getBoundingClientRect().top
      const elementPosition = elementRect - bodyRect
      const offsetPosition = elementPosition - offset

      window.scrollTo({
        top: offsetPosition,
        behavior: 'smooth',
      })
      setActiveSection(targetId)
    }
  }

  return (
    <header className={`landing-v6-header ${scrolled ? 'is-scrolled' : ''}`}>
      <div className="landing-v6-shell landing-v6-header-inner">
        <Link to="/" aria-label="Kakshya home" className="focus-ring rounded-xl">
          <BrandMark />
        </Link>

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
          <a href="#how-it-works" onClick={(e) => { handleNavClick(e, 'how-it-works'); setMenuOpen(false); }}>How it works</a>
          <a href="#teachers" onClick={(e) => { handleNavClick(e, 'teachers'); setMenuOpen(false); }}>For teachers</a>
          <a href="#students" onClick={(e) => { handleNavClick(e, 'students'); setMenuOpen(false); }}>For students</a>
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

function OrbitCard({ icon: Icon, label, tone, side, className, tooltip }) {
  return (
    <div
      data-motion-hidden
      data-orbit-card
      data-side={side}
      className={`landing-v6-orbit-card ${toneClass(tone)} ${className}`}
      aria-label={label}
      tabIndex={0}
    >
      <Icon size={30} strokeWidth={1.9} />
      <span>{label}</span>
      {tooltip ? <span className="landing-v6-orbit-pill">{tooltip}</span> : null}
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
          <OrbitCard side="left" className="landing-v6-card-a" icon={School} label="Teaching" tone="blue" tooltip="In-person stage" />
          <OrbitCard side="left" className="landing-v6-card-b" icon={FileText} label="Materials" tone="green" tooltip="Slides & PDFs" />
        </>
      ) : (
        <>
          <OrbitCard side="right" className="landing-v6-card-a" icon={UsersRound} label="Students" tone="violet" tooltip="Realtime follow" />
          <OrbitCard side="right" className="landing-v6-card-b" icon={NotebookTabs} label="Class Memory" tone="orange" tooltip="Revisit by date" />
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


function PublicLandingPage() {
  const heroRef = useRef(null)
  usePremiumLandingMotion(heroRef)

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
    <div className="landing-v6">
      <LandingHeader signedIn={signedIn} workspaceHref={workspaceHref} />
      <div className="landing-v6-header-spacer" aria-hidden="true" />

      <main>
        <section ref={heroRef} className="landing-v6-hero">
          <div className="landing-v6-shell landing-v6-hero-inner">
            <HeroOrbit side="left" />
            <HeroOrbit side="right" />

            <div className="landing-v6-hero-copy">
              <p data-motion-hidden data-hero-eyebrow className="landing-v6-eyebrow">Teach · Connect · Continue</p>

              <h1 aria-label="A calmer way to teach.">
                <span className="landing-v6-title-mask">
                  <span data-motion-hidden data-hero-line className="landing-v6-title-line">A calmer way</span>
                </span>
                <span className="landing-v6-title-mask">
                  <span data-motion-hidden data-hero-line className="landing-v6-title-line">
                    to <span className="landing-v6-title-accent">teach.</span>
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
                Teach in person with slides, PDFs and whiteboards. Save teaching materials and annotations so students can revisit lessons by date.
              </p>

              <div data-motion-hidden data-hero-actions className="landing-v6-hero-actions">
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
                <Link data-motion-hidden data-hero-code to="/board" className="landing-v6-code-link focus-ring">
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
              <h2>Prepare. Teach. Continue.</h2>
              <p>One simple rhythm for every class.</p>
            </div>

            <div className="landing-v6-steps">
              {steps.map((step, index) => (
                <StepCard key={step.label} {...step} index={index} />
              ))}
            </div>
          </div>
        </section>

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
              <h2>Prepare. Teach. Preserve.</h2>
              <ActionGrid items={teacherItems} />
              <Link to={teacherHref} className="landing-v6-btn landing-v6-btn-primary focus-ring">
                {signedIn && creationAvailable ? 'Create a class' : 'Teach on Kakshya'}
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
              <h2>Join. Follow. Revisit.</h2>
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
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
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
