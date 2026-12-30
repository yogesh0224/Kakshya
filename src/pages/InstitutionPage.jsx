import './WorkspaceHome.css'
import '../styles/InstitutionPage.css'
import FeedbackToast from '../components/FeedbackToast'
import { confirmAction } from '../lib/feedback.js'
import { classroomDestination } from '../lib/institutionSection'
import { announceInstitutionRequestChange } from '../lib/institutionNavigation'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useBlocker, useSearchParams } from 'react-router-dom'
import { ArrowRight, BookOpen, ClipboardCopy, Loader2, Plus, RefreshCw, UsersRound, X, ChevronRight, UserPlus, Mail, LayoutDashboard, Search, MonitorUp } from 'lucide-react'
import SectionPlanner from '../components/SectionPlanner'
import { CalendarDays, GraduationCap, TableProperties } from 'lucide-react'
import AcademicsWorkspace from '../components/AcademicsWorkspace'
import WorkspaceShell from '../components/WorkspaceShell'
import InstitutionAccessRequestPanel from '../components/InstitutionAccessRequestPanel'
import InstitutionClassroomAccess from '../components/InstitutionClassroomAccess'
import InstitutionLeadershipPanel from '../components/InstitutionLeadershipPanel'
import InstitutionFirstClassGuide from '../components/InstitutionFirstClassGuide'
import { firstClassSetup } from '../lib/institutionFirstClass'
import {
  listInstitutions, createInstitution, getInstitutionOverview,
  createInstitutionAccount, createInstitutionClass, assignInstitutionMember,
  deactivateInstitutionAccount, unassignInstitutionMember,
  inviteExistingInstitutionAccount, answerInstitutionInvitation,
} from '../lib/institutionApi'
import { hydrateAuthentication } from '../lib/authenticateApi'
import { getAuthSession } from '../lib/localAuth'
import { refreshClassroomDirectory } from '../lib/classroomStartup'
import { institutionStartTab, canAppointAcademicCoordinator } from '../lib/institutionLeadership'
import { createInstitutionRequestScope, institutionAccessRequiresRecheck } from '../lib/institutionRequestScope'
import { shouldBlockInstitutionHistory } from '../lib/institutionHistoryGuard'
import { peopleDirectory, memberRoleLabel } from '../lib/institutionPeople'
import { classDirectory, paginate, assignmentCandidates, canUnassignPerson, confirmedTeacherId } from '../lib/institutionClasses'

const field = 'focus-ring h-11 w-full min-w-0 rounded-[8px] border border-line bg-white px-3 text-[13px] text-ink placeholder:text-muted'
const primary = 'focus-ring inline-flex min-h-11 items-center justify-center gap-2 rounded-[8px] bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-strong disabled:cursor-not-allowed disabled:opacity-50'
const secondary = 'focus-ring inline-flex min-h-11 items-center justify-center gap-2 rounded-[8px] border border-line bg-white px-3 text-sm font-semibold text-ink hover:bg-subtle disabled:opacity-50'

