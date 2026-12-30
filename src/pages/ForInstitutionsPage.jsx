import { useEffect, useState, useRef } from 'react'
import { ArrowRight, ArrowLeft, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import BrandMark from '../components/BrandMark'
import { getAuthSession, subscribeToAuthChanges } from '../lib/localAuth'
import { listInstitutions, listMyInstitutionAccessRequests } from '../lib/institutionApi'
import {
  EMPTY_INSTITUTION_NAV,
  institutionNavForAccount,
  institutionNavFromDirectory,
} from '../lib/institutionNavigation'
import InstitutionTour from '../components/landing/InstitutionTour'
import LandingFooter from '../components/landing/LandingFooter'
import '../styles/TeachingHero.css'
import '../styles/ForInstitutionsPage.css'

export default function ForInstitutionsPage() {
  const [session, setSession] = useState(() => getAuthSession())
  const [institutionNavigation, setInstitutionNavigation] = useState(EMPTY_INSTITUTION_NAV)
  const signedIn = Boolean(session)
  const navigation = institutionNavForAccount(session?.userId, institutionNavigation)

  useEffect(() => subscribeToAuthChanges(() => setSession(getAuthSession())), [])

  useEffect(() => {
    let active = true
    setInstitutionNavigation(EMPTY_INSTITUTION_NAV)
    if (session?.authSource !== 'django' || !session?.userId)
      return () => {
        active = false
      }
    void Promise.all([listInstitutions(), listMyInstitutionAccessRequests()]).then(([directory, requests]) => {
      if (!active || getAuthSession()?.userId !== session.userId) return
      setInstitutionNavigation({
        ...institutionNavFromDirectory(directory.ok ? directory.data : null, requests.ok ? requests.data : null),
        accountId: session.userId,
        verified: directory.ok && requests.ok,
      })
    })
    return () => {
      active = false
    }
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

  const dialog = useRef()
  const [open, setOpen] = useState(false)
  const showShortcuts = navigation.staff && !navigation.multipleManaged
  return (
    <div className="institution-public">
      <header id="top">
        <div className="bound">
          <Link className="brand" to="/" aria-label="Kakshya home">
            <BrandMark />
          </Link>
          <nav aria-label="For Institutions navigation">
            {signedIn ? (
              <Link to="/app">My workspace</Link>
            ) : (
              <Link to="/auth/login" state={{ from: '/institutions' }}>
                Sign in
              </Link>
            )}
            <Link className="dark" to="/classroom">
              Open board
            </Link>
          </nav>
        </div>
      </header>
      <main className="bound">
        <h1>
          Kakshya for <span>institutions</span>
        </h1>
        <p className="lede">Assign teachers and schedule lessons on your classroom boards.</p>
        {signedIn ? (
          <Link
            className="primary request"
            to="/institutions"
            state={{ requestAccess: navigation.verified && !navigation.staff && !navigation.invitations }}
          >
            {destinationLabel}
            <ArrowRight />
          </Link>
        ) : (
          <button
            className="primary request"
            aria-haspopup="dialog"
            onClick={() => {
              setOpen(true)
              dialog.current.showModal()
            }}
          >
            {destinationLabel}
            <ArrowRight />
          </button>
        )}
        {showShortcuts && (
          <nav className="shortcuts" aria-label="Institution tools">
            <Link to="/institutions?tab=people">People</Link>
            <Link to="/institutions?tab=classes">Classes</Link>
            <Link to="/institutions?tab=classroom">Classrooms</Link>
          </nav>
        )}
        <InstitutionTour modal={open} />
      </main>
      <LandingFooter signedIn={signedIn} studentHref="/join" studentLabel="Join a class">
        <Link className="home" to="/">
          <ArrowLeft />
          Kakshya home
        </Link>
      </LandingFooter>
      <dialog ref={dialog} aria-labelledby="access-title" onClose={() => setOpen(false)}>
        <button className="close" aria-label="Close" onClick={() => dialog.current.close()}>
          <X size={20} />
        </button>
        <h2 id="access-title">Institution access</h2>
        <ol className="institution-public-process-steps" aria-label="A clear way to begin">
          <li>Sign in and submit your institution details.</li>
          <li>We verify your request.</li>
          <li>After approval, set up classes and invite educators.</li>
        </ol>
        <p>Requesting access does not activate a plan or take payment.</p>
        <div className="buttons">
          <Link to="/auth/register" state={{ from: '/institutions' }}>
            Create account
          </Link>
          <Link className="primary" to="/auth/login" state={{ from: '/institutions' }}>
            Sign in <ArrowRight />
          </Link>
        </div>
      </dialog>
    </div>
  )
}
