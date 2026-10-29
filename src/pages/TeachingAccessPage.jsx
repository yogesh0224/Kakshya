import { useEffect, useMemo, useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock3,
  GraduationCap,
  Library,
  Plus,
  ShieldCheck,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import { useLocale } from '../lib/localization'
import { getAuthSession } from '../lib/localAuth'
import {
  canCreateClass,
  canStartTeachingSession,
  getTeachingAccess,
  getTeachingAccessStatusLabel,
  hasTeachingAccess,
  requestTeachingAccess,
} from '../lib/localTeachingAccess'
import { fetchServerTeachingAccess, submitServerTeachingAccess } from '../lib/teachingAccessApi'

function ProcessTimeline() {
  const { t } = useLocale('account')
  const steps = [
    ['1', t('teaching.stepRequest'), t('teaching.stepRequestDetail')],
    ['2', t('teaching.stepTry'), t('teaching.stepTryDetail')],
    ['3', t('teaching.stepContinue'), t('teaching.stepContinueDetail')],
  ]
  return (
    <section className="app-panel-interactive rounded-panel border border-line bg-surface p-4 shadow-panel">
      <div className="flex items-center gap-2.5">
        <span className="grid h-9 w-9 place-items-center rounded-[9px] bg-brand-soft text-brand">
          <GraduationCap size={17} strokeWidth={1.8} />
        </span>
        <div>
          <h2 className="ui-panel-title text-ink">{t('teaching.stepsHeading')}</h2>
          <p className="mt-0.5 ui-meta text-muted">{t('teaching.stepsIntro')}</p>
        </div>
      </div>

      <div className="mt-4 space-y-3">
        {steps.map(([number, title, detail], index) => (
          <div key={title} className="relative flex gap-3">
            {index < steps.length - 1 ? (
              <span className="absolute left-[14px] top-7 h-[calc(100%+2px)] w-px bg-line" aria-hidden="true" />
            ) : null}
            <span className="relative z-10 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-soft ui-meta font-semibold text-brand">
              {number}
            </span>
            <div className="min-w-0 pt-0.5">
              <p className="ui-label text-ink">{title}</p>
              <p className="mt-0.5 ui-meta text-muted">{detail}</p>
            </div>
          </div>
        ))}
      </div>

      <p className="mt-4 border-t border-line pt-3 ui-meta text-muted">
        {t('teaching.learningStays')}
      </p>
    </section>
  )
}

function RequestForm({ session, onRequested }) {
  const { t } = useLocale('account')
  const [teachingContext, setTeachingContext] = useState('')
  const [subjects, setSubjects] = useState('')
  const [studentCount, setStudentCount] = useState('')
  const [phone, setPhone] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function submit(event) {
    event.preventDefault()
    if (submitting) return
    setError('')
    setSubmitting(true)

    try {
      if (session?.authSource === 'django') {
        const access = await submitServerTeachingAccess({
          teachingContext,
          subjects,
          studentCount,
          phone,
          note: '',
        })
        onRequested(access)
        return
      }

      const result = requestTeachingAccess({
        userId: session?.userId,
        name: session?.name,
        email: session?.email,
        teachingContext,
        subjects,
        studentCount,
        phone,
        note: '',
      })

      if (!result.ok) {
        setError(result.error)
        return
      }

      onRequested(result.access)
    } catch (err) {
      setError(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="app-panel-interactive rounded-panel border border-line bg-surface p-5 shadow-panel">
      <div>
        <p className="ui-label text-brand">{t('teaching.onboarding')}</p>
        <h2 className="mt-1 ui-section-title text-ink">{t('teaching.aboutTeaching')}</h2>
        <p className="mt-1 ui-body-sm text-muted">
          {t('teaching.twoAnswers')}
        </p>
      </div>

      <form onSubmit={submit} className="mt-5 grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="ui-field-label">{t('teaching.context')}</span>
          <select
            value={teachingContext}
            onChange={(event) => setTeachingContext(event.target.value)}
            className="ui-control ui-control-md focus-ring w-full"
          >
            <option value="">{t('teaching.chooseOne')}</option>
            <option value="School / college">{t('teaching.school')}</option>
            <option value="Tuition / coaching">{t('teaching.coaching')}</option>
            <option value="Independent tutor">{t('teaching.tutor')}</option>
            <option value="Peer / study group">{t('teaching.peer')}</option>
            <option value="Other">{t('teaching.other')}</option>
          </select>
        </label>

        <label className="block">
          <span className="ui-field-label">{t('teaching.subject')}</span>
          <input
            value={subjects}
            onChange={(event) => setSubjects(event.target.value)}
            placeholder={t('teaching.subjectPlaceholder')}
            className="ui-control ui-control-md focus-ring w-full placeholder:text-muted"
          />
        </label>

        <label className="block">
          <span className="ui-field-label">{t('teaching.learners')}</span>
          <input
            value={studentCount}
            onChange={(event) => setStudentCount(event.target.value)}
            placeholder={t('teaching.optional')}
            className="ui-control ui-control-md focus-ring w-full placeholder:text-muted"
          />
        </label>

        <label className="block">
          <span className="ui-field-label">{t('teaching.contact')}</span>
          <input
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            placeholder={t('teaching.optional')}
            className="ui-control ui-control-md focus-ring w-full placeholder:text-muted"
          />
        </label>

        {error ? <p className="ui-field-error sm:col-span-2">{error}</p> : null}

        <div className="sm:col-span-2">
          <button
            type="submit"
            disabled={submitting}
            className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong disabled:cursor-wait disabled:opacity-60"
          >
            {submitting ? 'Sending request…' : 'Send teaching request'}
            <ArrowRight size={15.5} strokeWidth={2} />
          </button>
        </div>
      </form>
    </section>
  )
}

function RequestedState() {
  const { t } = useLocale('account')
  return (
    <section className="app-panel-enter rounded-panel border border-success/25 bg-surface p-5 shadow-panel">
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[11px] bg-success-soft text-success">
          <CheckCircle2 size={21} strokeWidth={1.9} />
        </span>
        <div className="min-w-0">
          <p className="ui-label text-success-strong">{t('teaching.received')}</p>
          <h2 className="mt-1 ui-section-title text-ink">{t('teaching.coordinateTrial')}</h2>
          <p className="mt-1 max-w-[620px] ui-body-sm text-muted">
            {t('teaching.requestedDescription')}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link to="/classes" className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong">
              <BookOpen size={15} strokeWidth={1.8} />
              {t('teaching.backClasses')}
            </Link>
            <Link to="/app" className="ui-control ui-control-md ui-button focus-ring bg-white text-[#42516A] hover:bg-subtle">
              {t('teaching.home')}
            </Link>
            <Link to="/support" className="ui-control ui-control-md ui-button focus-ring bg-white text-[#42516A] hover:bg-subtle">
              {t('teaching.support')}
            </Link>
          </div>
        </div>
      </div>
    </section>
  )
}

function DeclinedState() {
  const { t } = useLocale('account')
  return (
    <div className="mb-4 rounded-[12px] border border-attention/25 bg-attention-soft px-4 py-3">
      <p className="text-[12px] font-semibold text-attention-strong">{t('teaching.declined')}</p>
      <p className="mt-1 text-[12px] leading-5 text-[#6B5B2A]">
        {t('teaching.declinedDescription')}
      </p>
    </div>
  )
}

function TrialState({ access, creationAvailable, liveAvailable }) {
  const { t } = useLocale('account')
  const maxSessions = Number(access.limits?.liveSessions || 2)
  const usedSessions = Number(access.usage?.liveSessionsStarted || 0)
  const remaining = Math.max(0, maxSessions - usedSessions)

  return (
    <section className="app-panel-enter rounded-panel border border-brand/20 bg-surface p-5 shadow-panel">
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[11px] bg-brand-soft text-brand">
          <GraduationCap size={21} strokeWidth={1.9} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="ui-label text-brand">{t('teaching.trial')}</p>
          <h2 className="mt-1 ui-section-title text-ink">
            {liveAvailable ? t('teaching.trialActive') : t('teaching.trialComplete')}
          </h2>
          <p className="mt-1 ui-body-sm text-muted">
            {liveAvailable
              ? t('teaching.trialActiveDescription')
              : t('teaching.trialCompleteDescription')}
          </p>

          <span className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-line bg-[#FBFCFE] px-3 py-1.5 ui-label text-[#42516A]">
            <Clock3 size={14} strokeWidth={1.8} />
            {t(remaining === 1 ? 'teaching.remainingOne' : 'teaching.remainingMany', { remaining, max: maxSessions })}
          </span>

          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              to={creationAvailable ? '/classes/new' : '/classes?view=teaching'}
              className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong"
            >
              {creationAvailable ? <Plus size={15.5} strokeWidth={2} /> : <GraduationCap size={15.5} strokeWidth={1.8} />}
              {creationAvailable ? t('teaching.createTrial') : t('teaching.openTeaching')}
            </Link>
            <Link to="/library" className="ui-control ui-control-md ui-button focus-ring bg-white text-[#42516A] hover:bg-subtle">
              <Library size={15} strokeWidth={1.8} />
              {t('teaching.myLibrary')}
            </Link>
          </div>
        </div>
      </div>
    </section>
  )
}

function ApprovedState({ creationAvailable }) {
  const { t } = useLocale('account')
  return (
    <section className="app-panel-enter rounded-panel border border-success/25 bg-surface p-5 shadow-panel">
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[11px] bg-success-soft text-success">
          <ShieldCheck size={21} strokeWidth={1.9} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="ui-label text-success-strong">{t('teaching.active')}</p>
          <h2 className="mt-1 ui-section-title text-ink">{t('teaching.readyToTeach')}</h2>
          <p className="mt-1 ui-body-sm text-muted">
            {t('teaching.approvedDescription')}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {creationAvailable ? (
              <Link to="/classes/new" className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong">
                <Plus size={15.5} strokeWidth={2} />
                {t('teaching.createClass')}
              </Link>
            ) : (
              <Link to="/classes?view=teaching" className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong">
                <BookOpen size={15.5} strokeWidth={2} />
                {t('teaching.viewTeaching')}
              </Link>
            )}
            <Link to="/library" className="ui-control ui-control-md ui-button focus-ring bg-white text-[#42516A] hover:bg-subtle">
              <Library size={15} strokeWidth={1.8} />
              {t('teaching.myLibrary')}
            </Link>
          </div>
        </div>
      </div>
    </section>
  )
}

function TeachingAccessPage() {
  const { t } = useLocale('account')
  const session = getAuthSession()
  const userId = session?.userId || ''
  const isDjango = session?.authSource === 'django'
  const initialAccess = useMemo(() => getTeachingAccess(userId), [userId])
  const [access, setAccess] = useState(initialAccess)
  const [serverStatusError, setServerStatusError] = useState('')
  const [check, setCheck] = useState({
    userId: '', status: isDjango ? 'checking' : 'ready',
  })
  const [retryCount, setRetryCount] = useState(0)

  useEffect(() => {
    if (!isDjango) return undefined
    let active = true
    let refreshing = false
    setCheck({ userId, status: 'checking' })
    setServerStatusError('')
    async function refresh() {
      if (document.hidden || refreshing) return
      refreshing = true
      try {
        const nextAccess = await fetchServerTeachingAccess()
        if (!active) return
        setAccess(nextAccess)
        setCheck({ userId, status: 'ready' })
        setServerStatusError('')
      } catch (error) {
        if (!active) return
        setCheck({ userId, status: 'error' })
        setServerStatusError(error.message || 'Could not verify teaching eligibility.')
      } finally { refreshing = false }
    }

    void refresh()
    const timer = window.setInterval(refresh, 30000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      active = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [isDjango, userId, retryCount])

  const verified = !isDjango ||
    (check.userId === userId && check.status === 'ready' && !serverStatusError)
  const teachingEnabled = verified && hasTeachingAccess(userId) &&
    (!isDjango || Boolean(access.teachingEnabled))
  const creationAvailable = teachingEnabled && canCreateClass(userId)
  const liveAvailable = teachingEnabled && canStartTeachingSession(userId)
  const status = verified ? access.status || 'none' : 'unverified'
  const serverBadge = getTeachingAccessStatusLabel(access)
  const statusLabels = {
    'Team review pending': t('teaching.badgeReview'),
    'Verified teaching trial': t('teaching.badgeTrial'),
    'Trial ended': t('teaching.badgeTrialEnded'),
    'Teacher subscription active': t('teaching.badgeSubscription'),
    'Subscription inactive': t('teaching.badgeInactive'),
    'Teaching paused': t('teaching.badgePaused'),
    'Learning account': t('teaching.badgeLearning'),
  }

  return (
    <WorkspaceShell>
      <main className="app-page-enter ui-container-standard ui-page">
        <div className="flex flex-wrap items-center gap-2">
          <p className="ui-label text-muted">{t('teaching.pageKicker')}</p>
          <span className="inline-flex rounded-full border border-line bg-white px-2.5 py-1 ui-meta font-semibold text-[#42516A]">
            {verified ? statusLabels[serverBadge] || serverBadge : t('teaching.checkingPermissions')}
          </span>
        </div>
        <h1 className="mt-1 ui-page-title text-ink">{t('teaching.pageTitle')}</h1>
        <p className="mt-1 max-w-[620px] ui-body text-muted">
          {t('teaching.pageIntro')}
        </p>

        {!verified ? (
          <div role={check.status === 'error' ? 'alert' : 'status'} aria-busy={check.status !== 'error'}
            className="mt-4 rounded-[12px] border border-attention/25 bg-attention-soft px-4 py-3 text-[12px] font-medium text-attention-strong">
            {serverStatusError || t('teaching.checkingEligibility')}
            {check.status === 'error' ? (
              <button type="button" onClick={() => setRetryCount((count) => count + 1)}
                className="focus-ring ml-2 min-h-10 font-semibold underline">{t('teaching.retryEligibility')}</button>
            ) : null}
            <p className="mt-1 font-normal">
              {t('teaching.cachedNotAuthorization')}
            </p>
          </div>
        ) : null}

        {status === 'none' || status === 'declined' ? (
          <div className="mt-5">
            {status === 'declined' ? <DeclinedState /> : null}
            <div className="app-stagger grid gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(280px,.65fr)] lg:items-start">
              <RequestForm session={session} onRequested={(next) => {
                setAccess(next)
                if (isDjango) setCheck({ userId, status: 'ready' })
              }} />
              <ProcessTimeline />
            </div>
          </div>
        ) : null}

        {status === 'requested' ? <div className="mt-5"><RequestedState /></div> : null}

        {status === 'trial' ? (
          <div className="mt-5">
            <TrialState
              access={access}
              creationAvailable={creationAvailable}
              liveAvailable={liveAvailable && teachingEnabled}
            />
          </div>
        ) : null}

        {status === 'approved' && teachingEnabled ? <div className="mt-5"><ApprovedState creationAvailable={creationAvailable} /></div> : null}

        {status === 'suspended' || (status === 'approved' && !teachingEnabled) ? (
          <section className="app-panel-enter mt-5 rounded-panel border border-attention/25 bg-surface p-5 shadow-panel">
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-attention-soft text-attention">
                <Clock3 size={19} strokeWidth={1.9} />
              </span>
              <div>
                <h2 className="ui-panel-title text-ink">{t('teaching.paused')}</h2>
                <p className="mt-1 ui-body-sm text-muted">
                  {t('teaching.pausedDescription')}
                </p>
                <Link to="/classes" className="ui-control ui-control-md ui-button focus-ring mt-4 bg-white text-[#42516A] hover:bg-subtle">
                  <BookOpen size={15} strokeWidth={1.8} />
                  {t('teaching.backClasses')}
                </Link>
              </div>
            </div>
          </section>
        ) : null}
      </main>
    </WorkspaceShell>
  )
}

export default TeachingAccessPage
