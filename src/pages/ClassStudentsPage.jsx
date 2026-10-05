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
import AppShell from '../components/AppShell'
import ClassWorkspaceHeader from '../components/ClassWorkspaceHeader'
import StudentCredentialDialog from '../components/StudentCredentialDialog'
import StudentAccessManagerDialog from '../components/StudentAccessManagerDialog'
import { teacherHome } from '../data/teacherHome'
import { resolveClassWorkspace } from '../lib/classWorkspace'
import {
  enrollStudentAccount,
  getJoinRequestsForClass,
  getMembershipsForClass,
  removeJoinRequest,
  removeMembership,
  subscribeToMembershipChanges,
} from '../lib/localMemberships'
import { getAccountById } from '../lib/localAuth'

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

function Avatar({ initials, index = 0, size = 'normal' }) {
  const tones = [
    'bg-brand-soft text-brand',
    'bg-success-soft text-success-strong',
    'bg-secondary-soft text-secondary',
    'bg-attention-soft text-attention-strong',
  ]
  const dimensions = size === 'small' ? 'h-9 w-9 text-[10px]' : 'h-10 w-10 text-[10.5px]'

  return (
    <span className={'grid shrink-0 place-items-center rounded-full font-semibold ' + dimensions + ' ' + tones[index % tones.length]}>
      {initials}
    </span>
  )
}

function QrGlyph() {
  const cells = [1, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 1, 1, 0, 1, 1, 0, 1, 1, 1, 0, 1, 0, 1, 1]
  return (
    <span className="grid h-[70px] w-[70px] grid-cols-5 gap-[2px] rounded-[10px] border border-line bg-white p-2.5" aria-hidden="true">
      {cells.map((filled, index) => (
        <span key={index} className={filled ? 'rounded-[1px] bg-brand' : 'rounded-[1px] bg-brand/10'} />
      ))}
    </span>
  )
}

function InvitePanel({ item, onAddStudent }) {
  const [copied, setCopied] = useState('')
  const joinPath = '/join/' + item.classCode.toLowerCase()
  const joinLink = typeof window === 'undefined' ? joinPath : window.location.origin + joinPath

  async function copyValue(value, label) {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(label)
      window.setTimeout(() => setCopied(''), 1600)
    } catch {
      setCopied('')
    }
  }

  return (
    <section className="rounded-panel border border-line bg-surface p-4 shadow-panel">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <UsersRound size={18} strokeWidth={1.8} className="text-[#1C3158]" aria-hidden="true" />
            <h2 className="text-[15px] font-semibold text-ink">Add students</h2>
          </div>
          <p className="mt-1 text-[10.8px] leading-4 text-muted">
            Add a student to this class and Kakshya creates the credentials they use to sign in.
          </p>
        </div>

        <button
          type="button"
          onClick={onAddStudent}
          className="focus-ring inline-flex h-10 items-center justify-center gap-2 rounded-control bg-brand px-4 text-[11.5px] font-semibold text-white shadow-[0_5px_14px_rgba(21,94,239,0.14)] hover:bg-brand-strong"
        >
          <Plus size={16} strokeWidth={2} aria-hidden="true" />
          Add Student
        </button>
      </div>

      <div className="mt-4 border-t border-line pt-3">
        <p className="mb-2 text-[9.5px] font-semibold uppercase tracking-[0.04em] text-muted">Optional self-join</p>
        <div className="grid gap-2.5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_180px]">
        <button
          type="button"
          onClick={() => copyValue(joinLink, 'link')}
          className="focus-ring flex min-h-[86px] items-center gap-3 rounded-row border border-line bg-[#FCFDFE] px-3.5 text-left hover:bg-subtle"
        >
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-control bg-brand-soft text-brand">
            <Link2 size={18} strokeWidth={1.9} aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[11px] font-semibold text-ink">Class Link</span>
            <span className="mt-1 block truncate text-[10px] text-muted">{joinLink.replace(/^https?:\/\//, '')}</span>
            <span className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-semibold text-brand">
              {copied === 'link' ? <Check size={12.5} strokeWidth={1.9} aria-hidden="true" /> : <Copy size={12.5} strokeWidth={1.9} aria-hidden="true" />}
              {copied === 'link' ? 'Copied' : 'Copy link'}
            </span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => copyValue(item.classCode, 'code')}
          className="focus-ring flex min-h-[86px] items-center gap-3 rounded-row border border-line bg-[#FCFDFE] px-3.5 text-left hover:bg-subtle"
        >
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-control bg-brand-soft text-brand">
            <span className="text-[14px] font-semibold">#</span>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[11px] font-semibold text-ink">Join Code</span>
            <span className="mt-1 block text-[18px] font-semibold tracking-[0.08em] text-ink">{item.classCode}</span>
            <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-brand">
              {copied === 'code' ? <Check size={12.5} strokeWidth={1.9} aria-hidden="true" /> : <Copy size={12.5} strokeWidth={1.9} aria-hidden="true" />}
              {copied === 'code' ? 'Copied' : 'Copy code'}
            </span>
          </span>
        </button>

        <div className="flex min-h-[86px] items-center gap-3 rounded-row border border-line bg-[#FCFDFE] px-3.5">
          <QrGlyph />
          <div>
            <p className="text-[11px] font-semibold text-ink">QR Code</p>
            <p className="mt-1 text-[9.8px] leading-[14px] text-muted">QR joining is coming next. Share the class link or join code for now.</p>
          </div>
        </div>
      </div>
      </div>
    </section>
  )
}

