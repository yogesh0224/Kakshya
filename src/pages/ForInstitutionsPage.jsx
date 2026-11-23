import { ArrowLeft, ArrowRight, BookOpen, Building2, CalendarDays, NotebookTabs, UsersRound } from 'lucide-react'
import { Link } from 'react-router-dom'
import BrandMark from '../components/BrandMark'
import { getAuthSession } from '../lib/localAuth'
import '../styles/PublicLandingPage.css'
import '../styles/ForInstitutionsPage.css'

const highlights = [
  {
    title: 'Coordinate the day',
    note: 'Manage classes and the people teaching them.',
    icon: UsersRound,
  },
  {
    title: 'Support everyday teaching',
    note: 'Use PDFs, slides, and live annotations.',
    icon: BookOpen,
  },
  {
    title: 'Keep lessons accessible',
    note: 'Return to teaching moments with Class Memory.',
    icon: NotebookTabs,
  },
]

export default function ForInstitutionsPage() {
  const signedIn = Boolean(getAuthSession())

  return (
    <div className="landing-v6 institution-public">
      <header className="institution-public-header">
        <div className="institution-public-container institution-public-header-inner">
          <Link to="/" aria-label="Kakshya home" className="focus-ring rounded-xl">
            <BrandMark />
          </Link>
          <nav className="institution-public-header-nav" aria-label="For Institutions navigation">
            <Link to="/" className="institution-public-home focus-ring">
              <ArrowLeft size={16} aria-hidden="true" /> Explore Kakshya
            </Link>
            <Link to={signedIn ? '/app' : '/auth/login'} className="institution-public-signin focus-ring">
              {signedIn ? 'My workspace' : 'Sign in'}
            </Link>
          </nav>
        </div>
      </header>

      <main>
        <section className="institution-public-hero institution-public-container">
          <div className="institution-public-hero-copy">
            <p className="institution-public-kicker"><Building2 size={17} aria-hidden="true" /> For Institutions</p>
            <h1>A better rhythm for every class.</h1>
            <p className="institution-public-lede">
              Coordinate classrooms, support teachers, and keep lesson materials connected.
            </p>
            <div className="institution-public-actions">
              <Link to="/institutions" className="institution-public-primary focus-ring">
                Request institution access <ArrowRight size={17} aria-hidden="true" />
              </Link>
            </div>
            <p className="institution-public-micro">
              A Kakshya account is needed to apply. Approval is reviewed, not automatic. {!signedIn ? (<> <Link to="/auth/register" state={{ from: '/institutions' }} className="focus-ring font-semibold text-brand hover:underline">Create an account</Link></>) : null}
            </p>
          </div>

          <div className="institution-public-preview" aria-hidden="true">
            <div className="institution-public-preview-head">
              <span className="institution-public-preview-icon"><Building2 size={20} aria-hidden="true" /></span>
              <div>
                <p className="institution-public-preview-title">Your institution</p>
                <p className="institution-public-preview-subtitle">A place for teaching and learning</p>
              </div>
            </div>
            <div className="institution-public-preview-list">
              <div className="institution-public-preview-item">
                <span className="institution-public-preview-item-icon blue"><CalendarDays size={19} aria-hidden="true" /></span>
                <span><strong>Classes</strong><small>Keep the day organized</small></span>
              </div>
              <div className="institution-public-preview-item">
                <span className="institution-public-preview-item-icon green"><UsersRound size={19} aria-hidden="true" /></span>
                <span><strong>People</strong><small>Work with your teachers</small></span>
              </div>
              <div className="institution-public-preview-item">
                <span className="institution-public-preview-item-icon violet"><NotebookTabs size={19} aria-hidden="true" /></span>
                <span><strong>Class Memory</strong><small>Learning continues after class</small></span>
              </div>
            </div>
          </div>
        </section>

        <section className="institution-public-benefits institution-public-container" aria-label="Built for daily teaching">
          {highlights.map(({ title, note, icon: Icon }) => (
            <article key={title} className="institution-public-benefit">
              <span className="institution-public-benefit-icon"><Icon size={20} aria-hidden="true" /></span>
              <h2>{title}</h2>
              <p>{note}</p>
            </article>
          ))}
        </section>

        <section className="institution-public-start">
          <div className="institution-public-container institution-public-start-inner">
            <div>
              <p className="institution-public-start-label">GET STARTED</p>
              <h2>Start with a request.</h2>
              <p>Tell us about your institution. Our team verifies requests before access is enabled.</p>
            </div>
            <div className="institution-public-start-actions">
              <Link to="/institutions" className="institution-public-primary focus-ring">
                Request access <ArrowRight size={17} aria-hidden="true" />
              </Link>
              <p>Already invited? <Link to="/institutions" className="focus-ring">View invitation</Link></p>
            </div>
          </div>
        </section>
      </main>

      <footer className="institution-public-footer">
        <div className="institution-public-container institution-public-footer-inner">
          <span>Kakshya · Everyday teaching, connected.</span>
          <span>© 2026 Kakshya</span>
        </div>
      </footer>
    </div>
  )
}
