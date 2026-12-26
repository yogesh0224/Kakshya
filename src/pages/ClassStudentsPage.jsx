import FeedbackToast from '../components/FeedbackToast'
import { confirmAction } from '../lib/feedback.js'
import { useEffect, useMemo, useState } from 'react'
import {
  Check,
  Copy,
  EllipsisVertical,
  KeyRound,
  Link2,
  Plus,
  Search,
  UsersRound,
  X,
} from 'lucide-react'
import { useParams } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import ClassWorkspaceHeader from '../components/ClassWorkspaceHeader'
import StudentCredentialDialog from '../components/StudentCredentialDialog'
import StudentAccessManagerDialog from '../components/StudentAccessManagerDialog'
import ServerStudentEnrollmentDialog from '../components/ServerStudentEnrollmentDialog'
import { resolveClassWorkspace } from '../lib/classWorkspace'
import {
  enrollStudentAccount,
  getJoinRequestsForClass,
  getMembershipsForClass,
  removeJoinRequest,
  removeMembership,
  subscribeToMembershipChanges,
} from '../lib/localMemberships'
import { getAccount, getStudentAccount } from '../lib/localAuth'
import {
  approveClassJoinRequest,
  declineClassJoinRequest,
  hydrateClassAccess,
  removeClassMembership,
} from '../lib/classroomsApi'

const rosterSeed = [
  { id: 'arjun', name: 'Arjun Rai', initials: 'AR', joined: '28 Sep 2026', method: 'Class code', status: 'Active' },
  { id: 'pratiksha', name: 'Pratiksha Karki', initials: 'PK', joined: '28 Sep 2026', method: 'Invite link', status: 'Active' },
  { id: 'roshan', name: 'Roshan Maharjan', initials: 'RM', joined: '29 Sep 2026', method: 'Class code', status: 'Active' },
  { id: 'nisha', name: 'Nisha Shrestha', initials: 'NS', joined: '29 Sep 2026', method: 'Invite link', status: 'Active' },
  { id: 'kriti', name: 'Kriti Verma', initials: 'KV', joined: '29 Sep 2026', method: 'Class code', status: 'Active' },
  { id: 'sabin', name: 'Sabin Thapa', initials: 'ST', joined: '30 Sep 2026', method: 'Class code', status: 'Active' },
  { id: 'aayush', name: 'Aayush K.C.', initials: 'AK', joined: '30 Sep 2026', method: 'Invite link', status: 'Active' },
  { id: 'manisha', name: 'Manisha Gurung', initials: 'MG', joined: '30 Sep 2026', method: 'Class code', status: 'Active' },
  { id: 'bishal', name: 'Bishal Poudel', initials: 'BP', joined: '1 Oct 2026', method: 'Invite link', status: 'Active' },
  { id: 'sneha', name: 'Sneha Joshi', initials: 'SJ', joined: '1 Oct 2026', method: 'Class code', status: 'Active' },
  { id: 'nabin', name: 'Nabin Tamang', initials: 'NT', joined: '2 Oct 2026', method: 'Invite link', status: 'Active' },
  { id: 'riya', name: 'Riya Khadka', initials: 'RK', joined: '2 Oct 2026', method: 'Class code', status: 'Active' },
]

function Avatar({ initials, index = 0 }) {
  const tones = [
    'bg-brand-soft text-brand',
    'bg-success-soft text-success-strong',
    'bg-secondary-soft text-secondary',
    'bg-attention-soft text-attention-strong',
  ]

  return (
    <span className={'grid h-9 w-9 shrink-0 place-items-center rounded-full text-[12px] font-semibold ' + tones[index % tones.length]}>
      {initials}
    </span>
  )
}