function PendingRequests({ requests, onApprove, onDecline }) {
  return (
    <section className="rounded-panel border border-line bg-surface p-4 shadow-panel">
      <div className="flex items-center justify-between gap-3 border-b border-line pb-3">
        <div>
          <h2 className="text-[14px] font-semibold text-ink">Pending join requests</h2>
          <p className="mt-0.5 text-[10px] text-muted">{requests.length} waiting for review</p>
        </div>
        {requests.length ? (
          <span className="grid h-7 min-w-7 place-items-center rounded-full bg-danger-soft px-2 text-[10px] font-semibold text-danger">
            {requests.length}
          </span>
        ) : null}
      </div>

      <div className="mt-2 divide-y divide-line">
        {requests.length ? (
          requests.map((request, index) => (
            <div key={request.id} className="py-3">
              <div className="flex items-center gap-3">
                <Avatar initials={request.initials} index={index} size="small" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11.5px] font-semibold text-ink">{request.name}</p>
                  <p className="mt-0.5 text-[9.8px] text-muted">{request.method} · {request.requestedLabel || 'Recently'}</p>
                </div>
              </div>

              <div className="mt-2.5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onApprove(request)}
                  className="focus-ring inline-flex h-8 items-center justify-center gap-1.5 rounded-control bg-brand text-[10px] font-semibold text-white hover:bg-brand-strong"
                >
                  <Check size={13.5} strokeWidth={2} aria-hidden="true" />
                  Approve
                </button>
                <button
                  type="button"
                  onClick={() => onDecline(request.id)}
                  className="focus-ring inline-flex h-8 items-center justify-center gap-1.5 rounded-control border border-line text-[10px] font-semibold text-[#526077] hover:bg-subtle"
                >
                  <X size={13.5} strokeWidth={2} aria-hidden="true" />
                  Decline
                </button>
              </div>
            </div>
          ))
        ) : (
          <div className="py-6 text-center">
            <span className="mx-auto grid h-9 w-9 place-items-center rounded-full bg-success-soft text-success">
              <Check size={17} strokeWidth={2} aria-hidden="true" />
            </span>
            <p className="mt-2 text-[11px] font-semibold text-ink">No pending requests</p>
            <p className="mt-1 text-[9.8px] text-muted">New requests will appear here.</p>
          </div>
        )}
      </div>
    </section>
  )
}

