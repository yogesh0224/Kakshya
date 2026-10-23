import { useEffect, useState } from 'react'
import { ArrowRight, BookOpen, Building2, CheckCircle2, ClipboardCopy, GraduationCap, Loader2, Plus, RefreshCw, ShieldCheck, UsersRound, X } from 'lucide-react'
import WorkspaceShell from '../components/WorkspaceShell'
import {
  listInstitutions, createInstitution, getInstitutionOverview,
  createInstitutionAccount, createInstitutionClass, assignInstitutionMember,
  deactivateInstitutionAccount, unassignInstitutionMember, getInstitutionLesson,
  inviteExistingInstitutionAccount, answerInstitutionInvitation,
} from '../lib/institutionApi'
import { hydrateAuthentication } from '../lib/authenticateApi'
import { refreshClassroomDirectory } from '../lib/classroomStartup'

const field = 'focus-ring h-10 w-full min-w-0 rounded-[8px] border border-line bg-white px-3 text-[13px] text-ink placeholder:text-muted'
const primary = 'focus-ring inline-flex min-h-10 items-center justify-center gap-2 rounded-[8px] bg-brand px-4 text-[12px] font-semibold text-white hover:bg-brand-strong disabled:cursor-not-allowed disabled:opacity-50'
const secondary = 'focus-ring inline-flex min-h-10 items-center justify-center gap-2 rounded-[8px] border border-line px-3 text-[12px] font-semibold text-brand hover:bg-brand-soft disabled:opacity-50'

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
  const [list, setList] = useState(null)
  const [selectedId, setSelectedId] = useState('')
  const [overview, setOverview] = useState(null)
  const [lesson, setLesson] = useState(null)
  const [loading, setLoading] = useState(true)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [issued, setIssued] = useState(null)
  const [newOrg, setNewOrg] = useState('')
  const [account, setAccount] = useState({ name: '', email: '', role: 'teacher' })
  const [invite, setInvite] = useState({ email: '', role: 'teacher' })
  const [classDraft, setClassDraft] = useState({ name: '', subject: '' })
  const [assignment, setAssignment] = useState({ classId: '', membershipId: '' })

  useEffect(() => {
    let active = true
    listInstitutions().then((result) => {
      if (!active) return
      setLoading(false)
      if (!result.ok) { setError(result.error); return }
      setList(result.data)
      setSelectedId((current) => current || result.data.institutions?.[0]?.id || '')
    })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!selectedId) { setOverview(null); return undefined }
    let active = true
    setOverview(null)
    setLesson(null)
    setIssued(null)
    getInstitutionOverview(selectedId).then((result) => {
      if (!active) return
      if (result.ok) { setOverview(result.data); setError('') }
      else setError(result.error)
    })
    return () => { active = false }
  }, [selectedId])

  async function refresh(id = selectedId) {
    const result = await getInstitutionOverview(id)
    if (result.ok) { setOverview(result.data); setError('') }
    else setError(result.error)
  }

  async function run(action, success) {
    if (working) return false
    setWorking(true)
    setError('')
    setNotice('')
    const result = await action()
    setWorking(false)
    if (!result.ok) { setError(result.error); return false }
    if (success) setNotice(success)
    await refresh()
    return result.data || true
  }

  async function addOrganization(event) {
    event.preventDefault()
    if (working) return
    setWorking(true)
    setError('')
    const result = await createInstitution(newOrg)
    setWorking(false)
    if (!result.ok) { setError(result.error); return }
    setList((current) => ({
      ...current, institutions: [...(current?.institutions || []), result.data],
    }))
    setNewOrg('')
    setSelectedId(result.data.id)
    setNotice('Institution created.')
  }

  async function addAccount(event) {
    event.preventDefault()
    setIssued(null)
    const created = await run(() => createInstitutionAccount(selectedId, account))
    if (created) {
      setIssued({ name: created.name, login: created.login, password: created.temporary_password })
      setAccount({ name: '', email: '', role: 'teacher' })
      setNotice('Account created. Give the one-time credentials to this person securely.')
    }
  }

  async function inviteAccount(event) {
    event.preventDefault()
    const created = await run(
      () => inviteExistingInstitutionAccount(selectedId, invite),
      'Invitation delivered to the existing Kakshya account.',
    )
    if (created) setInvite({ email: '', role: 'teacher' })
  }

  async function respondToInvite(id, action) {
    if (working) return
    setWorking(true)
    setError('')
    const result = await answerInstitutionInvitation(id, action)
    setWorking(false)
    if (!result.ok) { setError(result.error); return }
    const updated = await listInstitutions()
    if (updated.ok) {
      setList(updated.data)
      setSelectedId((previous) => previous || updated.data.institutions?.[0]?.id || '')
    }
    if (action === 'accept') {
      await hydrateAuthentication()
      void refreshClassroomDirectory()
    }
    setNotice(action === 'accept' ? 'Invitation accepted. Your existing Kakshya account is now linked.' : 'Invitation declined.')
  }

  async function addClass(event) {
    event.preventDefault()
    const created = await run(() => createInstitutionClass(selectedId, classDraft), 'Class created. Assign a teacher to begin.')
    if (created) {
      setClassDraft({ name: '', subject: '' })
      setAssignment((current) => ({ ...current, classId: created.id }))
    }
  }

  async function addAssignment(event) {
    event.preventDefault()
    const result = await run(() => assignInstitutionMember(
      selectedId, assignment.classId, assignment.membershipId,
    ), 'Class assignment saved.')
    if (result) setAssignment((current) => ({ ...current, membershipId: '' }))
  }

  async function unassignMember(classId, user) {
    const person = members.find((item) => item.id === user.id)
    if (!person) return
    if (!window.confirm('Remove ' + person.name + ' from this class? Their institution account will remain active.')) return
    await run(() => unassignInstitutionMember(selectedId, classId, person.membership_id),
      'Class assignment removed.')
  }

  async function viewLesson(memoryId) {
    setError('')
    setLesson({ loading: true })
    const result = await getInstitutionLesson(selectedId, memoryId)
    if (result.ok) setLesson(result.data)
    else { setLesson(null); setError(result.error) }
  }

  async function removeMember(member) {
    if (!window.confirm('Remove ' + member.name + ' from this institution and pause their access to its classes?')) return
    const result = await run(() => deactivateInstitutionAccount(selectedId, member.membership_id),
      'Institution access removed.')
    if (result) setIssued(null)
  }

  const members = overview?.members || []
  const classes = overview?.classes || []
  const lessons = overview?.lessons || []
  const activeSessions = overview?.active_sessions || []
  const assignable = members.filter((person) => ['teacher', 'student', 'owner', 'coordinator', 'manager'].includes(person.role))

  return (
    <WorkspaceShell label="Institutions">
      <main className="app-page-enter ui-container-standard ui-page">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-brand"><Building2 size={15} /> Institution workspace</p>
            <h1 className="mt-1 text-[27px] font-semibold tracking-[-0.03em] text-ink">School and institute management</h1>
            <p className="mt-1 text-[13px] text-muted">Manage people and classes. Review the Class Memory that teachers already save.</p>
          </div>
          {overview ? <button type="button" className={secondary} onClick={() => refresh()}><RefreshCw size={14} /> Refresh</button> : null}
        </header>
        {error ? <div role="alert" className="mt-4 rounded-[10px] border border-danger/30 bg-danger-soft p-3 text-[12px] text-danger">{error}</div> : null}
        {notice ? <p role="status" className="mt-3 flex items-center gap-2 text-[12px] font-medium text-success-strong"><CheckCircle2 size={16} /> {notice}</p> : null}
        {loading ? <p role="status" className="mt-5 text-[13px] text-muted"><Loader2 className="mr-2 inline animate-spin" size={16}/> Checking institutions…</p> : null}

        {!loading && list ? (
          <>
            <div className="mt-5 flex flex-wrap items-end gap-3">
              {(list.institutions || []).length ? (
                <FormField label="Your institution">
                  <select aria-label="Select institution" className={field + ' min-w-[230px]'} value={selectedId}
                    onChange={(event) => setSelectedId(event.target.value)}>
                    {list.institutions.map((item) =>
                      <option key={item.id} value={item.id}>{item.name} · {item.role}</option>)}
                  </select>
                </FormField>
              ) : null}
              {list.can_create ? (
                <form onSubmit={addOrganization} className="flex min-w-0 flex-1 flex-wrap items-end gap-2">
                  <div className="min-w-[180px] max-w-[310px] flex-1">
                    <FormField label="Create another institution">
                      <input className={field} value={newOrg} maxLength={180} required minLength={2}
                        onChange={(event) => setNewOrg(event.target.value)} placeholder="Institution name" />
                    </FormField>
                  </div>
                  <button className={primary} type="submit" disabled={working}><Plus size={15}/> Create</button>
                </form>
              ) : null}
            </div>
            {(list.invitations || []).length ? (
              <section className="mt-4 rounded-[12px] border border-brand/25 bg-white p-4" aria-label="Pending institution invitations">
                <h2 className="text-[15px] font-semibold">Invitations for your account</h2>
                <p className="mt-1 text-[12px] text-muted">You decide whether to join. Your personal classes remain separate.</p>
                <div className="mt-2 space-y-2">
                  {list.invitations.map((item) => (
                    <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
                      <span className="text-[13px]">{item.institution_name} · <span className="capitalize">{item.role}</span></span>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" className={secondary} disabled={working}
                          onClick={() => respondToInvite(item.id, 'decline')}>Decline</button>
                        <button type="button" className={primary} disabled={working}
                          onClick={() => respondToInvite(item.id, 'accept')}>Accept invitation</button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}
            {!selectedId && !list.can_create ? (
              <p className="mt-5 rounded-[12px] border border-line bg-white p-5 text-[13px] text-muted">
                You do not administer an institution yet. An approved institution owner can create your managed account, or an administrator can arrange institution access.
              </p>
            ) : null}
          </>
        ) : null}
        {selectedId && !overview && !error ? <p role="status" className="mt-5 text-[13px] text-muted">Loading authorized institution records…</p> : null}
        {overview ? (
          <>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-line bg-white p-4">
              <div>
                <h2 className="text-[20px] font-semibold text-ink">{overview.name}</h2>
                <p className="mt-1 text-[12px] capitalize text-muted"><ShieldCheck size={13} className="mr-1 inline" /> Your role: {overview.role}</p>
              </div>
              <div className="flex flex-wrap gap-5 text-[12px] text-muted">
                <span><b className="text-[18px] text-ink">{members.length}</b> people</span>
                <span><b className="text-[18px] text-ink">{classes.length}</b> classes</span>
                <span><b className="text-[18px] text-ink">{lessons.length}</b> recent saved lessons</span>
              </div>
            </div>

            <div className="mt-4 grid gap-4 xl:grid-cols-2">
              <section className="rounded-[12px] border border-line bg-white p-4 sm:p-5" aria-labelledby="org-members-heading">
                <div className="flex items-center gap-2"><UsersRound size={19} className="text-brand"/><h2 id="org-members-heading" className="text-[17px] font-semibold">Teachers and students</h2></div>
                <p className="mt-1 text-[12px] text-muted">Create a managed Kakshya account. The first password is shown only once and must be changed at sign-in.</p>
                <form onSubmit={addAccount} className="mt-4 grid gap-2 sm:grid-cols-2">
                  <FormField label="Full name"><input className={field} value={account.name} required minLength={2}
                    onChange={(e) => setAccount((v) => ({ ...v, name: e.target.value }))} /></FormField>
                  <FormField label={account.role === 'student' ? 'Email (optional for students)' : 'Email'}><input className={field} value={account.email} required={account.role !== 'student'} type="email"
                    onChange={(e) => setAccount((v) => ({ ...v, email: e.target.value }))} /></FormField>
                  <FormField label="Account role"><select className={field} value={account.role}
                    onChange={(e) => setAccount((v) => ({ ...v, role: e.target.value }))}>
                    <option value="teacher">Teacher</option><option value="student">Student</option>
                    {overview.role === 'owner' ? <option value="coordinator">Coordinator / principal</option> : null}
                  </select></FormField>
                  <div className="flex items-end"><button className={primary + ' w-full'} disabled={working} type="submit"><Plus size={15}/> Create account</button></div>
                </form>

                {issued ? <div role="status" className="mt-3 rounded-[10px] border border-attention/35 bg-attention-soft p-3 text-[12px]">
                  <div className="flex items-center justify-between gap-2"><b>One-time login credentials</b>
                    <button className="focus-ring p-1" aria-label="Dismiss temporary credentials" onClick={() => setIssued(null)} type="button"><X size={16}/></button></div>
                  <p className="mt-1 break-all">{issued.login}</p>
                  <p className="mt-1 break-all font-mono font-semibold">{issued.password}</p>
                  <button type="button" className={secondary + ' mt-2'}
                    onClick={() => navigator.clipboard.writeText(issued.login + '\n' + issued.password)}>
                    <ClipboardCopy size={14} /> Copy credentials
                  </button>
                  <p className="mt-2">Share securely with this person. These credentials cannot be viewed again.</p>
                </div> : null}

                <form onSubmit={inviteAccount} className="mt-4 space-y-2 border-t border-line pt-4" aria-label="Invite existing account">
                  <h3 className="text-[13px] font-semibold">Already on Kakshya?</h3>
                  <p className="text-[12px] text-muted">Invite an existing user without changing their personal classes or password. They must accept in their own account.</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <FormField label="Existing account email"><input className={field} type="email" required
                      value={invite.email} onChange={(e) => setInvite((v) => ({ ...v, email: e.target.value }))} /></FormField>
                    <FormField label="Institution role"><select className={field} value={invite.role}
                      onChange={(e) => setInvite((v) => ({ ...v, role: e.target.value }))}>
                      <option value="teacher">Teacher</option>
                      <option value="student">Student</option>
                      {overview.role === 'owner' ? <option value="coordinator">Coordinator / principal</option> : null}
                    </select></FormField>
                  </div>
                  <button type="submit" className={secondary} disabled={working}>Send invitation</button>
                </form>

                <div className="mt-4 max-h-[280px] divide-y divide-line overflow-y-auto border-t border-line">
                  {members.map((person) => (
                    <div key={person.membership_id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0"><p className="truncate text-[13px] font-semibold">{person.name}</p>
                        <p className="truncate text-[11px] text-muted">{person.email} · {person.role}</p></div>
                      {person.role !== 'owner' && (person.role !== 'coordinator' || overview.role === 'owner') ?
                        <button type="button" disabled={working} onClick={() => removeMember(person)}
                          className="focus-ring shrink-0 rounded-[7px] px-2 py-1.5 text-[11px] font-semibold text-danger hover:bg-danger-soft">Remove</button> : null}
                    </div>
                  ))}
                </div>
              </section>

              <section className="rounded-[12px] border border-line bg-white p-4 sm:p-5" aria-labelledby="org-classes-heading">
                <div className="flex items-center gap-2"><BookOpen size={19} className="text-brand"/><h2 id="org-classes-heading" className="text-[17px] font-semibold">Institution classes</h2></div>
                <p className="mt-1 text-[12px] text-muted">Assign multiple teachers or students to a class. Existing teaching and Class Memory workflows stay unchanged.</p>
                <form onSubmit={addClass} className="mt-4 grid gap-2 sm:grid-cols-2">
                  <FormField label="Class name"><input className={field} required minLength={2} maxLength={180}
                    placeholder="Grade 10 A" value={classDraft.name}
                    onChange={(e) => setClassDraft((v) => ({ ...v, name: e.target.value }))} /></FormField>
                  <FormField label="Subject"><input className={field} maxLength={180} placeholder="Mathematics"
                    value={classDraft.subject}
                    onChange={(e) => setClassDraft((v) => ({ ...v, subject: e.target.value }))} /></FormField>
                  <div className="sm:col-span-2"><button type="submit" className={secondary} disabled={working}><Plus size={15}/> Create class</button></div>
                </form>
                {classes.length && assignable.length ? (
                  <form onSubmit={addAssignment} className="mt-4 grid gap-2 border-t border-line pt-4 sm:grid-cols-2">
                    <FormField label="Assign to class"><select className={field} required
                      value={assignment.classId} onChange={(e) => setAssignment((v) => ({ ...v, classId: e.target.value }))}>
                      <option value="">Select class</option>
                      {classes.filter((c) => c.status === 'active').map((c) => <option key={c.id} value={c.id}>{c.name} · {c.subject}</option>)}
                    </select></FormField>
                    <FormField label="Teacher or student"><select className={field} required
                      value={assignment.membershipId} onChange={(e) => setAssignment((v) => ({ ...v, membershipId: e.target.value }))}>
                      <option value="">Select person</option>
                      {assignable.map((m) => <option key={m.membership_id} value={m.membership_id}>{m.name} · {m.role}</option>)}
                    </select></FormField>
                    <div className="sm:col-span-2"><button type="submit" className={primary} disabled={working}><GraduationCap size={15}/> Assign to class</button></div>
                  </form>
                ) : null}
                <div className="mt-4 max-h-[260px] divide-y divide-line overflow-y-auto border-t border-line">
                  {classes.map((c) => (
                    <div key={c.id} className="py-2.5">
                      <p className="text-[13px] font-semibold">{c.name} <span className="font-normal text-muted">· {c.subject}</span></p>
                      <p className="mt-0.5 text-[11px] text-muted">
                        {c.teachers.length ? c.teachers.map((t) => t.name).join(', ') : 'No teacher assigned'}
                        {' · '}{c.student_count} students
                      </p>
                      {(c.teachers.length || c.students?.length) ? (
                        <details className="mt-2">
                          <summary className="focus-ring cursor-pointer text-[11px] font-semibold text-brand">Manage assigned people</summary>
                          <div className="mt-2 space-y-1.5">
                            {[...c.teachers.map((t) => ({ ...t, classRole: 'Teacher' })),
                              ...(c.students || []).map((t) => ({ ...t, classRole: 'Student' }))].map((user) => (
                              <div key={user.id} className="flex items-center justify-between gap-2 rounded-[7px] bg-subtle px-2.5 py-1.5">
                                <span className="min-w-0 truncate text-[11px]">{user.name} · {user.classRole}</span>
                                <button type="button" disabled={working}
                                  onClick={() => unassignMember(c.id, user)}
                                  className="focus-ring shrink-0 px-2 py-1 text-[11px] font-semibold text-danger">
                                  Unassign
                                </button>
                              </div>
                            ))}
                          </div>
                        </details>
                      ) : null}
                    </div>
                  ))}
                </div>
              </section>
            </div>

            {activeSessions.length ? (
              <section className="mt-4 rounded-[12px] border border-success/30 bg-white p-4 sm:p-5" aria-label="Classes currently in progress">
                <h2 className="text-[16px] font-semibold text-ink">Teaching now</h2>
                <p className="mt-1 text-[12px] text-muted">Sessions currently marked active by Kakshya. This is not a record of physical attendance.</p>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {activeSessions.map((item) => (
                    <div key={item.id} className="rounded-[9px] border border-line bg-[#F9FBFD] px-3 py-2.5">
                      <p className="text-[13px] font-semibold text-ink">{item.class_name} · {item.subject}</p>
                      <p className="mt-1 text-[12px] text-muted">{item.teacher.name} · Started {formatDate(item.started_at)}</p>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            <section className="mt-4 overflow-hidden rounded-[12px] border border-line bg-white" aria-labelledby="org-lessons-heading">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3.5 sm:px-5">
                <div><h2 id="org-lessons-heading" className="text-[17px] font-semibold">Actual teaching activity</h2>
                  <p className="mt-1 text-[12px] text-muted">Completed, verified Class Memory records—not scheduled or assumed lessons. Latest 100.</p></div>
              </div>
              {lessons.length ? <div className="divide-y divide-line">
                {lessons.map((item) => (
                  <button type="button" key={item.id} className="focus-ring flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-subtle sm:px-5"
                    onClick={() => viewLesson(item.id)}>
                    <span className="min-w-0"><span className="block truncate text-[13px] font-semibold text-ink">{item.title}</span>
                      <span className="mt-1 block text-[12px] text-muted">{item.class_name} · {item.subject} · {item.teacher.name}</span>
                      <span className="mt-1 block text-[11px] text-muted">{formatDate(item.ended_at)} · {item.moment_count} moments
                        {item.materials.length ? ' · ' + item.materials.map((m) => m.name).join(', ') : ''}
                      </span></span>
                    <ArrowRight size={17} className="shrink-0 text-brand" />
                  </button>
                ))}
              </div> : <p className="p-5 text-[13px] text-muted">No completed Class Memory records for this institution yet.</p>}
            </section>

            {lesson ? <section className="mt-4 rounded-[12px] border border-brand/25 bg-white p-4 sm:p-5" aria-label="Class Memory oversight detail">
              <div className="flex justify-between gap-2"><h2 className="text-[17px] font-semibold">Saved Class Memory</h2>
                <button type="button" onClick={() => setLesson(null)} aria-label="Close Class Memory detail" className="focus-ring rounded-[7px] p-1.5"><X size={18}/></button></div>
              {lesson.loading ? <p role="status" className="mt-3 text-[12px] text-muted">Loading verified teaching record…</p> : <>
                <p className="mt-2 text-[15px] font-semibold">{lesson.title}</p>
                <p className="mt-1 text-[12px] text-muted">{lesson.class_name} · {lesson.teacher.name} · {formatDate(lesson.ended_at)}</p>
                <h3 className="mt-4 text-[13px] font-semibold">Materials used</h3>
                <p className="mt-1 text-[12px] text-muted">{lesson.materials.length ? lesson.materials.map((m) => m.name).join(' · ') : 'Whiteboard-only lesson or no materials recorded'}</p>
                <h3 className="mt-4 text-[13px] font-semibold">Teaching sequence</h3>
                <ol className="mt-2 max-h-[260px] list-decimal space-y-1 overflow-y-auto pl-6 text-[12px] text-[#42516A]">
                  {lesson.timeline.map((step, index) => <li key={index}>
                    {step.kind === 'whiteboard' ? step.name : step.name + (step.page ? ' · page / slide ' + step.page : '')}
                  </li>)}
                </ol>
                <p className="mt-3 text-[11px] text-muted">Read-only institutional oversight of the existing saved lesson. Private source files and teaching controls are not exposed here.</p>
              </>}
            </section> : null}
          </>
        ) : null}
      </main>
    </WorkspaceShell>
  )
}