function formatDate(value) {
  if (!value) return 'Date unavailable'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Date unavailable' :
    date.toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

function FormField({ label, children }) {
  return <label className="block min-w-0 space-y-1.5 text-[12px] font-semibold text-[#526077]">
    <span>{label}</span>
    {children}
  </label>
}

export default function InstitutionPage() {
  // A changed verified identity must not inherit any institution state or credentials.
  const accountId = getAuthSession()?.userId || ''
  return <InstitutionWorkspace key={accountId} accountId={accountId}/>
}

function InstitutionWorkspace({ accountId }) {
  const [list, setList] = useState(null)
  const [searchParams, setSearchParams] = useSearchParams()
  // Institution administration never accepts ordinary teacher memberships.
  // Assigned teachers use their own named workspace instead.
  const organizations = (list?.institutions || []).filter((item) =>
    ['owner', 'coordinator', 'manager'].includes(item.role))
  const requestedOrg = searchParams.get('org')
  const selectedOrganization = requestedOrg ? organizations.find((item) => item.id === requestedOrg) : organizations[0]
  const selectedId = selectedOrganization?.id || ''
  // Coordinators open today's actual classroom operations rather than
  // repeating a principal's oversight dashboard.
  const defaultTab = institutionStartTab(selectedOrganization?.role)
  const [sectionKey, setSectionKey] = useState('')
  const activeTab = ['students','allocation','routine','overview', 'people', 'classes', 'academics', 'classroom'].includes(searchParams.get('tab'))
    ? searchParams.get('tab') : defaultTab
  const [modal, setModal] = useState(null)
  const dialogRef = useRef(null)
  const dialogOpenerRef = useRef(null)
  const headingRef = useRef(null)
  const [copyStatus, setCopyStatus] = useState('')
  const [personQuery, setPersonQuery] = useState('')
  const [personRole, setPersonRole] = useState('all')
  const [personStatus, setPersonStatus] = useState('all')
  const [personPage, setPersonPage] = useState(1)
  const [memberAction, setMemberAction] = useState('')
  const [selectedClassId, setSelectedClassId] = useState('')
  const [classQuery, setClassQuery] = useState('')
  const [classPage, setClassPage] = useState(1)
  const [rosterQuery, setRosterQuery] = useState('')
  const [rosterRole, setRosterRole] = useState('teacher')
  const [rosterPage, setRosterPage] = useState(1)
  const [assignQuery, setAssignQuery] = useState('')
  const [assignRole, setAssignRole] = useState('teacher')
  const [openClassroomSetup, setOpenClassroomSetup] = useState(false)
  const classroomExitGuardRef = useRef(null)
  const registerClassroomExitGuard = useCallback((guard) => {
    classroomExitGuardRef.current = guard
  }, [])
  const [overviewRecord, setOverview] = useState(null)
  const overview = overviewRecord?.id === selectedId ? overviewRecord : null
  const scopeRef = useRef(null)
  const [refreshing, setRefreshing] = useState(false)
  const [refreshError, setRefreshError] = useState('')
  const [dialogError, setDialogError] = useState('')
  const [loading, setLoading] = useState(true)
  const unavailableOrganization = Boolean(list && !loading && requestedOrg && !selectedOrganization)
  const [listRetryAttempt, setListRetryAttempt] = useState(0)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  // A completed assignment belongs to Classes, including on history navigation.
  useLayoutEffect(() => { setNotice('') }, [activeTab])
  const [issued, setIssued] = useState(null)
  const [newOrg, setNewOrg] = useState('')
  const [account, setAccount] = useState({ name: '', email: '', role: 'teacher' })
  const [invite, setInvite] = useState({ email: '', role: 'teacher' })
  const [delegatingCoordinator, setDelegatingCoordinator] = useState(false)
  const [classDraft, setClassDraft] = useState({ name: '', subject: '' })
  const [assignment, setAssignment] = useState({ classId: '', membershipId: '' })

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    listInstitutions().then((result) => {
      if (!active) return
      setLoading(false)
      if (!result.ok) { setError(result.error); return }
      setList(result.data)
    })
    return () => { active = false }
  }, [listRetryAttempt])

  useLayoutEffect(() => {
    const scope = createInstitutionRequestScope(accountId, selectedId)
    scopeRef.current = scope
    setOverview(null)
    setIssued(null)
    setModal(null)
    setWorking(false)
    setRefreshing(false)
    setRefreshError('')
    setDialogError('')
    setNotice('')
    setError('')
    setSelectedClassId(''); setClassQuery(''); setClassPage(1); setRosterQuery(''); setRosterRole('teacher'); setRosterPage(1); setAssignQuery(''); setAssignRole('teacher')
    setPersonQuery(''); setPersonRole('all'); setPersonStatus('all'); setPersonPage(1); setMemberAction('')
    setOpenClassroomSetup(false)
    setAccount({ name: '', email: '', role: 'teacher' })
    setInvite({ email: '', role: 'teacher' })
    setClassDraft({ name: '', subject: '' })
    setAssignment({ classId: '', membershipId: '' })
    setDelegatingCoordinator(false)
    return () => { scope.invalidate(); scopeRef.current = null }
  }, [accountId, selectedId])

  const isCurrent = (scope) => Boolean(scope && scopeRef.current === scope
    && scope.isActive(getAuthSession()?.userId || '', scope.orgId))

  useEffect(() => {
    if (selectedId) void refresh(selectedId)
  }, [selectedId])

  async function refresh(id = selectedId) {
    const scope = scopeRef.current
    if (!id || !isCurrent(scope) || scope.orgId !== id) return false
    const ticket = scope.beginRead()
    setRefreshing(true)
    setRefreshError('')
    const result = await getInstitutionOverview(id)
    if (!isCurrent(scope) || !scope.isLatestRead(ticket)) return false
    setRefreshing(false)
    if (result.ok && result.data?.id === id) {
      setOverview(result.data)
      return true
    }
    // Do not continue presenting records if the server withdrew access.
    if (institutionAccessRequiresRecheck(result.status)) {
      setOverview(null); setIssued(null); setModal(null)
    }
    setRefreshError(result.error || 'Institution records could not be verified. Please retry.')
    return false
  }

  async function run(action, success, onSuccess) {
    const scope = scopeRef.current
    if (!isCurrent(scope) || !overview || refreshing || refreshError || !scope.beginWrite()) return false
    setWorking(true)
    setError('')
    setDialogError('')
    setNotice('')
    try {
      const result = await action()
      if (!isCurrent(scope)) return false
      if (!result.ok) {
        const message = result.error || 'The change could not be saved. Please retry.'
        if (institutionAccessRequiresRecheck(result.status)) {
          // A rejected mutation may mean revoked staff access, a changed role,
          // or a missing child record. Hide old records and secrets until the
          // authoritative overview succeeds; never automatically retry a write.
          setOverview(null); setIssued(null); setModal(null)
          await refresh(scope.orgId)
          if (isCurrent(scope)) setError(message)
          return false
        }
        if (modal) setDialogError(message)
        else setError(message)
        return false
      }
      // Commit UI success only in the originating scope. A failed subsequent
      // GET must not turn a successful write into a retryable form submission.
      onSuccess?.(result.data)
      if (success) setNotice(success)
      await refresh(scope.orgId)
      return isCurrent(scope)
    } finally {
      scope.endWrite()
      if (isCurrent(scope)) setWorking(false)
    }
  }

  async function addOrganization(event) {
    event.preventDefault()
    const scope = scopeRef.current
    if (!isCurrent(scope) || !scope.beginWrite()) return
    setWorking(true)
    setError('')
    try {
      const result = await createInstitution(newOrg)
      if (!isCurrent(scope)) return
      if (!result.ok) { setError(result.error); return }
      setList((current) => ({
        ...current, institutions: [...(current?.institutions || []), result.data],
      }))
      setNewOrg('')
      setSearchParams({ org: result.data.id, tab: 'overview' })
      setNotice('Institution created.')
    } finally {
      scope.endWrite()
      if (isCurrent(scope)) setWorking(false)
    }
  }

  async function addAccount(event) {
    event.preventDefault()
    setIssued(null)
    await run(() => createInstitutionAccount(selectedId, account),
      'Account created. Give the one-time credentials to this person securely.', (created) => {
        setIssued({ name: created.name, login: created.login, password: created.temporary_password })
        setAccount({ name: '', email: '', role: 'teacher' })
        setModal('credentials')
      })
  }

  async function inviteAccount(event) {
    event.preventDefault()
    await run(
      () => inviteExistingInstitutionAccount(selectedId, invite),
      'Invitation is waiting in the person’s Kakshya Institutions workspace.',
      () => {
        setInvite({ email: '', role: 'teacher' })
        setModal(null)
        setDelegatingCoordinator(false)
      },
    )
  }

  async function respondToInvite(id, action) {
    const scope = scopeRef.current
    if (!isCurrent(scope) || !scope.beginWrite()) return
    setWorking(true)
    setError('')
    setNotice('')
    try {
      const result = await answerInstitutionInvitation(id, action)
      if (!isCurrent(scope)) return
      if (!result.ok) {
        if (result.status === 404) {
          // Reissued/removed invitations cannot be answered using old IDs.
          // Never auto-submit acceptance of the newly listed role.
          setList(current => current ? {
            ...current, invitations: (current.invitations || []).filter(item => item.id !== id),
          } : current)
          const updated = await listInstitutions()
          if (!isCurrent(scope)) return
          if (updated.ok) {
            setList(updated.data)
            setError('This invitation changed or is no longer available. Review any current invitation before responding.')
          } else {
            setError('Invitation updated. Could not refresh institutions; retry to see the current list.')
          }
          return
        }
        setError(result.error)
        return
      }
      // Remove a resolved invitation even if reloading the list fails.
      setList((current) => current ? {
        ...current, invitations: (current.invitations || []).filter((item) => item.id !== id),
      } : current)
      const updated = await listInstitutions()
      if (!isCurrent(scope)) return
      if (action === 'accept') {
        await hydrateAuthentication()
        if (!isCurrent(scope)) return
        void refreshClassroomDirectory()
      }
      if (updated.ok) setList(updated.data)
      else setError('Invitation updated. Could not refresh institutions; retry to see the current list.')
      announceInstitutionRequestChange()
      setNotice(action === 'accept' ? 'Invitation accepted. Your existing Kakshya account is now linked.' : 'Invitation declined.')
    } finally {
      scope.endWrite()
      if (isCurrent(scope)) setWorking(false)
    }
  }

  async function addClass(event) {
    event.preventDefault()
    await run(() => createInstitutionClass(selectedId, classDraft), 'Class created. Assign a teacher to begin.', (created) => {
      setClassDraft({ name: '', subject: '' })
      setSelectedClassId(created.id); setClassQuery(''); setClassPage(1); setRosterQuery(''); setRosterRole('teacher'); setRosterPage(1)
      setModal(null)
    })
  }

  async function addAssignment(event) {
    event.preventDefault()
    if (peopleWritesDisabled || !selectedClass || assignment.classId !== selectedClass.id || selectedClass.status !== 'active' || !candidates.verified || !peopleToAssign.some(person => person.membership_id === assignment.membershipId && person.assignment_eligibility.role === assignRole)) {
      setDialogError('Choose a currently eligible member for this class. Refresh records if needed.'); return
    }
    await run(() => assignInstitutionMember(
      selectedId, assignment.classId, assignment.membershipId,
    ), 'Class assignment saved.', (receipt) => {
      if (assignment.onAssigned) {
        const teacherId = confirmedTeacherId(receipt, assignment, peopleToAssign)
        if (teacherId) assignment.onAssigned(teacherId)
        else setError('Check the refreshed class roster before choosing the teacher again.')
      }
      setAssignment({ classId: '', membershipId: '' })
      setModal(null)
    })
  }

  async function unassignMember(classId, user) {
    const person = members.find((item) => item.id === user.id)
    if (peopleWritesDisabled || selectedClass?.id !== classId || !canUnassignPerson(user, person, selectedClass, overview?.role)) return
    if (!await confirmAction('Remove ' + person.name + ' from this class? Their institution account will remain active.')) return
    await run(() => unassignInstitutionMember(selectedId, classId, person.membership_id),
      'Class assignment removed.')
  }

  async function removeMember(member) {
    if (working || refreshing || refreshError || member.active !== true) return
    if (!await confirmAction('Remove ' + member.name + ' from this institution? Their access to its classes will be paused. This does not delete their Kakshya account.')) return
    setMemberAction('')
    await run(() => deactivateInstitutionAccount(selectedId, member.membership_id),
      'Institution access removed.', () => setIssued(null))
  }

  const members = overview?.members || []
  const classes = overview?.classes || []
  const lessons = overview?.lessons || []
  const activeSessions = overview?.active_sessions || []
  const showClassDirectory = classes.length > 1 || Boolean(classQuery) || (classes.length === 1 && selectedClassId && selectedClassId !== classes[0].id)
  const classList = classDirectory(classes, classQuery, classPage)
  const selectedClass = classes.find((item) => item.id === selectedClassId) || (!selectedClassId ? classes[0] : null) || null
  const candidates = assignmentCandidates(members, selectedClass)
  const peopleToAssign = candidates.eligible
  const matchingCandidates = peopleToAssign.filter(person => person.assignment_eligibility.role === assignRole
    && [person.name,person.email,person.username].some(value => String(value || '').toLowerCase().includes(assignQuery.trim().toLowerCase())))
  const rosterRows = selectedClass ? (rosterRole === 'review' ? selectedClass.assignment_review || []
    : rosterRole === 'teacher' ? selectedClass.teachers : selectedClass.students || []) : []
  const roster = paginate(rosterRows.filter(person => [person.name,person.email,person.username].some(value => String(value || '').toLowerCase().includes(rosterQuery.trim().toLowerCase())))
    .sort((a,b) => String(a.name).localeCompare(String(b.name))), rosterPage)
  const directory = peopleDirectory(members, { query: personQuery, role: personRole, status: personStatus, page: personPage })
  const peopleWritesDisabled = working || refreshing || Boolean(refreshError)
  function resetPeopleFilters() {
    setPersonQuery(''); setPersonRole('all'); setPersonStatus('all'); setPersonPage(1); setMemberAction('')
  }
  const canCreate = Boolean(list?.can_create)
  const isPlatformStaff = Boolean(getAuthSession()?.isStaff)

  const canLeaveInstitution = async () => {
    if (working || scopeRef.current?.writePending()) return false
    if (modal === 'credentials') return false
    return await classroomExitGuardRef.current?.() !== false
  }

  // POP is intercepted before a URL-driven tab, date or institution can
  // unmount its editor. Explicit links/buttons retain their existing guards.
  // A revoked identity must never be held on a private route by this guard.
  const historyBlocker = useBlocker(useCallback((transition) =>
    getAuthSession()?.userId === accountId && shouldBlockInstitutionHistory(
      transition, working || scopeRef.current?.writePending() || modal === 'credentials'
        || classroomExitGuardRef.current?.needsConfirmation?.(),
    ), [accountId, working, modal]))
  useEffect(() => {
    if (historyBlocker.state !== 'blocked') return
    let current = true
    Promise.resolve().then(async () => {
      if (!current) return
      const allowed = await canLeaveInstitution()
      if (!current) return
      if (allowed) historyBlocker.proceed()
      else {
        historyBlocker.reset()
        if (modal === 'credentials') setCopyStatus('Select Done after saving or sharing the credentials securely.')
      }
    })
    return () => { current = false }
  }, [historyBlocker])

  const dialogOpen = Boolean(modal)
  useLayoutEffect(() => {
    if (!dialogOpen) return undefined
    const dialog = dialogRef.current
    if (!dialog) return undefined
    const previousOverflow = document.body.style.overflow
    dialog.showModal()
    document.body.style.overflow = 'hidden'
    return () => {
      if (dialog.open) dialog.close()
      document.body.style.overflow = previousOverflow
      const opener = dialogOpenerRef.current
      if (opener?.isConnected && !opener.disabled) opener.focus()
      else headingRef.current?.focus()
      dialogOpenerRef.current = null
    }
  }, [dialogOpen])

  useLayoutEffect(() => {
    if (!modal) return
    setCopyStatus('')
    const dialog = dialogRef.current
    const target = modal === 'credentials' ? dialog?.querySelector('[data-credential-done]')
      : dialog?.querySelector('input:not([disabled]), select:not([disabled])')
    ;(target || dialog)?.focus()
  }, [modal])

  useEffect(() => {
    if (!working && modal !== 'credentials') return undefined
    const warn = (event) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [working, modal])

  async function copyCredentials() {
    if (!issued) return
    const scope = scopeRef.current
    const dialog = dialogRef.current
    try {
      await navigator.clipboard.writeText(issued.rows ? issued.rows.map(r => r.login+'\t'+r.password).join('\n') : issued.login + '\n' + issued.password)
      if (isCurrent(scope) && dialogRef.current === dialog && dialog?.open) setCopyStatus('Credentials copied. Share them securely.')
    } catch {
      if (isCurrent(scope) && dialogRef.current === dialog && dialog?.open) setCopyStatus('Could not copy. Select and copy the credentials manually.')
    }
  }

  async function showTab(next, setup = false) {
    if (next === activeTab || !await canLeaveInstitution()) return
    setOpenClassroomSetup(setup)
    setModal(null)
    setError('')
    setSearchParams((previous) => {
      const params = new URLSearchParams(previous)
      params.set('tab', next)
      if (next !== 'classroom') {
        params.delete('ttView'); params.delete('ttDate')
        params.delete('ttClass'); params.delete('section')
      }
      if (selectedId) params.set('org', selectedId)
      return params
    })
  }

  async function showOrganization(id) {
    if (id === selectedId || !await canLeaveInstitution()) return
    setModal(null)
    setSearchParams({
      org: id,
      tab: institutionStartTab(organizations.find((item) => item.id === id)?.role),
    })
  }

  function inviteAcademicCoordinator() {
    if (working || refreshing || scopeRef.current?.writePending() || refreshError) return
    if (!canAppointAcademicCoordinator(overview?.role)) return
    openModal('invite-person')
    setInvite({ email: '', role: 'coordinator' })
    setDelegatingCoordinator(true)
  }

  function openModal(kind) {
    if (working || refreshing || scopeRef.current?.writePending() || refreshError) return
    if (!modal) dialogOpenerRef.current = document.activeElement
    setDialogError('')
    setError('')
    setDelegatingCoordinator(false)
    setModal(kind)
  }

  function closeModal() {
    if (working || scopeRef.current?.writePending()) return
    setDialogError('')
    setModal(null)
    setAssignment({ classId: '', membershipId: '' })
    setIssued(null)
    setDelegatingCoordinator(false)
  }

  async function openTimetable(id) {
    if (!await canLeaveInstitution() || peopleWritesDisabled) return
    chooseClass(id)
    setOpenClassroomSetup(false)
    const next = classroomDestination(searchParams, 'schedule', id)
    next.set('org', selectedId)
    setSearchParams(next)
  }

  function chooseClass(id) {
    setSelectedClassId(id); setRosterQuery(''); setRosterRole('teacher'); setRosterPage(1)
  }

  function openAssign(classId, role = 'teacher', membershipId = '', onAssigned = null) {
    if (working || refreshing || scopeRef.current?.writePending() || refreshError) return
    if (!modal) dialogOpenerRef.current = document.activeElement
    setDialogError('')
    setError('')
    setSelectedClassId(classId)
    setAssignRole(role); setAssignQuery('')
    setAssignment({ classId, membershipId, onAssigned })
    setModal('assign-person')
  }

  return (
    <WorkspaceShell label="Institutions" mode="study" managedCount={organizations.length} hideClassShortcuts onBeforeNavigate={canLeaveInstitution}>
      <div className="institution-page app-page-enter ui-container-standard ui-page pb-14">
        {(!list || loading || organizations.length > 0) ? (
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h1 ref={headingRef} tabIndex={-1} className="ui-page-title break-words text-ink">
              {overview?.name || selectedOrganization?.name || 'Institutions'}
            </h1>
            {selectedOrganization && <p className="mt-1 text-[13px] text-muted">
              {selectedOrganization.role === 'owner' ? 'Institution owner' : selectedOrganization.role === 'coordinator' ? 'Academic coordinator' : 'Institution manager'}
            </p>}
          </div>
          <div className={'flex items-end gap-2 ' + (organizations.length > 1 ? 'w-full sm:w-auto' : '')}>
            {organizations.length > 1 ? (
              <div className="w-full min-w-0 sm:w-[280px]">
                <FormField label="Institution">
                  <select aria-label="Select institution" disabled={working || modal === 'credentials'} className={field} value={selectedId} onChange={(e) => showOrganization(e.target.value)}>
                    {organizations.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.role}</option>)}
                  </select>
                </FormField>
              </div>
            ) : null}
            {selectedId && !refreshError && <button type="button" aria-label="Refresh institution records"
              title="Refresh institution records" className="ui-icon-button focus-ring rounded-control border border-line bg-white text-muted hover:text-brand"
              onClick={() => refresh()} disabled={working || refreshing}>
              <RefreshCw size={16} className={refreshing ? 'animate-spin' : ''} aria-hidden="true"/>
            </button>}
          </div>
        </header>
        ) : null}

        {selectedOrganization ? (
              <nav className="institution-tabs mt-4 flex overflow-x-auto border-b border-line sm:gap-1" aria-label="Institution sections">
              {[
                { id: 'overview', text: 'Overview', icon: LayoutDashboard },
                { id: 'people', text: 'People', icon: UsersRound },
                { id: 'academics', text: 'Academics', icon: BookOpen },
                { id: 'students', text: 'Students', icon: GraduationCap },
                { id: 'allocation', text: 'Teaching allocation', icon: TableProperties },
                { id: 'routine', text: 'Routine', icon: CalendarDays },
                { id: 'classroom', text: 'Classrooms', icon: MonitorUp },
              ].map(({ id, text, icon: Icon }) => (
                <button key={id} type="button" onClick={() => showTab(id)} disabled={working || modal === 'credentials'} aria-current={(activeTab === 'classes' ? 'academics' : activeTab) === id ? 'page' : undefined}
                  className={'focus-ring flex min-h-11 shrink-0 whitespace-nowrap flex-col items-center justify-center gap-1 border-b-2 px-2 py-2 text-xs font-semibold sm:flex-row sm:gap-2 sm:px-3 sm:text-[14px] ' +
                    ((activeTab === 'classes' ? 'academics' : activeTab) === id ? 'border-brand text-brand' : 'border-transparent text-muted hover:text-ink')}>
                  <Icon className="hidden sm:block" size={16} aria-hidden="true"/>{text}
                </button>
              ))}
              </nav>
            ) : null}

        {error ? <div role="alert" className="mt-4 rounded-[10px] border border-danger/30 bg-danger-soft p-3 text-[12px] text-danger">
          <p>{error}</p>
          {(!list && !loading || list && !loading && error.startsWith('Invitation updated.')) && <button type="button" className={secondary + ' mt-3'}
            onClick={() => setListRetryAttempt((attempt) => attempt + 1)}>
            <RefreshCw size={15}/> Retry loading institutions
          </button>}
        </div> : null}
        {refreshError ? <div role="alert" className="mt-4 rounded-[10px] border border-danger/30 bg-danger-soft p-3 text-[13px] text-danger-strong">
          <p>{refreshError}</p>
          {overview ? <p className="mt-1">Showing last loaded records. Refresh before changing people or classes.</p> : null}
          <button type="button" className={secondary + ' mt-2'} disabled={working || refreshing}
            onClick={() => refresh()}>Retry institution records</button>
        </div> : null}
        <FeedbackToast message={notice} onDismiss={() => setNotice('')} />
        {loading ? <p role="status" className="mt-6 text-[13px] text-muted"><Loader2 size={16} className="mr-2 inline animate-spin"/> Loading your institutions…</p> : null}

        {unavailableOrganization ? <section role="alert" className="mt-5 rounded-xl border border-line bg-white p-5">
          <h2 className="text-[17px] font-semibold text-ink">Institution unavailable</h2>
          <p className="mt-2 text-[13px] text-muted">This link does not match an institution you can manage. Return to your institutions to continue.</p>
          <button type="button" className={primary + ' mt-4'} onClick={() => setSearchParams({})}>View my institutions</button>
        </section> : null}

        {!loading && list && !unavailableOrganization ? (
          <>
            {(list.invitations || []).length ? (
              <section aria-label="Pending institution invitations" className="mt-5 rounded-xl border border-brand/25 bg-white p-4">
                <h2 className="text-[15px] font-semibold text-ink">You're invited to an institution</h2>
                <p className="mt-1 text-[12px] text-muted">Your existing personal classes stay separate.</p>
                <div className="mt-3 divide-y divide-line">
                  {list.invitations.map((invitation) => <div key={invitation.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <span className="text-[13px] font-medium">{invitation.institution_name} · {invitation.role}</span>
                    <div className="flex gap-2">
                      <button type="button" className={secondary} disabled={working} onClick={() => respondToInvite(invitation.id, 'decline')}>Decline</button>
                      <button type="button" className={primary} disabled={working} onClick={() => respondToInvite(invitation.id, 'accept')}>Accept</button>
                    </div>
                  </div>)}
                </div>
              </section>
            ) : null}

            {!organizations.length && isPlatformStaff ? (
              <section aria-labelledby="institution-staff-heading"
                className="w-full max-w-[720px] rounded-2xl border border-line bg-white p-6 shadow-panel sm:p-7">
                <p className="text-[12px] font-semibold text-brand">Kakshya administration</p>
                <h1 id="institution-staff-heading" className="mt-2 text-[24px] font-semibold tracking-tight text-ink">
                  Institution applications
                </h1>
                <p className="mt-2 max-w-[520px] text-[13px] leading-6 text-muted">
                  You're signed in as a Kakshya administrator. Schools request access using their
                  own verified accounts. Review their requests in the Admin Console rather than
                  applying on their behalf here.
                </p>
                <Link to="/staff-console-9f3c2a71/subscriptions"
                  className="focus-ring mt-5 inline-flex min-h-11 items-center gap-2 rounded-lg bg-brand px-5 text-[13px] font-semibold text-white hover:bg-brand-strong">
                  Review school applications <ArrowRight size={16}/>
                </Link>
              </section>
            ) : !organizations.length ? (
              <InstitutionAccessRequestPanel onApproved={() => setListRetryAttempt((attempt) => attempt + 1)} />
            ) : null}

            {!organizations.length && canCreate && !isPlatformStaff ? (
              <details className="group mx-auto mt-3 max-w-[820px] pt-2">
                <summary className="focus-ring flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-lg px-2 text-[12px] font-medium text-muted hover:bg-white hover:text-ink [&::-webkit-details-marker]:hidden">
                  Already authorized to create an independent teaching workspace?
                  <ChevronRight size={15} className="ml-auto shrink-0 transition-transform group-open:rotate-90"/>
                </summary>
                <div className="mt-3 rounded-xl border border-line bg-white p-4">
                  <p className="text-[12px] leading-5 text-muted">
                    This separate, older option is for accounts with independent workspace
                    creation enabled. It is not a school application and does not grant institutional access.
                  </p>
                  <form className="mt-4 flex flex-wrap items-end gap-2" onSubmit={addOrganization}>
                    <div className="min-w-[190px] flex-1">
                      <FormField label="Personal workspace name">
                        <input className={field} required minLength={2} maxLength={180}
                          placeholder="e.g. My teaching workspace"
                          value={newOrg} onChange={(e) => setNewOrg(e.target.value)}/>
                      </FormField>
                    </div>
                    <button type="submit" disabled={working} className={primary}>
                      <Plus size={15}/> Create personal workspace
                    </button>
                  </form>
                </div>
              </details>
            ) : null}

          </>
        ) : null}

        {selectedId && !overview && !error && !refreshError ? <p role="status" className="mt-5 text-[13px] text-muted">Loading institution records…</p> : null}

        {overview ? (
          <>
            {activeTab === 'overview' ? (
              <section className="institution-section" aria-label="Institution overview">
                <InstitutionLeadershipPanel
                  setupGuide={
                    <InstitutionFirstClassGuide overview={overview} disabled={peopleWritesDisabled}
                      onOpenPeople={() => showTab('people')} onOpenClasses={(id) => { if (id) chooseClass(id); showTab('classes') }}
                      onCreateClass={() => openModal('create-class')}/>
                  }
                  role={overview.role}
                  members={members}
                  pendingInvitations={overview.pending_coordinator_invitations || []}
                  planRecord={overview.owner_plan_record}
                  classCount={classes.length} classes={classes}
                  onRoster={(id) => { chooseClass(id); showTab('classes') }}
                  onTimetable={openTimetable}
                  actionsDisabled={peopleWritesDisabled}
                  onInviteCoordinator={inviteAcademicCoordinator}
                  onOpenPeople={() => showTab('people')}
                  onOpenClasses={() => showTab('classes')}
                  onOpenClassrooms={() => showTab('classroom')}
                />

                {activeSessions.length ? (
                  <section className="mt-5 rounded-xl border border-line bg-white p-4 sm:p-5" aria-label="Classes currently in progress">
                    <h2 className="ui-section-title text-ink">Teaching now</h2>
                    <div className="mt-3 divide-y divide-line">
                      {activeSessions.map((item) => (
                        <div key={item.id} className="flex flex-wrap justify-between gap-2 py-3 text-sm">
                          <b>{item.class_name} · {item.subject}</b>
                          <span className="text-muted">{item.teacher.name} · {formatDate(item.started_at)}</span>
                        </div>
                      ))}
                    </div>
                  </section>
                ) : null}

                {lessons.length ? (
                <section className="mt-5 overflow-hidden rounded-xl border border-line bg-white" aria-labelledby="org-lessons-heading">
                  <div className="border-b border-line px-4 py-4 sm:px-5">
                    <h2 id="org-lessons-heading" className="ui-section-title text-ink">Actual teaching activity</h2>
                  </div>
                  <div className="divide-y divide-line">
                    {lessons.map((item) => (
                      <Link key={item.id} to={'/institutions/' + selectedId + '/memories/' + item.id + '/read'}
                        aria-label={'View full Class Memory: ' + item.title}
                        className="focus-ring flex items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-subtle sm:px-5">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-ink">{item.title}</p>
                          <p className="mt-1 truncate text-[13px] text-muted">{item.class_name} · {item.subject} · {item.teacher.name}</p>
                          <p className="mt-1 break-words text-[13px] text-muted">{formatDate(item.ended_at)} · {item.moment_count} {item.moment_count === 1 ? 'moment' : 'moments'}
                            {item.materials.length ? ' · ' + item.materials.map((m) => m.name).join(', ') : ''}
                          </p>
                        </div>
                        <ArrowRight size={17} className="shrink-0 text-brand"/>
                      </Link>
                    ))}
                  </div>
                </section>
                ) : null}

              </section>
            ) : null}

            {activeTab === 'people' ? (
              <section className="mt-5 space-y-4 institution-section" aria-labelledby="org-members-heading">
                <header className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h2 id="org-members-heading" className="ui-section-title text-ink">People</h2>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button className={primary} type="button" disabled={peopleWritesDisabled} onClick={() => openModal('create-person')}><UserPlus size={15}/> Create account</button>
                    <button className={secondary} type="button" disabled={peopleWritesDisabled} onClick={() => openModal('invite-person')}><Mail size={15}/> Invite existing account</button>
                  </div>
                </header>
                <section className="overflow-hidden rounded-xl border border-line bg-white" aria-label="Institution member directory">
                  <div className="institution-filters border-b border-line p-4">
                    <div className="institution-segments" role="group" aria-label="Filter by institution role">
                      {[['all','All people'],['teacher','Teachers'],['student','Students'],['leadership','Leadership']].map(([id,label]) =>
                        <button key={id} type="button" aria-pressed={personRole === id}
                          onClick={() => { setPersonRole(id); setPersonPage(1); setMemberAction('') }}
                          className="focus-ring">
                          {label} ({directory.counts[id]})
                        </button>)}
                    </div>
                    <div className="institution-search-tools">
                      <label className="institution-search">
                        <span className="sr-only">Search members</span>
                        <Search aria-hidden="true" size={16} className="text-muted"/>
                        <input className="text-sm text-ink placeholder:text-muted" type="search" placeholder="Search people" value={personQuery}
                          onChange={(event) => { setPersonQuery(event.target.value); setPersonPage(1); setMemberAction('') }}/>
                      </label>
                      {(directory.counts.inactive > 0 || personStatus !== 'all') && <label className="min-w-0 max-sm:w-full"><span className="sr-only">Account status</span>
                        <select className={field} value={personStatus} onChange={(event) => { setPersonStatus(event.target.value); setPersonPage(1); setMemberAction('') }}>
                          <option value="all">All account statuses</option><option value="active">Active account</option><option value="inactive">Inactive account ({directory.counts.inactive})</option>
                        </select>
                      </label>}
                    </div>
                    {directory.counts.inactive > 0 && <p className="text-[13px] text-muted">Inactive accounts require administrator review.</p>}
                  </div>
                  {directory.rows.length ? <div className="divide-y divide-line">
                    {directory.rows.map((person) => (
                      <article key={person.membership_id} className="px-4 py-3.5 sm:px-5">
                        <div className="institution-member flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                          <div className="flex min-w-0 flex-1 items-center gap-3 max-sm:basis-full">
                            <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-subtle text-sm font-semibold text-muted">
                              {String(person.name || '?').trim().slice(0,1).toUpperCase()}
                            </span>
                            <div className="institution-person">
                              <p className="break-words text-[14px] font-semibold text-ink">{person.name}</p>
                              <p className="break-all text-[13px] text-muted">{person.email || person.username || 'No email'}</p>
                              <p className="institution-status text-[13px] text-muted"><span className="font-medium text-ink">{memberRoleLabel(person.role)}</span> · {person.is_active === false ? 'Inactive account' : person.is_active === true ? 'Active account' : 'Account status unknown'}</p>
                            </div>
                          </div>
                          {person.role !== 'owner' && (person.role !== 'coordinator' || overview.role === 'owner') ? (
                            <button type="button" disabled={peopleWritesDisabled} aria-expanded={memberAction === person.membership_id}
                              aria-label={'Manage access for ' + person.name} onClick={() => setMemberAction(memberAction === person.membership_id ? '' : person.membership_id)}
                              className="focus-ring min-h-11 rounded-lg px-2 text-[13px] font-semibold text-brand hover:bg-brand-soft max-sm:ml-10">Manage access</button>
                          ) : null}
                        </div>
                        {memberAction === person.membership_id && person.role !== 'owner' && (person.role !== 'coordinator' || overview.role === 'owner') && <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-subtle p-3">
                          <p className="min-w-0 flex-1 text-[12px] text-muted">Remove membership and pause access to this institution’s classes. Their personal Kakshya account remains.</p>
                          <button type="button" disabled={peopleWritesDisabled} onClick={() => removeMember(person)}
                            className="focus-ring min-h-10 rounded-md px-3 text-[12px] font-semibold text-danger hover:bg-danger-soft">Remove access</button>
                        </div>}
                      </article>
                    ))}
                  </div> : <div className="p-6 text-center">
                    <h3 className="font-semibold text-ink">{directory.counts.all ? 'No people match your filters' : 'No active institution members'}</h3>
                    <p className="mt-1 text-[12px] text-muted">{directory.counts.all ? 'Try a different name, role or account status.' : 'Create a managed account or invite someone with an existing account.'}</p>
                    {directory.counts.all > 0 && <button type="button" className={secondary + ' mt-3'} onClick={resetPeopleFilters}>Clear filters</button>}
                  </div>}
                  {directory.pageCount > 1 && <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line p-4">
                    <p role="status" className="text-[12px] text-muted">{directory.first}–{directory.last} of {directory.total}</p>
                    <div className="flex items-center gap-2">
                      <button type="button" className={secondary} disabled={directory.page <= 1} onClick={() => { setPersonPage(directory.page-1); setMemberAction('') }}>Previous</button>
                      <span className="text-[12px] text-muted">Page {directory.page} of {directory.pageCount}</span>
                      <button type="button" className={secondary} disabled={directory.page >= directory.pageCount} onClick={() => { setPersonPage(directory.page+1); setMemberAction('') }}>Next</button>
                    </div>
                  </footer>}
                </section>
              </section>
            ) : null}

            {activeTab === 'classroom' ? (
              ['owner', 'coordinator'].includes(overview.role) ?
                <>
                  {overview.role === 'coordinator' && classes.length > 0 && <InstitutionFirstClassGuide overview={overview} disabled={peopleWritesDisabled}
                    onOpenPeople={() => showTab('people')} onOpenClasses={(id) => { if (id) chooseClass(id); showTab('classes') }}
                    onCreateClass={() => openModal('create-class')}/>}
                  <InstitutionClassroomAccess key={selectedId} orgId={selectedId} classes={classes}
                    onCreateClass={() => openModal('create-class')} createDisabled={peopleWritesDisabled}
                    teacherAssignment={{
                      members, busy: working || refreshing, error: refreshError,
                      refresh: () => refresh(),
                      open: (classId, membershipId, onAssigned) => openAssign(classId, 'teacher', membershipId, onAssigned),
                    }}
                    firstSetup={peopleWritesDisabled ? null : firstClassSetup(overview)}
                    initialClassId={selectedClassId} initialOpenSetup={openClassroomSetup}
                    onRegisterExitGuard={registerClassroomExitGuard}
                    onOpenClasses={(id) => { if (typeof id === 'string' && id) chooseClass(id); showTab('classes') }}
                    onOpenPeople={() => showTab('people')}/>
                </> :
                <section className="mt-5 rounded-xl border border-line bg-white p-5 text-[13px] text-muted">Only institution owners and academic coordinators can manage classroom operations.</section>
            ) : null}

            {['students','allocation','routine'].includes(activeTab) && overview.academics && (
              <SectionPlanner key={selectedId+activeTab} overview={overview} mode={activeTab}
                sectionKey={sectionKey} selectSection={setSectionKey} go={showTab}
                disabled={peopleWritesDisabled} run={run}
                credentials={rows => {
                  setIssued({rows, name:'each student separately', login:'', password:''})
                  setModal('credentials')
                }}/>
            )}
            {activeTab === 'academics' && (
              <AcademicsWorkspace key={selectedId} overview={overview} sectionKey={sectionKey}
                planner={(mode,id) => { setSectionKey(id); showTab(mode) }}  disabled={peopleWritesDisabled}
                run={run} openTimetable={openTimetable} openAssign={openAssign}
                directory={(id) => { if (id) chooseClass(id); showTab('classes') }}
              />
            )}
            {activeTab === 'classes' ? (
              <section className="mt-5 space-y-4 institution-section" aria-label="Institution classes">
                <header className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-baseline gap-2">
                    <button className="text-sm font-semibold text-brand" onClick={() => showTab('academics')}>Academics</button>
                    <ChevronRight size={14}/><h2 className="ui-section-title text-ink">Classes</h2>
                    <span className="text-sm font-medium text-muted">{classes.length}</span>
                  </div>
                  <button type="button" className={primary} disabled={peopleWritesDisabled} onClick={() => openModal('create-class')}><Plus size={15}/> Add class</button>
                </header>
                <div className={showClassDirectory ? 'institution-classes' : 'grid grid-cols-1'}>
                  {showClassDirectory && <section aria-label="Class directory" className="min-w-0 overflow-hidden rounded-xl border border-line bg-white">
                    {(classes.length > 1 || classQuery) && <div className="border-b border-line p-3">
                      <label className="institution-search"><span className="sr-only">Find a class</span><Search aria-hidden="true" size={16} className="text-muted"/><input type="search" className="text-sm text-ink placeholder:text-muted" value={classQuery} placeholder="Class name or subject" onChange={event => { setClassQuery(event.target.value); setClassPage(1) }}/></label>
                    </div>}
                    {classList.rows.length ? <div className="institution-directory divide-y divide-line">
                      {classList.rows.map(item => <button key={item.id} type="button" disabled={working} onClick={() => chooseClass(item.id)}
                        aria-current={selectedClass?.id === item.id ? 'true' : undefined}
                        className={'focus-ring flex w-full items-center justify-between gap-2 px-4 py-3 text-left ' + (selectedClass?.id === item.id ? 'bg-brand-soft text-brand' : 'text-ink hover:bg-subtle')}>
                        <span className="min-w-0">
                          <span className="block break-words text-[14px] font-semibold">{item.name}</span>
                          <span className="mt-1 block break-words text-[13px] text-muted">{item.teachers.length} {item.teachers.length === 1 ? 'teacher' : 'teachers'} · {item.student_count} {item.student_count === 1 ? 'student' : 'students'}{item.status !== 'active' ? ' · Archived' : ''}</span>
                          {item.subject && <span className="mt-0.5 block break-words text-[12px] text-muted">{item.subject}</span>}
                        </span><ChevronRight size={16} className="shrink-0"/>
                      </button>)}
                    </div> : <p className="p-4 text-[13px] text-muted">{classes.length ? 'No classes match your search.' : 'No classes yet. Add your first class.'}</p>}
                    {classList.pageCount > 1 && <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line p-3">
                      <button type="button" className={secondary} disabled={classList.page === 1} onClick={() => setClassPage(classList.page - 1)}>Previous</button>
                      <span className="text-[12px] text-muted">{classList.page} of {classList.pageCount}</span>
                      <button type="button" className={secondary} disabled={classList.page === classList.pageCount} onClick={() => setClassPage(classList.page + 1)}>Next</button>
                    </div>}
                  </section>}
                  <section aria-label="Selected class assignments" className="min-w-0 rounded-xl border border-line bg-white p-4 sm:p-5">
                    {selectedClass ? <>
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0"><h3 className="break-words ui-section-title text-ink">{selectedClass.name}</h3>
                          <p className="mt-1 break-words text-[13px] text-muted">{selectedClass.subject || 'No subject'} · {selectedClass.status === 'active' ? 'Active class' : 'Archived class'}</p>
                        </div>
                        {['owner', 'coordinator'].includes(overview.role) && selectedClass.status === 'active' &&
                          <div className="flex flex-wrap gap-2">
                          <button type="button" className={secondary} disabled={peopleWritesDisabled} onClick={() => openTimetable(selectedClass.id)}>Timetable <ArrowRight size={15}/></button>
                          <button type="button" className={secondary} disabled={peopleWritesDisabled} onClick={() => { setSelectedClassId(selectedClass.id); showTab('classroom', true) }}>
                            <MonitorUp size={15}/> Prepare classroom
                          </button></div>}
                      </div>
                      {!candidates.verified && <p role="status" className="mt-3 rounded-lg border border-line p-3 text-[13px] text-muted">Assignment eligibility unavailable. Refresh institution records.</p>}
                      <div className="institution-segments mt-4" role="group" aria-label="Class roster type">
                        {[['teacher','Teachers',selectedClass.teachers.length],['student','Students',selectedClass.student_count],['review','Needs review',(selectedClass.assignment_review || []).length]].map(([id,label,count]) =>
                          <button type="button" key={id} aria-pressed={rosterRole === id} className="focus-ring"
                            onClick={() => { setRosterRole(id); setRosterPage(1); setRosterQuery('') }}>{label} ({count})</button>)}
                      </div>
                      <div className="mt-3 flex flex-wrap items-end gap-2">
                        {(roster.rows.length > 4 || rosterQuery || roster.pageCount > 1) && <label className="min-w-[140px] flex-1 text-[12px] font-semibold text-muted">Find assigned person<input type="search" className={field + ' mt-1'} value={rosterQuery} onChange={event => { setRosterQuery(event.target.value); setRosterPage(1) }} placeholder="Name or email"/></label>}
                        {rosterRole !== 'review' && <button type="button" className={primary} disabled={peopleWritesDisabled || !candidates.verified || selectedClass.status !== 'active' || !peopleToAssign.some(person => person.assignment_eligibility.role === rosterRole)}
                          onClick={() => openAssign(selectedClass.id, rosterRole)}><UserPlus size={15}/> {rosterRole === 'teacher' ? 'Assign teacher' : 'Assign student'}</button>}
                      </div>
                      {rosterRole === 'review' && <p className="mt-3 text-[12px] text-muted">These assignments have account, role or teaching access issues.</p>}
                      {rosterRole !== 'review' && candidates.verified && !peopleToAssign.some(person => person.assignment_eligibility.role === rosterRole) && selectedClass.status === 'active' && <div className="mt-3 text-[12px] text-muted">
                        <p>No additional eligible {rosterRole === 'teacher' ? 'teachers' : 'students'} are available for this class.</p>
                        <button type="button" className="focus-ring mt-1 font-semibold text-brand underline" onClick={() => showTab('people')}>Manage people</button>
                      </div>}
                      <div className="mt-3 divide-y divide-line">
                        {roster.rows.map(person => {
                          const member = members.find(item => item.id === person.id)
                          const removable = canUnassignPerson(person, member, selectedClass, overview.role)
                          return <div key={person.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                            <div className="min-w-0 flex-1"><p className="break-words text-[13px] font-semibold text-ink">{person.name}</p>
                              <p className="break-all text-[12px] text-muted">{person.email || person.username}</p>
                              {person.reason && <p className="mt-1 text-[12px] text-muted">{person.reason}</p>}
                              {person.id === selectedClass.created_by_id && <p className="mt-1 text-[12px] text-muted">Class creator · Protected assignment</p>}
                            </div>
                            {removable && <button type="button" disabled={peopleWritesDisabled} className="focus-ring min-h-10 rounded-md px-3 text-[12px] text-muted hover:bg-danger-soft hover:text-danger"
                              onClick={() => unassignMember(selectedClass.id, person)}>Unassign</button>}
                          </div>
                        })}
                        {!roster.rows.length && <p className="py-6 text-center text-[13px] text-muted">{rosterQuery.trim() ? 'No assigned people match your search.' : rosterRole === 'review' ? (Array.isArray(selectedClass.assignment_review) ? 'No assignments need account review.' : 'Assignment review status is unavailable.') : 'No ' + (rosterRole === 'teacher' ? 'teachers' : 'students') + ' assigned yet.'}</p>}
                      </div>
                      {roster.pageCount > 1 && <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                        <button type="button" className={secondary} disabled={roster.page === 1} onClick={() => setRosterPage(roster.page-1)}>Previous</button>
                        <span className="text-[12px] text-muted">Page {roster.page} of {roster.pageCount}</span>
                        <button type="button" className={secondary} disabled={roster.page === roster.pageCount} onClick={() => setRosterPage(roster.page+1)}>Next</button>
                      </div>}
                    </> : <div className="py-8 text-center"><BookOpen size={22} className="mx-auto text-muted"/><h3 className="mt-3 text-[14px] font-semibold">{classes.length ? 'Select a class' : 'Create your first class'}</h3></div>}
                  </section>
                </div>
              </section>
            ) : null}

          </>
        ) : null}

        {modal ? <dialog ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="institution-dialog-title" tabIndex={-1}
          onCancel={(event) => { event.preventDefault(); if (modal !== 'credentials') closeModal() }}
          onPointerDown={(event) => {
            // Native dialog backdrop events target the dialog itself. Check
            // its bounds so clicking empty space inside the form never closes it.
            if (modal !== 'credentials' && event.target === event.currentTarget && event.button === 0) {
              const bounds = event.currentTarget.getBoundingClientRect()
              if (event.clientX < bounds.left || event.clientX > bounds.right ||
                  event.clientY < bounds.top || event.clientY > bounds.bottom) closeModal()
            }
          }}
          className="m-auto w-[calc(100%_-_2rem)] max-w-[520px] max-h-[90dvh] overflow-y-auto rounded-[14px] border border-line bg-white p-5 text-ink shadow-2xl backdrop:bg-[#0D1730]/50 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="institution-dialog-title" className="text-[19px] font-semibold text-ink">
                  {modal === 'create-person' ? 'Add a person' : modal === 'invite-person'
                    ? (delegatingCoordinator ? 'Invite academic coordinator' : 'Invite an existing user') :
                    modal === 'create-class' ? 'Create a class' : modal === 'assign-person' ? 'Assign to class' :
                      'Account created'}
                </h2>
                <p className="mt-1 text-[12px] text-muted">
                  {modal === 'create-person' ? 'Give someone a new managed Kakshya account.' :
                    modal === 'invite-person' ? (delegatingCoordinator
                      ? 'The coordinator must accept in their own Kakshya account before access begins. Their current account email must be verified.'
                      : 'They keep their own account and must accept the invitation.') :
                    modal === 'create-class' ? 'Teachers will use the usual Kakshya teaching desk.' :
                    modal === 'assign-person' ? (selectedClass?.name || 'Select a class') :
                      'These one-time login credentials will not be shown again.'}
                </p>
              </div>
              {modal !== 'credentials' && <button type="button" aria-label="Close dialog" className="focus-ring rounded-md p-1.5 hover:bg-subtle"
                onClick={closeModal} disabled={working}><X size={19}/></button>}
            </div>

            {(modal === 'create-person' || modal === 'invite-person') && !delegatingCoordinator ? (
              <div className="mt-4 flex gap-2 border-b border-line pb-3">
                <button type="button" disabled={working} onClick={() => openModal('create-person')}
                  className={modal === 'create-person' ? primary : secondary}><Plus size={14}/> Create account</button>
                <button type="button" disabled={working} onClick={() => openModal('invite-person')}
                  className={modal === 'invite-person' ? primary : secondary}><Mail size={14}/> Invite existing</button>
              </div>
            ) : null}

            {modal === 'create-person' ? <form className="mt-4 space-y-3" onSubmit={addAccount}>
              <FormField label="Full name"><input className={field} required minLength={2} maxLength={150}
                value={account.name} onChange={(e) => setAccount((v) => ({...v, name: e.target.value}))}/></FormField>
              <FormField label={account.role === 'student' ? 'Email (optional for students)' : 'Email'}>
                <input className={field} type="email" required={account.role !== 'student'} value={account.email}
                  onChange={(e) => setAccount((v) => ({...v, email: e.target.value}))}/>
              </FormField>
              <FormField label="Role"><select className={field} value={account.role} onChange={(e) => setAccount((v) => ({...v, role: e.target.value}))}>
                <option value="teacher">Teacher</option><option value="student">Student</option>
              </select></FormField>
              {overview?.role === 'owner' ? <p className="text-[12px] text-muted">
                Academic coordinators must be invited through an existing Kakshya account
                and accept the invitation themselves. Use Invite existing instead.
              </p> : null}
              <p className="text-[12px] text-muted">A temporary password will be generated. They must change it on first sign-in.</p>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" className={secondary} onClick={closeModal}>Cancel</button>
                <button type="submit" disabled={working} className={primary}>Create account</button>
              </div>
            </form> : null}

            {modal === 'invite-person' ? <form className="mt-4 space-y-3" onSubmit={inviteAccount}>
              <FormField label="Existing Kakshya email"><input className={field} type="email" required
                value={invite.email} onChange={(e) => setInvite((v) => ({...v, email: e.target.value}))}/></FormField>
              {delegatingCoordinator ? (
                <p className="rounded-lg border border-line bg-subtle p-3 text-[12px] text-ink">
                  <b>Academic coordinator:</b> Can manage classes, teachers and classroom operations.
                  Cannot appoint other coordinators, change ownership or edit platform subscriptions.
                </p>
              ) : (
                <FormField label="Role"><select className={field} value={invite.role} onChange={(e) => setInvite((v) => ({...v, role: e.target.value}))}>
                  <option value="teacher">Teacher</option><option value="student">Student</option>
                  {overview?.role === 'owner' ? <option value="coordinator">Academic coordinator</option> : null}
                </select></FormField>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" className={secondary} onClick={closeModal}>Cancel</button>
                <button type="submit" className={primary} disabled={working}>
                  {delegatingCoordinator ? 'Invite coordinator' : 'Send invitation'}
                </button>
              </div>
            </form> : null}

            {modal === 'create-class' ? <form className="mt-4 space-y-3" onSubmit={addClass}>
              <FormField label="Class name"><input className={field} required minLength={2} maxLength={180}
                placeholder="e.g. Grade 10 A" value={classDraft.name}
                onChange={(e) => setClassDraft((v) => ({...v, name: e.target.value}))}/></FormField>
              <FormField label="Subject"><input className={field} maxLength={180} placeholder="e.g. Mathematics"
                value={classDraft.subject} onChange={(e) => setClassDraft((v) => ({...v, subject: e.target.value}))}/></FormField>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" className={secondary} onClick={closeModal}>Cancel</button>
                <button type="submit" disabled={working} className={primary}>Create class</button>
              </div>
            </form> : null}

            {modal === 'assign-person' ? <form className="mt-4 space-y-3" onSubmit={addAssignment}>
              <p className="text-[13px] font-semibold text-ink">Assign {assignRole === 'teacher' ? 'a teacher' : 'a student'} to {selectedClass?.name}</p>
              <FormField label="Find eligible member"><input type="search" className={field} disabled={working} value={assignQuery}
                onChange={event => { setAssignQuery(event.target.value); setAssignment(v => ({...v,membershipId:''})) }} placeholder="Name, email or username"/></FormField>
              <FormField label="Institution member">
                <select required className={field} disabled={working} value={assignment.membershipId}
                  onChange={(e) => setAssignment((v) => ({ ...v, membershipId: e.target.value }))}>
                  <option value="">Select {assignRole === 'teacher' ? 'teacher' : 'student'}</option>
                  {matchingCandidates.map(person => <option key={person.membership_id} value={person.membership_id}>{person.name} · {memberRoleLabel(person.role)} · {person.email || person.username}</option>)}
                </select>
              </FormField>
              {!matchingCandidates.length && <p className="text-[12px] text-muted">No eligible members match this search.</p>}
              {candidates.unavailable.length > 0 && <details className="rounded-lg border border-line p-3 text-[12px] text-muted">
                <summary className="cursor-pointer font-semibold text-ink">Unavailable members ({candidates.unavailable.length})</summary>
                <div className="mt-2 max-h-36 overflow-auto space-y-2">{candidates.unavailable.map(person => <p key={person.membership_id} className="break-words">{person.name} · {person.assignment_eligibility?.reason || 'Eligibility not verified'}</p>)}</div>
              </details>}
              <p className="text-[12px] text-muted">{assignment.onAssigned
                ? 'This gives the teacher access to the whole class, even if you later cancel the timetable. Save the lesson separately.'
                : 'This person will see the assigned class in their existing Kakshya workspace. Assignment does not grant platform teaching access.'}</p>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" className={secondary} disabled={working} onClick={closeModal}>Cancel</button>
                <button type="submit" disabled={peopleWritesDisabled || !candidates.verified || !matchingCandidates.some(person => person.membership_id === assignment.membershipId)} className={primary}>Assign to class</button>
              </div>
            </form> : null}

            {modal === 'credentials' && issued ? (
              <div className="mt-4 space-y-3">
                <div className="rounded-lg border border-attention/35 bg-attention-soft p-4">
                  {issued.rows ? <div className="max-h-64 overflow-auto">
                    <b>Student login · temporary password</b>
                    {issued.rows.map(r => <p key={r.login} className="mt-2 break-all font-mono text-xs">{r.login} · {r.password}</p>)}
                  </div> : <>
                  <p className="text-[12px] font-semibold text-ink">Login</p>
                  <p className="mt-1 break-all text-[13px]">{issued.login}</p>
                  <p className="mt-3 text-[12px] font-semibold text-ink">Temporary password</p>
                  <p className="mt-1 break-all font-mono text-[13px] font-semibold">{issued.password}</p></>}
                </div>
                <p className="text-[12px] text-muted">Give these details to {issued.name} securely. They must choose a new password when signing in. Select Done only after saving or sharing them securely.</p>
                {copyStatus && <FeedbackToast message={copyStatus} tone="info" onDismiss={() => setCopyStatus('')} />}
                <div className="flex flex-wrap justify-end gap-2">
                  <button type="button" className={secondary} onClick={copyCredentials}>
                    <ClipboardCopy size={14}/> Copy credentials
                  </button>
                  <button type="button" data-credential-done className={primary} disabled={working} onClick={closeModal}>Done</button>
                </div>
              </div>
            ) : null}

            {dialogError ? <p role="alert" className="mt-4 rounded-lg bg-danger-soft p-3 text-[13px] font-medium text-danger-strong">{dialogError}</p> : null}
            {working ? <p role="status" className="mt-3 text-[12px] text-muted">Saving and refreshing institution records…</p> : null}
        </dialog> : null}
      </div>
    </WorkspaceShell>
  )
}