function InvitePanel({ item, onAddStudent }) {
  const [copied, setCopied] = useState('')
  const joinPath = '/join/' + String(item.classCode || '').toLowerCase()
  const joinLink = typeof window === 'undefined' ? joinPath : window.location.origin + joinPath

  async function copyValue(value, label) {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(label)
      window.setTimeout(() => setCopied(''), 1400)
    } catch {
      setCopied('')
    }
  }

  return (
    <section className="p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <UsersRound size={17} strokeWidth={1.8} className="text-[#1C3158]" />
            <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-ink">Invite students</h2>
          </div>
          <p className="mt-1 text-[12px] text-muted">Share the code or link, or add a student directly.</p>
        </div>

        <button
          type="button"
          onClick={onAddStudent}
          className="ui-control ui-control-sm ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong"
        >
          <Plus size={15} strokeWidth={2} />
          Add student
        </button>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => copyValue(item.classCode, 'code')}
          className="focus-ring flex min-h-[64px] min-w-0 items-center gap-3 rounded-row border border-line bg-[#FBFCFE] px-3.5 text-left hover:bg-subtle"
        >
          <span className="hidden h-9 w-9 shrink-0 place-items-center rounded-[9px] bg-brand-soft text-brand min-[400px]:grid">
            <span className="text-[14px] font-semibold">#</span>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[12px] font-medium text-muted">Class code</span>
            <span className="mt-0.5 block break-all text-[16px] font-semibold tracking-[0.06em] text-ink">{item.classCode}</span>
          </span>
          <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-brand">
            {copied === 'code' ? <Check size={13} strokeWidth={2} /> : <Copy size={13} strokeWidth={1.8} />}
            {copied === 'code' ? 'Copied' : 'Copy'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => copyValue(joinLink, 'link')}
          className="focus-ring flex min-h-[64px] min-w-0 items-center gap-3 rounded-row border border-line bg-[#FBFCFE] px-3.5 text-left hover:bg-subtle"
        >
          <span className="hidden h-9 w-9 shrink-0 place-items-center rounded-[9px] bg-brand-soft text-brand min-[400px]:grid">
            <Link2 size={16} strokeWidth={1.8} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[12px] font-medium text-muted">Invite link</span>
            <span className="mt-1 block truncate text-[12px] font-medium text-[#42516A]">
              {joinLink.replace(/^https?:\/\//, '')}
            </span>
          </span>
          <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-brand">
            {copied === 'link' ? <Check size={13} strokeWidth={2} /> : <Copy size={13} strokeWidth={1.8} />}
            {copied === 'link' ? 'Copied' : 'Copy'}
          </span>
        </button>
      </div>
    </section>
  )
}

function PendingRequests({ requests, onApprove, onDecline, busyRequestId = '', loading = false }) {
  return (
    <section className="app-panel-interactive overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div>
          <h3 className="text-[16px] font-semibold tracking-[-0.015em] text-ink">Join requests</h3>
          <p className="mt-0.5 text-[12px] text-muted">
            {loading ? 'Refreshing requests…' : requests.length ? requests.length + ' awaiting approval' : 'Nothing waiting'}
          </p>
        </div>
        {requests.length ? (
          <span className="grid h-7 min-w-7 place-items-center rounded-full bg-danger-soft px-2 text-[12px] font-semibold text-danger">
            {requests.length}
          </span>
        ) : null}
      </div>

      {requests.length ? (
        <div className="divide-y divide-line">
          {requests.map((request, index) => (
            <div key={request.id} className="p-3.5">
              <div className="flex items-center gap-3">
                <Avatar initials={request.initials} index={index} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12.5px] font-semibold text-ink">{request.name}</p>
                  <p className="mt-0.5 text-[12px] text-muted">{request.method} · {request.requestedLabel || 'Recently'}</p>
                </div>
              </div>

              <div className="mt-2.5 flex gap-2">
                <button
                  type="button"
                  onClick={() => onApprove(request)}
                  disabled={Boolean(busyRequestId)}
                  className="ui-control ui-control-sm ui-button focus-ring flex-1 border-brand bg-brand text-white hover:bg-brand-strong"
                >
                  <Check size={13} strokeWidth={2} />
                  {busyRequestId === request.id ? 'Updating…' : 'Approve'}
                </button>
                <button
                  type="button"
                  onClick={() => onDecline(request.id)}
                  disabled={Boolean(busyRequestId)}
                  className="ui-control ui-control-sm ui-button focus-ring flex-1 bg-white text-[#526077] hover:bg-subtle"
                >
                  <X size={13} strokeWidth={2} />
                  {busyRequestId === request.id ? 'Updating…' : 'Decline'}
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="px-4 py-5 text-center">
          <Check size={18} strokeWidth={2} className="mx-auto text-success" />
          <p className="mt-1.5 text-[12px] font-medium text-muted">You’re all caught up.</p>
        </div>
      )}
    </section>
  )
}

function RosterRow({ student, index, menuId, setMenuId, onManage, onRemove, readOnly = false }) {
  const open = menuId === student.id

  return (
    <div className="app-row-interactive relative grid min-h-[62px] grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-b border-line px-4 py-3 last:rounded-b-panel last:border-b-0 hover:bg-subtle/55 sm:grid-cols-[minmax(0,1.2fr)_140px_100px_44px]">
      <div className="flex min-w-0 items-center gap-3">
        <Avatar initials={student.initials} index={index} />
        <div className="min-w-0">
          <p className="truncate text-[13.5px] font-semibold text-ink">{student.name}</p>
          <p className="mt-0.5 truncate text-[12px] text-muted">
            {student.username ? '@' + student.username + ' · ' : ''}{student.method}
          </p>
        </div>
      </div>

      <div className="col-start-1 row-start-2 ml-[48px] text-xs text-muted sm:col-auto sm:row-auto sm:ml-0">
        Joined {student.joined}
      </div>

      <div className="col-start-2 row-start-2 sm:col-auto sm:row-auto">
        <span className={
          'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-semibold ' +
          (student.status === 'Paused' ? 'bg-[#F2F4F7] text-muted' : 'bg-success-soft text-success-strong')
        }>
          <span className={'h-1.5 w-1.5 rounded-full ' + (student.status === 'Paused' ? 'bg-muted' : 'bg-success')} />
          {student.status}
        </span>
      </div>

      {!readOnly ? <button
        type="button"
        aria-label={'More options for ' + student.name}
        aria-expanded={open}
        onClick={() => setMenuId(open ? '' : student.id)}
        className="ui-icon-button focus-ring col-start-2 row-start-1 justify-self-end rounded-[8px] text-muted hover:bg-subtle sm:col-auto sm:row-auto"
      >
        <EllipsisVertical size={15.5} strokeWidth={1.8} />
      </button> : null}

      {open && !readOnly ? (
        <div className="absolute right-4 top-[52px] z-20 w-[196px] rounded-control border border-line bg-surface p-1.5 shadow-panel">
          {student.managedAccess ? (
            <button
              type="button"
              onClick={() => {
                onManage(student)
                setMenuId('')
              }}
              className="focus-ring flex w-full items-center gap-2 rounded-[7px] px-3 py-2 text-left text-[12px] font-semibold text-brand hover:bg-brand-soft"
            >
              <KeyRound size={13.5} strokeWidth={1.8} />
              Manage sign-in
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => {
              onRemove(student.id)
              setMenuId('')
            }}
            className="focus-ring w-full rounded-[7px] px-3 py-2 text-left text-[12px] font-semibold text-danger hover:bg-danger-soft"
          >
            Remove from class
          </button>
        </div>
      ) : null}
    </div>
  )
}

function membershipToRoster(item) {
  const account = item.studentId ? getAccount(item.studentId) : null

  return {
    id: item.id,
    membershipId: item.id,
    studentId: item.studentId || '',
    name: item.studentName,
    username: account?.username || item.username || '',
    initials: item.initials,
    joined: item.joinedAt
      ? new Date(item.joinedAt).toLocaleDateString('en-GB', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        })
      : 'Today',
    method: item.method || 'Class code',
    status: item.status === 'paused' || account?.active === false ? 'Paused' : 'Active',
    managedAccess: item.source !== 'server' && Boolean(account?.provisionedByTeacher),
    serverBacked: item.source === 'server',
  }
}

function mergeRoster(seeded, memberships) {
  const keyed = new Map()

  seeded.forEach((student) => {
    keyed.set(String(student.name || student.id).toLowerCase(), student)
  })

  memberships.forEach((student) => {
    keyed.set(String(student.name || student.studentId || student.id).toLowerCase(), student)
  })

  return [...keyed.values()]
}

function ClassStudentsPage() {
  const { classId } = useParams()
  const item = resolveClassWorkspace(classId)

  const memberships = () =>
    getMembershipsForClass(item.id)
      .filter((membership) => membership.role === 'student')
      .map(membershipToRoster)

  const initialMembershipCount = useMemo(
    () => item.serverBacked
      ? 0
      : getMembershipsForClass(item.id).filter((membership) => membership.role === 'student').length,
    [item.id, item.serverBacked],
  )
  const seededRoster = useMemo(
    () => item.serverBacked
      ? []
      : rosterSeed.slice(0, Math.max(item.students - initialMembershipCount, 0)),
    [item.id, item.serverBacked, item.students, initialMembershipCount],
  )

  const institutionManaged = Boolean(item.serverBacked && item.organizationId)
  const [query, setQuery] = useState('')
  const [roster, setRoster] = useState(() =>
    mergeRoster(seededRoster, memberships()),
  )
  const [requests, setRequests] = useState(() => getJoinRequestsForClass(item.id))
  const [menuId, setMenuId] = useState('')
  const [addStudentOpen, setAddStudentOpen] = useState(false)
  const [manageStudent, setManageStudent] = useState(null)
  const [serverError, setServerError] = useState('')
  const [actionError, setActionError] = useState('')
  const [serverNotice, setServerNotice] = useState('')
  const [rosterLoading, setRosterLoading] = useState(Boolean(item.serverBacked))
  const [busyRequestId, setBusyRequestId] = useState('')
  const [busyStudentId, setBusyStudentId] = useState('')

  useEffect(() => {
    let active = true

    function syncMemberships() {
      if (!active) return
      setRoster(() => mergeRoster(seededRoster, memberships()))
      setRequests(getJoinRequestsForClass(item.id))
    }

    if (item.serverBacked) {
      setServerError('')
      setRosterLoading(true)
      hydrateClassAccess(item.id)
        .then((result) => {
          if (active && !result.ok) {
            setServerError('Kakshya could not refresh this class roster. Try again.')
          }
        })
        .finally(() => {
          if (active) {
            setRosterLoading(false)
            syncMemberships()
          }
        })
    } else {
      syncMemberships()
    }

    const unsubscribe = subscribeToMembershipChanges(syncMemberships)
    return () => {
      active = false
      unsubscribe()
    }
  }, [item.id, item.serverBacked, seededRoster])

  const activeCount = roster.filter((student) => student.status === 'Active').length
  const filteredRoster = useMemo(() => {
    const term = query.trim().toLowerCase()
    if (!term) return roster

    return roster.filter((student) =>
      [student.name, student.username, student.method]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term)),
    )
  }, [query, roster])

  async function approveRequest(request) {
    if (busyRequestId) return
    if (request.source === 'server') {
      setBusyRequestId(request.id)
      setActionError('')
      setServerNotice('')
      const result = await approveClassJoinRequest(item.id, request.id)
      if (!result.ok) setActionError(result.error)
      else setServerNotice(request.name + ' was admitted to the class.')
      setBusyRequestId('')
      return
    }

    const account = getAccount(request.studentId)
    if (!account) return

    enrollStudentAccount({
      classId: item.id,
      classCode: item.classCode,
      studentAccount: account,
      method: request.method + ' request',
    })
    removeJoinRequest(request.id)
  }

  async function declineRequest(requestId) {
    if (busyRequestId) return
    const request = requests.find((entry) => entry.id === requestId)
    if (request?.source === 'server') {
      setBusyRequestId(requestId)
      setActionError('')
      setServerNotice('')
      const result = await declineClassJoinRequest(item.id, requestId)
      if (!result.ok) setActionError(result.error)
      else setServerNotice(request.name + '’s request was declined.')
      setBusyRequestId('')
      return
    }
    removeJoinRequest(requestId)
  }

  function handleAccountChanged(account) {
    setRoster((current) =>
      current.map((student) =>
        student.studentId === account.id
          ? { ...student, username: account.username, status: account.active === false ? 'Paused' : 'Active' }
          : student,
      ),
    )
    setManageStudent((current) =>
      current?.studentId === account.id
        ? { ...current, username: account.username, status: account.active === false ? 'Paused' : 'Active' }
        : current,
    )
  }

  async function removeStudent(studentId) {
    if (busyStudentId) return
    const student = roster.find((entry) => entry.id === studentId)
    if (!student?.membershipId) return
    if (!await confirmAction('Remove ' + student.name + ' from this class? Their class access will end.')) return
    setBusyStudentId(studentId)

    if (student.serverBacked) {
      setActionError('')
      setServerNotice('')
      const result = await removeClassMembership(item.id, student.membershipId)
      if (!result.ok) {
        setActionError(result.error)
        setBusyStudentId('')
        return
      }
    } else {
      removeMembership(student.membershipId)
    }

    setRoster((current) => current.filter((entry) => entry.id !== studentId))
    setServerNotice(student.name + ' was removed from the class.')
    setBusyStudentId('')
  }

  return (
    <WorkspaceShell>
      <ClassWorkspaceHeader item={{ ...item, students: activeCount }} />

      <div className="app-page-enter ui-container-wide ui-page">
        <div>
          <h2 className="ui-section-title text-ink">Students</h2>
        </div>

        {institutionManaged ? (
          <p className="mt-4 rounded-panel border border-line bg-white px-4 py-3 text-[12px] text-[#475467]">
            This institution manages enrollment centrally. Contact your coordinator to add or remove students.
          </p>
        ) : (
          <details className="group mt-4 overflow-hidden rounded-panel border border-line bg-white shadow-panel">
            <summary className="focus-ring flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
              <span className="flex items-center gap-2.5 text-[13px] font-semibold text-brand">
                <Plus size={17} aria-hidden="true" /> Invite or add students
              </span>
              <span className="hidden text-[12px] font-medium text-muted group-open:hidden sm:inline">Class code, link or direct enrollment</span>
              <span className="hidden text-[11px] font-medium text-muted group-open:inline">Hide options</span>
            </summary>
            <div className="border-t border-line">
              <InvitePanel item={item} onAddStudent={() => setAddStudentOpen(true)} />
            </div>
          </details>
        )}

        {serverError ? (
          <div role="alert" className="mt-3 rounded-control border border-danger/20 bg-danger-soft px-3.5 py-3 ui-label text-danger">
            {serverError}
            <button type="button" onClick={() => {
              setRosterLoading(true)
              void hydrateClassAccess(item.id).then((result) => {
                setServerError(result.ok ? '' : 'Could not refresh the class roster.')
              }).finally(() => setRosterLoading(false))
            }} className="focus-ring ml-2 font-semibold underline">Retry roster</button>
          </div>
        ) : null}
        <FeedbackToast message={actionError} tone="error" onDismiss={() => setActionError('')} />
        {serverNotice ? <FeedbackToast message={serverNotice} onDismiss={() => setServerNotice('')} /> : null}

        <div className={'mt-3.5 grid grid-cols-1 gap-3.5 ' + (!institutionManaged && requests.length > 0 ? 'xl:grid-cols-[minmax(0,1fr)_300px] xl:items-start' : '')}>
          <section className="min-w-0 rounded-panel border border-line bg-surface shadow-panel">
            <div className="flex flex-col gap-3 border-b border-line px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-[16px] font-semibold tracking-[-0.015em] text-ink">Roster</h3>
                <p className="mt-0.5 text-[12px] text-muted">{activeCount} {activeCount === 1 ? 'active learner' : 'active learners'}{rosterLoading ? ' · Refreshing…' : ''}</p>
              </div>

              <label className="relative w-full sm:w-[300px]">
                <span className="sr-only">Search students</span>
                <Search size={15.5} strokeWidth={1.8} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search students"
                  className="ui-control ui-control-md ui-control-leading focus-ring w-full placeholder:text-muted"
                />
              </label>
            </div>

            {filteredRoster.length ? (
              <div>
                {filteredRoster.map((student, index) => (
                  <RosterRow
                    key={student.id}
                    student={student}
                    index={index}
                    menuId={menuId}
                    setMenuId={setMenuId}
                    onManage={setManageStudent}
                    onRemove={removeStudent}
                    readOnly={institutionManaged}
                  />
                ))}
              </div>
            ) : (
              <div className="px-5 py-10 text-center" role={rosterLoading ? 'status' : undefined}>
                <UsersRound size={24} strokeWidth={1.7} className="mx-auto text-muted" />
                <p className="mt-2 text-[12.5px] font-semibold text-ink">
                  {rosterLoading ? 'Loading class roster…' : query.trim() ? 'No matching students' : 'No students enrolled yet'}
                </p>
                <p className="mt-1 text-[12px] text-muted">
                  {rosterLoading
                    ? 'Checking current enrollment.'
                    : query.trim()
                      ? 'Try another name or username.'
                      : institutionManaged
                        ? 'Your institution coordinator manages class enrollment.'
                        : 'Invite learners using a class code or add them directly.'}
                </p>
                {!rosterLoading && !query.trim() && !institutionManaged ? (
                  <button type="button" onClick={() => setAddStudentOpen(true)}
                    className="ui-control ui-control-sm ui-button focus-ring mt-4 border-brand bg-brand text-white hover:bg-brand-strong">
                    <Plus size={15} aria-hidden="true" /> Add your first student
                  </button>
                ) : null}
              </div>
            )}
          </section>

          {!institutionManaged && requests.length > 0 ? (
            <div className="xl:sticky xl:top-[84px]">
              <PendingRequests
                requests={requests}
                loading={rosterLoading}
                busyRequestId={busyRequestId}
                onApprove={approveRequest}
                onDecline={declineRequest}
              />
            </div>
          ) : null}
        </div>
      </div>

      {institutionManaged ? null : item.serverBacked ? (
        <ServerStudentEnrollmentDialog
          open={addStudentOpen}
          classItem={item}
          onClose={() => setAddStudentOpen(false)}
          onCreated={() => setServerError('')}
        />
      ) : (
        <StudentCredentialDialog
          open={addStudentOpen}
          classItem={item}
          existingNames={[...roster, ...requests].map((student) => student.name || student.studentName)}
          onClose={() => setAddStudentOpen(false)}
          onCreated={() => undefined}
        />
      )}

      <StudentAccessManagerDialog
        open={Boolean(manageStudent?.studentId)}
        account={manageStudent?.studentId ? getStudentAccount(manageStudent.studentId) : null}
        classItem={item}
        onClose={() => setManageStudent(null)}
        onChanged={handleAccountChanged}
      />
    </WorkspaceShell>
  )
}

export default ClassStudentsPage
