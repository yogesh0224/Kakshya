import { useEffect, useState } from 'react'
import { ChevronDown, ArrowRight, BookOpen, Monitor, UsersRound } from 'lucide-react'
import { Link } from 'react-router-dom'
import BrandMark from '../components/BrandMark'
import { getAuthSession, subscribeToAuthChanges } from '../lib/localAuth'
import { listInstitutions, listMyInstitutionAccessRequests } from '../lib/institutionApi'
import { EMPTY_INSTITUTION_NAV, institutionNavForAccount, institutionNavFromDirectory } from '../lib/institutionNavigation'
import '../styles/PublicLandingPage.css'
import '../styles/ForInstitutionsPage.css'

const highlights = [
  {
    title: 'People',
    tab: 'people',
    note: 'Manage teachers, students and invitations.',
    icon: UsersRound,
  },
  {
    title: 'Classes',
    tab: 'classes',
    note: 'Organize classes and assign teachers.',
    icon: BookOpen,
  },
  {
    title: 'Classrooms',
    tab: 'classroom',
    note: 'Review schedules, rooms and boards.',
    icon: Monitor,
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

  const newApplicant = !navigation.staff && !navigation.invitations && !navigation.activeRequest
    && (!signedIn || navigation.verified)
  const showShortcuts = navigation.staff && !navigation.multipleManaged
  const tools = (
    <section className="institution-public-tools" aria-label="Institution tools">
      {highlights.map(({ title, note, icon: Icon, tab }) => {
        const content = <>
          <Icon size={22} aria-hidden="true" />
          <div><h2>{title}</h2><p>{note}</p></div>
        </>
        return showShortcuts ? (
          <Link key={tab} to={'/institutions?tab=' + tab}>
            {content}<ArrowRight size={18} aria-hidden="true" />
          </Link>
        ) : <article key={tab}>{content}</article>
      })}
    </section>
  )

  return (
    <div className="landing-v6 institution-public">
      <header className="institution-public-header">
        <div className="institution-public-container institution-public-header-inner">
          <Link to="/" aria-label="Kakshya home" className="focus-ring rounded-xl">
            <BrandMark />
          </Link>
          <nav className="institution-public-header-nav" aria-label="For Institutions navigation">
            {!signedIn && <Link to="/auth/register" state={{ from: '/institutions' }}>Create an account</Link>}
            <Link to={signedIn ? '/app' : '/auth/login'} state={signedIn ? undefined : { from: '/institutions' }} className="institution-public-signin focus-ring">
              {signedIn ? 'My workspace' : 'Sign in'}
            </Link>
          </nav>
        </div>
      </header>

      <main>
        <section className="institution-public-hero institution-public-container">
          <div className="institution-public-hero-copy">
            <h1>{navigation.staff ? 'Institution workspace'
              : navigation.invitations ? 'Institution invitation'
              : navigation.activeRequest ? 'Institution access request'
              : <>Kakshya for <span>institutions</span></>}</h1>
            <p className="institution-public-lede">
              {navigation.invitations && !navigation.staff ? 'You’ve been invited to join an institution on Kakshya.'
                : navigation.activeRequest && !navigation.staff ? 'View your request details and review status.'
                : 'Organize teachers, classes and room schedules in one workspace.'}
            </p>
            <div className="institution-public-actions">
              <Link to="/institutions" className="institution-public-primary">
                {destinationLabel} <ArrowRight size={18} aria-hidden="true" />
              </Link>
            </div>
          </div>
          {newApplicant && (
            <details className="institution-public-process">
              <summary>How access works <ChevronDown size={16} aria-hidden="true" /></summary>
              <div>
                <h2>A clear way to begin</h2>
                <ol className="institution-public-process-steps">
                  <li><strong>Submit your details</strong><p>Institution name, contact details and estimated teacher count.</p></li>
                  <li><strong>We verify your request</strong><p>We check that you can represent your institution.</p></li>
                  <li><strong>Open your workspace</strong><p>After approval, set up classes and invite educators.</p></li>
                </ol>
                <p className="institution-public-process-foot">Requesting access does not activate a plan or take payment.</p>
              </div>
            </details>
          )}
        </section>
        <div className="institution-public-container">{tools}</div>
      </main>

      <footer className="institution-public-footer">
        <div className="institution-public-container institution-public-footer-inner">
          <span>© 2026 Kakshya</span>
          <Link to="/">Home</Link>
        </div>
      </footer>
    </div>
  )
}
