import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Compass,
  FileText,
  Hand,
  Highlighter,
  Layers,
  Menu,
  MousePointer2,
  Pencil,
  Presentation,
  ShieldCheck,
  Sparkles,
  Users,
  Wifi,
  X,
  Zap,
} from 'lucide-react'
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
    badge: 'Zero disruption',
    tags: ['Unified slide stage', 'Instant handwriting', 'No screen switching'],
  },
  {
    number: '02',
    title: 'Keep everyone in step.',
    description: 'A simpler space for teachers and students to find their way.',
    badge: 'Synchronized live',
    tags: ['Live synchronized stage', 'Real-time questions', 'Inclusive reading view'],
  },
  {
    number: '03',
    title: 'Pick up with ease.',
    description: 'Make it easier to return to learning whenever you are ready.',
    badge: 'Permanent archive',
    tags: ['Organized by topic', 'Searchable notes', 'One-click return'],
  },
]

const demoSlides = [
  {
    title: 'Orthopaedic Diseases — Joint Anatomy',
    subtitle: 'Common Conditions, Clinical Features & Diagnostics',
    badge: 'Module 04 · Clinical Pathology',
    keyIdea: 'Articular cartilage degeneration leads to joint space narrowing and subchondral sclerosis.',
    notes: [
      'Cartilage breakdown over weight-bearing surfaces',
      'Osteophyte formation along joint margins',
      'Progressive stiffness with morning aggravation',
    ],
  },
  {
    title: 'Diagnostic Imaging & Pathophysiology',
    subtitle: 'Radiographic Grading and Biomarkers',
    badge: 'Module 04 · Imaging Series',
    keyIdea: 'Kellgren-Lawrence grading standardizes severity from grade 0 (normal) to grade 4 (severe).',
    notes: [
      'Weight-bearing AP radiographs remain primary standard',
      'MRI reveals early bone marrow lesions',
      'Joint aspiration confirms non-inflammatory fluid',
    ],
  },
  {
    title: 'Intervention & Rehabilitation Protocol',
    subtitle: 'Targeted Management & Surgical Pathways',
    badge: 'Module 04 · Therapeutic Protocols',
    keyIdea: 'Early multimodal therapy delays progression and preserves functional range of motion.',
    notes: [
      'Isometric quad strengthening & low-impact conditioning',
      'Targeted intra-articular therapies when indicated',
      'Arthroplasty reserved for end-stage structural loss',
    ],
  },
]

const demoBoards = [
  { id: 'grid', label: 'Grid pattern', color: '#155EEF', desc: 'Mathematical & diagram plotting' },
  { id: 'ruled', label: 'Ruled paper', color: '#7F56D9', desc: 'Step-by-step lecture notes' },
  { id: 'dark', label: 'Dark slate', color: '#53B1FD', desc: 'Low-glare high contrast' },
  { id: 'plain', label: 'Clean paper', color: '#12B76A', desc: 'Unconstrained sketchpad' },
]

const faqs = [
  {
    question: 'How does Kakshya keep classroom sessions in flow?',
    answer: 'Everything happens on a single focused teaching stage. Teachers move between slide presentations, digital whiteboards, and reference notes without losing their place or switching windows.',
  },
  {
    question: 'What presentation formats are supported?',
    answer: 'Upload and present PowerPoint presentations (PPTX), PDF lecture notes, clinical images, or teach directly on freeform multi-sheet digital whiteboards.',
  },
  {
    question: 'How responsive is digital inking and annotation?',
    answer: 'Digital pens and highlighters render smooth quadratic curves at display refresh rate. Handwriting is captured faithfully without delay or jagged straight lines.',
  },
  {
    question: 'Can students access classroom notes after class?',
    answer: 'Yes. Students can revisit every annotated slide, diagram, and whiteboard sheet in their class workspace anytime, on any device.',
  },
]