function RosterRow({ student, index, menuId, setMenuId, onManage, onRemove }) {
  const open = menuId === student.id

  return (
    <div className="relative grid min-h-[62px] grid-cols-[44px_minmax(0,1fr)_150px_112px_42px] items-center gap-3 border-b border-line px-3 last:border-b-0">
      <Avatar initials={student.initials} index={index} size="small" />

      <div className="min-w-0">
        <p className="truncate text-[11.8px] font-semibold text-ink">{student.name}</p>
        <p className="mt-0.5 text-[9.8px] text-muted">
          {student.username ? '@' + student.username + ' · ' : ''}{student.method}
        </p>
      </div>

      <div className="hidden md:block">
        <p className="text-[10px] font-medium text-[#42516A]">{student.joined}</p>
        <p className="mt-0.5 text-[9.5px] text-muted">Joined</p>
      </div>

      <span className={
        'hidden w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-[9.5px] font-semibold sm:inline-flex ' +
        (student.status === 'Paused' ? 'bg-[#F2F4F7] text-muted' : 'bg-success-soft text-success-strong')
      }>
        <span className={'h-1.5 w-1.5 rounded-full ' + (student.status === 'Paused' ? 'bg-muted' : 'bg-success')} />
        {student.status}
      </span>

      <button
        type="button"
        aria-label={'More options for ' + student.name}
        aria-expanded={open}
        onClick={() => setMenuId(open ? '' : student.id)}
        className="focus-ring grid h-9 w-9 place-items-center rounded-control text-muted hover:bg-subtle"
      >
        <EllipsisVertical size={16} strokeWidth={1.8} />
      </button>

      {open ? (
        <div className="absolute right-3 top-[50px] z-20 w-[188px] rounded-control border border-line bg-surface p-1.5 shadow-panel">
          {student.studentId && student.managedCredentials ? (
            <button
              type="button"
              onClick={() => {
                onManage(student)
                setMenuId('')
              }}
              className="focus-ring flex w-full items-center gap-2 rounded-[7px] px-3 py-2 text-left text-[10.5px] font-semibold text-brand hover:bg-brand-soft"
            >
              <KeyRound size={13.5} strokeWidth={1.8} />
              Manage sign-in access
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => {
              onRemove(student.id)
              setMenuId('')
            }}
            className="focus-ring w-full rounded-[7px] px-3 py-2 text-left text-[10.5px] font-semibold text-danger hover:bg-danger-soft"
          >
            Remove from class
          </button>
        </div>
      ) : null}
    </div>
  )
}

function membershipToRoster(item) {
  const account = item.userId || item.studentId ? getAccountById(item.userId || item.studentId) : null
  return {
    id: item.id,
    membershipId: item.id,
    studentId: item.studentId || '',
    name: item.studentName,
    username: account?.username || item.username || '',
    initials: item.initials,
    joined: 'Today',
    method: item.method || 'Class code',
    status: account?.active === false ? 'Paused' : 'Active',
    managedCredentials: Boolean(
      account?.provisionedByTeacher &&
      account?.managedByClassId === item.classId,
    ),
  }
}

function ClassStudentsPage() {
  const { classId } = useParams()
  const item = resolveClassWorkspace(classId)
  const [query, setQuery] = useState('')
  const [roster, setRoster] = useState(() => [
    ...rosterSeed.slice(0, Math.max(item.students, 0)),
    ...getMembershipsForClass(item.id).map(membershipToRoster),
  ])
  const [requests, setRequests] = useState(() => getJoinRequestsForClass(item.id))
  const [menuId, setMenuId] = useState('')
  const [addStudentOpen, setAddStudentOpen] = useState(false)
  const [manageStudent, setManageStudent] = useState(null)

  useEffect(() => {
    function syncMemberships() {
      const memberships = getMembershipsForClass(item.id).map(membershipToRoster)
      setRoster((current) => {
        const seeded = current.filter((student) => !student.membershipId)
        return [...seeded, ...memberships]
      })
      setRequests(getJoinRequestsForClass(item.id))
    }

    syncMemberships()
    return subscribeToMembershipChanges(syncMemberships)
  }, [item.id])

  const filteredRoster = useMemo(() => {
    const term = query.trim().toLowerCase()
    if (!term) return roster
    return roster.filter((student) => (student.name + ' ' + student.username + ' ' + student.method).toLowerCase().includes(term))
  }, [query, roster])

  function approveRequest(request) {
    const account = getAccountById(request.userId || request.studentId)
    if (!account) return

    enrollStudentAccount({
      classId: item.id,
      classCode: item.classCode,
      studentAccount: account,
      method: request.method + ' request',
    })
    removeJoinRequest(request.id)
  }

  function declineRequest(requestId) {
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

  function removeStudent(studentId) {
    const student = roster.find((item) => item.id === studentId)
    if (student?.membershipId) removeMembership(student.membershipId)
    setRoster((current) => current.filter((item) => item.id !== studentId))
  }

  return (
    <AppShell teacher={teacherHome.teacher} dateLabel={teacherHome.topBarDate}>
      <ClassWorkspaceHeader item={{ ...item, students: roster.length }} />

      <div className="mx-auto max-w-[1500px] px-4 pb-8 pt-4 sm:px-5 lg:px-6 xl:px-7">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-[21px] font-semibold leading-7 tracking-[-0.025em] text-ink">Students</h2>
            <p className="mt-0.5 text-[11.5px] text-muted">
              Add students, share their sign-in credentials and manage this class roster.
            </p>
          </div>
        </div>

        <div className="mt-4">
          <InvitePanel item={item} onAddStudent={() => setAddStudentOpen(true)} />
        </div>

        <div className="mt-4 grid gap-3.5 xl:grid-cols-[minmax(0,1.65fr)_minmax(290px,.65fr)] xl:items-start">
          <section className="rounded-panel border border-line bg-surface shadow-panel">
            <div className="flex flex-col gap-3 border-b border-line p-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-[14px] font-semibold text-ink">Class roster</h3>
                <p className="mt-0.5 text-[10px] text-muted">{roster.length} students enrolled</p>
              </div>

              <label className="relative w-full sm:w-[300px]">
                <Search
                  size={16}
                  strokeWidth={1.8}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search students…"
                  aria-label="Search students"
                  className="focus-ring h-9 w-full rounded-control border border-line bg-surface pl-9 pr-3 text-[10.8px] text-ink outline-none placeholder:text-muted hover:border-line-strong"
                />
              </label>
            </div>

            <div className="hidden grid-cols-[44px_minmax(0,1fr)_150px_112px_42px] items-center gap-3 border-b border-line bg-[#FCFDFE] px-3 py-2 text-[9.5px] font-semibold uppercase tracking-[0.035em] text-muted md:grid">
              <span />
              <span>Student</span>
              <span>Joined</span>
              <span>Status</span>
              <span />
            </div>

            <div>
              {filteredRoster.length ? (
                filteredRoster.map((student, index) => (
                  <RosterRow
                    key={student.id}
                    student={student}
                    index={index}
                    menuId={menuId}
                    setMenuId={setMenuId}
                    onManage={setManageStudent}
                    onRemove={removeStudent}
                  />
                ))
              ) : (
                <div className="px-5 py-10 text-center">
                  <UsersRound size={24} strokeWidth={1.7} className="mx-auto text-muted" aria-hidden="true" />
                  <p className="mt-2 text-[12px] font-semibold text-ink">No students match your search.</p>
                  <p className="mt-1 text-[10px] text-muted">Try another name or clear the search.</p>
                </div>
              )}
            </div>
          </section>

          <div className="space-y-3.5 xl:sticky xl:top-[84px]">
            <PendingRequests requests={requests} onApprove={approveRequest} onDecline={declineRequest} />

            <section className="rounded-panel border border-line bg-surface p-4 shadow-panel">
              <h3 className="text-[13px] font-semibold text-ink">Student access</h3>
              <p className="mt-1.5 text-[10px] leading-[15px] text-muted">
                Teacher-added students sign in with a Kakshya username and temporary password. Class code and invite link remain optional enrollment tools.
              </p>
              <div className="mt-3 flex items-center justify-between rounded-control bg-brand-soft/40 px-3 py-2.5">
                <span className="text-[10px] font-medium text-[#42516A]">Class code</span>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.06em] text-brand">
                  {item.classCode}
                  <Copy size={13} strokeWidth={1.8} aria-hidden="true" />
                </span>
              </div>
            </section>
          </div>
        </div>
      </div>

      <StudentCredentialDialog
        open={addStudentOpen}
        classItem={item}
        existingNames={[...roster, ...requests].map((student) => student.name || student.studentName)}
        onClose={() => setAddStudentOpen(false)}
        onCreated={() => undefined}
      />

      <StudentAccessManagerDialog
        open={Boolean(manageStudent?.studentId && manageStudent?.managedCredentials)}
        account={
          manageStudent?.studentId && manageStudent?.managedCredentials
            ? getAccountById(manageStudent.studentId)
            : null
        }
        classItem={item}
        onClose={() => setManageStudent(null)}
        onChanged={handleAccountChanged}
      />
    </AppShell>
  )
}

export default ClassStudentsPage
