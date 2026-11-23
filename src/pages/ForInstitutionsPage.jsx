import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, BookOpen, Building2, CalendarDays, NotebookTabs, UsersRound } from 'lucide-react'
import { Link } from 'react-router-dom'
import BrandMark from '../components/BrandMark'
import { getAuthSession, subscribeToAuthChanges } from '../lib/localAuth'
import { listInstitutions, listMyInstitutionAccessRequests } from '../lib/institutionApi'
import { EMPTY_INSTITUTION_NAV, institutionNavForAccount, institutionNavFromDirectory } from '../lib/institutionNavigation'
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
  const [session, setSession] = useState(() => getAuthSession())
  const [institutionNavigation, setInstitutionNavigation] = useState(EMPTY_INSTITUTION_NAV)
  const signedIn = Boolean(session)
  const navigation = institutionNavForAccount(session?.userId, institutionNavigation)

  useEffect(() => subscribeToAuthChanges(() => setSession(getAuthSession())), [])

  useEffect(() => {
    let active = true
    setInstitutionNavigation(EMPTY_INSTITUTION_NAV)
    if (session?.authSource !== 'django' || !session?.userId) return () => { active = false }
    void Promise.all([listInstitutions(), listMyInstitutionAccessRequests()]).then(([directory, requests]) => {
      if (!active || getAuthSession()?.userId !== session.userId) return
      setInstitutionNavigation({
        ...institutionNavFromDirectory(directory.ok ? directory.data : null, requests.ok ? requests.data : null),
        accountId: session.userId,
      })
    })
    return () => { active = false }
  }, [session?.authSource, session?.userId])

  const destinationLabel = navigation.staff
    ? 'Open institution workspace'
    : navigation.invitations
      ? 'View your invitation'
      : navigation.activeRequest
        ? 'View your request'
        : signedIn && institutionNavigation.accountId !== session?.userId
          ? 'Continue'
          : 'Request institution access'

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
                {destinationLabel} <ArrowRight size={17} aria-hidden="true" />
              </Link>
            </div>
            <p className="institution-public-micro">
              {navigation.staff
                ? 'Your institution workspace is ready for everyday work.'
                : navigation.invitations
                  ? 'Your institution has invited you to join.'
                  : navigation.activeRequest
                    ? 'Check your latest request and its current status.'
                    : signedIn
                      ? 'New institution requests are reviewed before access is granted.'
                      : 'A Kakshya account is needed to apply. Approval is not automatic.'}
              {!signedIn ? (<> <Link to="/auth/register" state={{ from: '/institutions' }} className="focus-ring font-semibold text-brand hover:underline">Create an account</Link></>) : null}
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
                {destinationLabel} <ArrowRight size={17} aria-hidden="true" />
              </Link>
              {!navigation.staff && !navigation.invitations && !navigation.activeRequest ? (
                <p>Already invited? <Link to="/institutions" className="focus-ring">View invitation</Link></p>
              ) : null}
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
