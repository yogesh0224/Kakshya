import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, BookOpen, Building2, CheckCircle2, ClipboardCheck, NotebookTabs, UsersRound } from 'lucide-react'
import { Link } from 'react-router-dom'
import BrandMark from '../components/BrandMark'
import { getAuthSession, subscribeToAuthChanges } from '../lib/localAuth'
import { listInstitutions, listMyInstitutionAccessRequests } from '../lib/institutionApi'
import { EMPTY_INSTITUTION_NAV, institutionNavForAccount, institutionNavFromDirectory } from '../lib/institutionNavigation'
import '../styles/PublicLandingPage.css'
import '../styles/ForInstitutionsPage.css'

const highlights = [
  {
    title: 'People & classes',
    note: 'Keep educators and daily classrooms organized.',
    icon: UsersRound,
  },
  {
    title: 'Teaching workspace',
    note: 'Present PDFs, slides, and live annotations.',
    icon: BookOpen,
  },
  {
    title: 'Class Memory',
    note: 'Help students revisit what was taught.',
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
        verified: directory.ok && requests.ok,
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
        : signedIn && !navigation.verified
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
            <h1>Your institution. One connected teaching day.</h1>
            <p className="institution-public-lede">
              Bring classes, educators, and lesson materials into one everyday workspace.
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
                      : 'For institution leaders and authorized representatives. Sign in to request access.'}
              {!signedIn ? (<> <Link to="/auth/register" state={{ from: '/institutions' }} className="focus-ring font-semibold text-brand hover:underline">Create an account</Link></>) : null}
            </p>
          </div>

          <aside className="institution-public-process" aria-labelledby="institution-process-heading">
            <div className="institution-public-process-top">
              <span className="institution-public-process-icon"><ClipboardCheck size={20} aria-hidden="true" /></span>
              <div>
                <p className="institution-public-process-eyebrow">GETTING STARTED</p>
                <h2 id="institution-process-heading">A clear way to begin.</h2>
              </div>
            </div>
            <ol className="institution-public-process-steps">
              <li><span className="institution-public-step-number">01</span><span><strong>Tell us about your institution</strong><small>Name, contact details, and estimated teachers.</small></span></li>
              <li><span className="institution-public-step-number">02</span><span><strong>We verify your request</strong><small>Our team checks the institution and your authority.</small></span></li>
              <li><span className="institution-public-step-number">03</span><span><strong>Start with your team</strong><small>After approval, set up classes and invite educators.</small></span></li>
            </ol>
            <p className="institution-public-process-foot"><CheckCircle2 size={16} aria-hidden="true" /> Requesting access does not activate a plan or take payment.</p>
          </aside>
        </section>

        <section className="institution-public-benefits institution-public-container" aria-label="Everyday institution tools">
          {highlights.map(({ title, note, icon: Icon }) => (
            <article key={title} className="institution-public-benefit">
              <span className="institution-public-benefit-icon"><Icon size={20} aria-hidden="true" /></span>
              <h2>{title}</h2>
              <p>{note}</p>
            </article>
          ))}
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