function PublicLandingPage() {
  const [menuOpen, setMenuOpen] = useState(false)
  const pageRef = useRef(null)

  // Interactive showcase state
  const [previewMode, setPreviewMode] = useState('slides') // 'slides' | 'whiteboard' | 'student'
  const [activeSlideIndex, setActiveSlideIndex] = useState(0)
  const [highlightActive, setHighlightActive] = useState(true)
  const [selectedTool, setSelectedTool] = useState('pen')
  const [activeBoardStyle, setActiveBoardStyle] = useState('grid')
  const [inkColor, setInkColor] = useState('#155EEF')
  const [studentFitMode, setStudentFitMode] = useState('page')
  const [openFaq, setOpenFaq] = useState(0)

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
    }, { threshold: 0.05, rootMargin: '100px 0px 100px 0px' })
    root.classList.add('is-motion-ready')
    elements.forEach((element) => {
      observer.observe(element)
      const rect = element.getBoundingClientRect()
      if (rect.top < window.innerHeight + 80) {
        element.classList.add('is-visible')
      }
    })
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

  const currentSlide = demoSlides[activeSlideIndex]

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
            <a href="#showcase">Interactive stage</a>
            <a href="#faq">FAQ</a>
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
          <a href="#showcase" onClick={closeMenu}>Interactive stage</a>
          <a href="#faq" onClick={closeMenu}>FAQ</a>
          {!signedIn ? <Link to="/auth/login" onClick={closeMenu}>Sign in</Link> : null}
          <Link to={signedIn ? '/app' : '/auth/register'} onClick={closeMenu}>
            {signedIn ? 'Open workspace' : 'Get started'} <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </header>

      <main>
        {/* HERO SECTION */}
        <section className="landing-v7-hero" aria-labelledby="landing-hero-title">
          <div className="landing-v7-hero-atmosphere" aria-hidden="true" />
          <div className="landing-v7-shell landing-v7-hero-inner">
            <div className="landing-v7-pill-badge">
              <span className="landing-v7-pulse-dot" aria-hidden="true" />
              <p className="landing-v7-eyebrow">A better day in the classroom</p>
            </div>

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

            {/* INTERACTIVE CLASSROOM STAGE SHOWCASE */}
            <div id="showcase" className="landing-v7-showcase-container" data-reveal>
              <div className="landing-v7-showcase-window">
                {/* Showcase Top Bar */}
                <div className="landing-v7-showcase-topbar">
                  <div className="landing-v7-showcase-dots" aria-hidden="true">
                    <span className="dot dot-red" />
                    <span className="dot dot-amber" />
                    <span className="dot dot-green" />
                  </div>

                  <div className="landing-v7-showcase-tabs" role="tablist" aria-label="Interactive demo modes">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={previewMode === 'slides'}
                      onClick={() => setPreviewMode('slides')}
                      className={'landing-v7-mode-tab ' + (previewMode === 'slides' ? 'is-active' : '')}
                    >
                      <Presentation size={14} aria-hidden="true" />
                      <span>Presentation Stage</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={previewMode === 'whiteboard'}
                      onClick={() => setPreviewMode('whiteboard')}
                      className={'landing-v7-mode-tab ' + (previewMode === 'whiteboard' ? 'is-active' : '')}
                    >
                      <Pencil size={14} aria-hidden="true" />
                      <span>Digital Board</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={previewMode === 'student'}
                      onClick={() => setPreviewMode('student')}
                      className={'landing-v7-mode-tab ' + (previewMode === 'student' ? 'is-active' : '')}
                    >
                      <BookOpen size={14} aria-hidden="true" />
                      <span>Student View</span>
                    </button>
                  </div>

                  <div className="landing-v7-showcase-status">
                    <span className="live-status-pill">
                      <span className="live-pulse" /> LIVE CLASS
                    </span>
                  </div>
                </div>

                {/* Showcase Toolbar */}
                <div className="landing-v7-showcase-toolbar">
                  <div className="landing-v7-toolbar-tools">
                    <button
                      type="button"
                      onClick={() => setSelectedTool('pointer')}
                      className={'toolbar-tool ' + (selectedTool === 'pointer' ? 'active' : '')}
                      title="Pointer"
                    >
                      <MousePointer2 size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedTool('pen')}
                      className={'toolbar-tool ' + (selectedTool === 'pen' ? 'active' : '')}
                      title="Pen tool"
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedTool('highlight')}
                      className={'toolbar-tool ' + (selectedTool === 'highlight' ? 'active' : '')}
                      title="Highlighter"
                    >
                      <Highlighter size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedTool('eraser')}
                      className={'toolbar-tool ' + (selectedTool === 'eraser' ? 'active' : '')}
                      title="Eraser"
                    >
                      <Hand size={15} />
                    </button>
                  </div>

                  <div className="landing-v7-toolbar-center">
                    {previewMode === 'slides' ? (
                      <div className="landing-v7-slide-nav">
                        <button
                          type="button"
                          onClick={() => setActiveSlideIndex((i) => Math.max(0, i - 1))}
                          disabled={activeSlideIndex === 0}
                          className="slide-nav-btn"
                          aria-label="Previous slide"
                        >
                          ‹
                        </button>
                        <span className="slide-nav-counter">Slide {activeSlideIndex + 1} of {demoSlides.length}</span>
                        <button
                          type="button"
                          onClick={() => setActiveSlideIndex((i) => Math.min(demoSlides.length - 1, i + 1))}
                          disabled={activeSlideIndex === demoSlides.length - 1}
                          className="slide-nav-btn"
                          aria-label="Next slide"
                        >
                          ›
                        </button>
                      </div>
                    ) : previewMode === 'whiteboard' ? (
                      <div className="landing-v7-board-selector">
                        {demoBoards.map((b) => (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => setActiveBoardStyle(b.id)}
                            className={'board-pill ' + (activeBoardStyle === b.id ? 'active' : '')}
                          >
                            {b.label}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="landing-v7-fit-selector">
                        <button
                          type="button"
                          onClick={() => setStudentFitMode('page')}
                          className={'fit-pill ' + (studentFitMode === 'page' ? 'active' : '')}
                        >
                          Fit Page
                        </button>
                        <button
                          type="button"
                          onClick={() => setStudentFitMode('width')}
                          className={'fit-pill ' + (studentFitMode === 'width' ? 'active' : '')}
                        >
                          Fit Width
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="landing-v7-toolbar-colors">
                    {['#155EEF', '#7F56D9', '#12B76A', '#F04438'].map((col) => (
                      <button
                        key={col}
                        type="button"
                        onClick={() => setInkColor(col)}
                        style={{ backgroundColor: col }}
                        className={'color-dot ' + (inkColor === col ? 'selected' : '')}
                        aria-label={'Choose color ' + col}
                      />
                    ))}
                    {previewMode === 'slides' ? (
                      <button
                        type="button"
                        onClick={() => setHighlightActive((h) => !h)}
                        className={'highlight-toggle-btn ' + (highlightActive ? 'active' : '')}
                      >
                        <Sparkles size={13} aria-hidden="true" />
                        <span>{highlightActive ? 'Highlight active' : 'Click to highlight'}</span>
                      </button>
                    ) : null}
                  </div>
                </div>

                {/* Showcase Screen Canvas */}
                <div
                  className={'landing-v7-showcase-canvas ' + ('board-' + activeBoardStyle) + (previewMode === 'whiteboard' ? ' is-board-mode' : '')}
                  style={previewMode === 'whiteboard' && activeBoardStyle === 'dark' ? { backgroundColor: '#101828' } : {}}
                >
                  {previewMode === 'slides' ? (
                    <div className="slide-content-frame">
                      <div className="slide-accent-strip" />
                      <div className="slide-inner-body">
                        <div className="slide-header-row">
                          <div>
                            <span className="slide-eyebrow-badge">{currentSlide.badge}</span>
                            <h3 className="slide-main-title">{currentSlide.title}</h3>
                            <p className="slide-subtitle-text">{currentSlide.subtitle}</p>
                          </div>
                          <div className="slide-badge-box">
                            <span className="badge-kicker">Key principle</span>
                            <p className="badge-text">{currentSlide.keyIdea}</p>
                          </div>
                        </div>

                        {/* Interactive diagram area with responsive ink drawing */}
                        <div className="slide-diagram-grid">
                          <div className="diagram-canvas-card">
                            <div className="diagram-header">
                              <span className="diagram-label">Structural Anatomy</span>
                              <span className="diagram-sublabel">Transverse View</span>
                            </div>
                            <div className="diagram-svg-holder">
                              <svg viewBox="0 0 400 180" className="anatomical-svg" aria-label="Joint diagram">
                                <circle cx="200" cy="90" r="65" fill="#F0F4FA" stroke="#D0DCEB" strokeWidth="2" />
                                <ellipse cx="200" cy="90" rx="48" ry="32" fill="#E0EAFF" stroke="#84ADFF" strokeWidth="2.5" />
                                <path d="M 160 90 Q 200 65 240 90" fill="none" stroke="#2E90FA" strokeWidth="3" strokeLinecap="round" />
                                <circle cx="160" cy="90" r="5" fill="#155EEF" />
                                <circle cx="240" cy="90" r="5" fill="#155EEF" />
                                <text x="200" y="52" textAnchor="middle" fontSize="11" fontWeight="700" fill="#1E3A8A">Articular Cartilage</text>
                                <text x="200" y="140" textAnchor="middle" fontSize="11" fontWeight="600" fill="#4B5563">Subchondral Plate</text>

                                {/* Animated digital pen stroke annotation */}
                                {highlightActive ? (
                                  <g className="interactive-stroke-group">
                                    <path
                                      d="M 130 90 Q 150 40 200 42 Q 250 44 265 92 Q 250 142 195 138 Q 145 135 135 95"
                                      fill="none"
                                      stroke={inkColor}
                                      strokeWidth="4"
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                      opacity="0.85"
                                      className="animated-ink-path"
                                    />
                                    <text x="275" y="85" fontSize="12" fontWeight="700" fill={inkColor} className="annotated-label">
                                      Critical target
                                    </text>
                                  </g>
                                ) : null}
                              </svg>
                            </div>
                          </div>

                          <div className="diagram-notes-card">
                            <span className="notes-heading">Clinical observations</span>
                            <ul className="notes-list">
                              {currentSlide.notes.map((note, idx) => (
                                <li key={idx} className="note-item">
                                  <span className="note-bullet" style={{ backgroundColor: inkColor }} />
                                  <span>{note}</span>
                                </li>
                              ))}
                            </ul>
                            <div className="live-teacher-badge">
                              <span className="teacher-avatar">SA</span>
                              <span className="teacher-info">
                                <strong>Prof. Suresh Adhikari</strong>
                                <small>Live annotation active</small>
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : previewMode === 'whiteboard' ? (
                    <div className="board-content-frame">
                      <div className="board-interactive-header">
                        <span className="board-title-pill">Sheet 01 · Orthopaedics Freeform</span>
                        <span className="board-hint">Click colors & styles above to customize teaching canvas</span>
                      </div>
                      <div className="board-drawing-area">
                        <svg viewBox="0 0 600 240" className="whiteboard-svg" aria-label="Whiteboard canvas">
                          {/* Board sample math & anatomy sketches */}
                          <path
                            d="M 60 70 Q 120 40 180 85 T 300 70"
                            fill="none"
                            stroke={inkColor}
                            strokeWidth="3.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                          <text x="70" y="45" fontSize="14" fontWeight="700" fill={activeBoardStyle === 'dark' ? '#E0EAFF' : '#101828'}>
                            Stress Distribution: σ = F / A
                          </text>

                          <rect x="360" y="40" width="180" height="90" rx="10" fill={activeBoardStyle === 'dark' ? '#1E293B' : '#F0F6FE'} stroke={inkColor} strokeWidth="2.5" />
                          <text x="450" y="75" textAnchor="middle" fontSize="13" fontWeight="700" fill={activeBoardStyle === 'dark' ? '#93C5FD' : '#155EEF'}>
                            Load-bearing Phase
                          </text>
                          <text x="450" y="100" textAnchor="middle" fontSize="11" fill={activeBoardStyle === 'dark' ? '#CBD5E1' : '#475467'}>
                            Max contact stress: 3.2 MPa
                          </text>

                          <path
                            d="M 80 180 Q 200 130 320 180 T 520 170"
                            fill="none"
                            stroke={inkColor}
                            strokeWidth="4"
                            strokeLinecap="round"
                            opacity="0.9"
                          />
                          <circle cx="200" cy="155" r="7" fill={inkColor} />
                          <text x="215" y="160" fontSize="12" fontWeight="700" fill={activeBoardStyle === 'dark' ? '#F8FAFC' : '#11233D'}>
                            Peak load amplitude
                          </text>
                        </svg>
                      </div>
                    </div>
                  ) : (
                    <div className="student-content-frame">
                      <div className="student-top-banner">
                        <span className="student-sync-badge">
                          <span className="pulse-dot-green" />
                          <span>Synced with instructor presentation (Slide 1/14)</span>
                        </span>
                        <span className="student-time">Class duration: 24:18</span>
                      </div>

                      <div className="student-viewer-box">
                        <div className="student-slide-preview">
                          <div className="student-slide-header">
                            <span className="student-slide-tag">ORTHOPAEDICS · LIVE STAGE</span>
                            <h4>Common Conditions, Clinical Features & Diagnostics</h4>
                          </div>
                          <p className="student-preview-body">
                            Students experience full-fidelity lecture presentation, clear handwriting annotations, and continuous focus without audio distortion or disjointed screens.
                          </p>
                          <div className="student-action-row">
                            <button type="button" className="student-action-btn">
                              <CheckCircle2 size={14} className="text-success" />
                              <span>Notes captured in class notebook</span>
                            </button>
                            <span className="student-participants-badge">
                              <Users size={13} />
                              <span>28 students attending</span>
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* TRUST & FLOW STATS BAR */}
            <div className="landing-v7-stats-grid" data-reveal>
              <div className="landing-v7-stat-card">
                <span className="stat-icon-wrap icon-blue">
                  <Zap size={18} strokeWidth={2.2} />
                </span>
                <div className="stat-content">
                  <strong>Zero-lag inking</strong>
                  <p>Display-rate curves with precision smoothing</p>
                </div>
              </div>
              <div className="landing-v7-stat-card">
                <span className="stat-icon-wrap icon-purple">
                  <ShieldCheck size={18} strokeWidth={2.2} />
                </span>
                <div className="stat-content">
                  <strong>Guarded stage</strong>
                  <p>Never lose a teaching stroke or document moment</p>
                </div>
              </div>
              <div className="landing-v7-stat-card">
                <span className="stat-icon-wrap icon-emerald">
                  <BookOpen size={18} strokeWidth={2.2} />
                </span>
                <div className="stat-content">
                  <strong>Continuous notes</strong>
                  <p>Everything revisited by topic and session</p>
                </div>
              </div>
              <div className="landing-v7-stat-card">
                <span className="stat-icon-wrap icon-amber">
                  <Clock size={18} strokeWidth={2.2} />
                </span>
                <div className="stat-content">
                  <strong>One-click start</strong>
                  <p>Instant in-person projection and smart board sync</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* WHY KAKSHYA SECTION */}
        <section id="why-kakshya" className="landing-v7-section landing-v7-benefits" aria-labelledby="landing-benefits-title">
          <div className="landing-v7-shell">
            <div className="landing-v7-section-heading" data-reveal>
              <div className="kicker-pill">
                <Sparkles size={13} className="text-brand" />
                <p className="landing-v7-kicker">Why Kakshya</p>
              </div>
              <h2 id="landing-benefits-title">A little less friction. A lot more focus.</h2>
              <p className="section-subtext">Designed with teachers who know what it feels like to teach real classrooms every single day.</p>
            </div>

            <div className="landing-v7-benefits-grid">
              {benefits.map((benefit, i) => (
                <article className="landing-v7-benefit" key={benefit.number} data-reveal>
                  <div className="benefit-header-row">
                    <span className="landing-v7-benefit-number" aria-hidden="true">{benefit.number}</span>
                    <span className="benefit-pill-badge">{benefit.badge}</span>
                  </div>
                  <h3>{benefit.title}</h3>
                  <p>{benefit.description}</p>
                  <div className="benefit-tag-list">
                    {benefit.tags.map((tag) => (
                      <span key={tag} className="benefit-feature-tag">
                        <CheckCircle2 size={12} className="tag-check" />
                        <span>{tag}</span>
                      </span>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* AUDIENCE EXPERIENCE CARDS */}
        <section className="landing-v7-section landing-v7-audience" aria-label="Explore Kakshya">
          <div className="landing-v7-shell landing-v7-audience-grid">
            <article id="teachers" className="landing-v7-audience-card landing-v7-audience-teacher" data-reveal>
              <div className="audience-pill-row">
                <span className="audience-role-pill teacher-role">
                  <Presentation size={13} />
                  <span>Educator Experience</span>
                </span>
              </div>
              <p className="landing-v7-kicker">For teachers</p>
              <h2>More room to teach.</h2>
              <p>Stay with your students and the ideas you want to share.</p>

              <div className="audience-feature-checklist">
                <div className="check-point">
                  <span className="point-dot" />
                  <span>Bring PPTX, PDF, and notes into one uninterrupted workspace</span>
                </div>
                <div className="check-point">
                  <span className="point-dot" />
                  <span>Fluid handwriting with sub-pixel round cap pen tracking</span>
                </div>
                <div className="check-point">
                  <span className="point-dot" />
                  <span>Automatic background synchronization without modal interruptions</span>
                </div>
              </div>

              <Link to={teacherHref} className="landing-v7-text-link focus-ring">
                <span>{signedIn && creationAvailable ? 'Create a class' : signedIn ? 'Request teaching access' : 'Explore teaching'}</span>
                <ArrowRight size={17} aria-hidden="true" />
              </Link>
            </article>

            <article id="students" className="landing-v7-audience-card landing-v7-audience-student" data-reveal>
              <div className="audience-pill-row">
                <span className="audience-role-pill student-role">
                  <BookOpen size={13} />
                  <span>Student Experience</span>
                </span>
              </div>
              <p className="landing-v7-kicker">For students</p>
              <h2>More room to learn.</h2>
              <p>Find your place, stay focused, and return when you need to.</p>

              <div className="audience-feature-checklist">
                <div className="check-point">
                  <span className="point-dot student-dot" />
                  <span>Full-width distraction-free viewing with custom zoom</span>
                </div>
                <div className="check-point">
                  <span className="point-dot student-dot" />
                  <span>Every whiteboard and slide preserved with teacher handwriting</span>
                </div>
                <div className="check-point">
                  <span className="point-dot student-dot" />
                  <span>Immediate return path to your exact last learning position</span>
                </div>
              </div>

              <Link to={studentHref} className="landing-v7-text-link focus-ring">
                <span>{hasLearningClasses ? 'Open your classes' : 'Join a class'}</span>
                <ArrowRight size={17} aria-hidden="true" />
              </Link>
            </article>
          </div>
        </section>

        {/* FREQUENTLY ASKED QUESTIONS ACCORDION */}
        <section id="faq" className="landing-v7-section landing-v7-faq" aria-labelledby="landing-faq-title">
          <div className="landing-v7-shell">
            <div className="landing-v7-section-heading landing-v7-faq-header" data-reveal>
              <div className="kicker-pill">
                <Compass size={13} className="text-brand" />
                <p className="landing-v7-kicker">Classroom Q&amp;A</p>
              </div>
              <h2 id="landing-faq-title">Common questions about Kakshya</h2>
            </div>

            <div className="landing-v7-faq-accordion" data-reveal>
              {faqs.map((faq, idx) => {
                const isOpen = openFaq === idx
                return (
                  <div key={idx} className={'faq-accordion-item ' + (isOpen ? 'is-open' : '')}>
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                      aria-expanded={isOpen}
                      className="faq-question-btn focus-ring"
                    >
                      <span className="faq-question-text">{faq.question}</span>
                      <ChevronDown size={18} className={'faq-chevron ' + (isOpen ? 'rotated' : '')} aria-hidden="true" />
                    </button>
                    {isOpen ? (
                      <div className="faq-answer-body">
                        <p>{faq.answer}</p>
                      </div>
                    ) : null}
                  </div>
                )
              })}
            </div>
          </div>
        </section>

        {/* FINAL CALL TO ACTION BANNER */}
        <section className="landing-v7-cta-section" data-reveal>
          <div className="landing-v7-shell">
            <div className="landing-v7-cta-box">
              <span className="cta-sparkle-pill">
                <Sparkles size={14} className="text-brand" />
                <span>Ready for a better teaching day</span>
              </span>
              <h2>Start teaching with clarity.</h2>
              <p>Experience a classroom workspace that keeps up with your natural flow.</p>
              <div className="cta-button-row">
                <Link to={teacherHref} className="landing-v7-button landing-v7-button-primary landing-v7-button-large focus-ring">
                  <span>{signedIn ? 'Open workspace' : 'Get started free'}</span>
                  <ArrowRight size={17} strokeWidth={2} aria-hidden="true" />
                </Link>
                <Link to={studentHref} className="landing-v7-button landing-v7-button-secondary landing-v7-button-large focus-ring">
                  <span>Join as student</span>
                </Link>
              </div>
            </div>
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
            <a href="#faq">FAQ</a>
          </nav>
          <small>© 2026 Kakshya</small>
        </div>
      </footer>
    </div>
  )
}

export default PublicLandingPage
