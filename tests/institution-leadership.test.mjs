import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { institutionStartTab, canAppointAcademicCoordinator } from '../src/lib/institutionLeadership.js'
import { peopleDirectory, memberRoleLabel } from '../src/lib/institutionPeople.js'
import { firstClassSetup } from '../src/lib/institutionFirstClass.js'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('school owner goes to oversight, academic coordinator opens classroom operations', () => {
  assert.equal(institutionStartTab('owner'), 'overview')
  assert.equal(institutionStartTab('coordinator'), 'classroom')
  assert.equal(institutionStartTab('manager'), 'overview')
  assert.equal(institutionStartTab(undefined), 'overview')
  assert.equal(canAppointAcademicCoordinator('owner'), true)
  for (const role of ['coordinator', 'teacher', 'student', 'manager', undefined]) {
    assert.equal(canAppointAcademicCoordinator(role), false)
  }
})

test('principal can delegate through existing invitation, not create silent privileges', () => {
  const page = read('src/pages/InstitutionPage.jsx')
  const panel = read('src/components/InstitutionLeadershipPanel.jsx')
  assert.match(page, /institutionStartTab\(selectedOrganization\?\.role\)/)
  assert.match(page, /setInvite\(\{ email: '', role: 'coordinator' \}\)/)
  assert.match(page, /openModal\('invite-person'\)/)
  assert.match(page, /canAppointAcademicCoordinator\(overview\?\.role\)/)
  assert.match(page, /delegatingCoordinator/)
  assert.match(page, /Invite academic coordinator/)
  assert.match(page, /The coordinator must accept in their own Kakshya account/)
  const managedAccountForm = page.split("{modal === 'create-person' ? <form")[1]?.split('</form>')[0]
  const invitationForm = page.split("{modal === 'invite-person' ? <form")[1]?.split('</form>')[0]
  assert.ok(managedAccountForm, 'managed-account form exists')
  assert.ok(invitationForm, 'existing-account invitation form exists')
  assert.doesNotMatch(managedAccountForm, /value="coordinator"/)
  assert.match(invitationForm, /value="coordinator"/)
  assert.match(page, /Academic coordinators must be invited through an existing Kakshya account/)
  assert.match(panel, /Invite coordinator/)
  assert.match(panel, /No academic coordinator yet/)
  assert.match(panel, /Invitation pending/)
  assert.match(panel, /View pending invitations/)
  assert.doesNotMatch(panel, /createInstitutionAccount|updateAdminSubscription|createAdminSubscription/)
})

test('owner sees commercial record, not an editable subscription or payment controls', () => {
  const panel = read('src/components/InstitutionLeadershipPanel.jsx')
  const backend = read('backend/classrooms/institution_views.py')
  assert.match(panel, /Subscription details/)
  assert.match(panel, /Kakshya staff manage subscription terms/)
  assert.match(panel, /Recorded status does not confirm payment/)
  assert.match(backend, /owner_only = acting_role == InstitutionMembership\.Role\.OWNER/)
  assert.match(backend, /"pending_coordinator_invitations":/)
  assert.match(backend, /"owner_plan_record":/)
  assert.match(backend, /"teacher_seats": owner_plan\.teacher_seats/)
  assert.doesNotMatch(panel, /admin\/subscriptions|card details|Update payment/)
})

test('coordinator has academic actions but cannot appoint coordinators or issue platform plans', () => {
  const panel = read('src/components/InstitutionLeadershipPanel.jsx')
  const api = read('backend/classrooms/institution_views.py')
  assert.match(panel, /Academic coordinator/)
  assert.match(panel, /Today’s teaching/)
  assert.match(panel, /title="Classes"/)
  assert.match(panel, /title="People"/)
  assert.match(panel, /Only the institution owner appoints coordinators/)
  assert.match(api, /Only owners can add coordinators/)
  assert.match(api, /if role == InstitutionMembership\.Role\.COORDINATOR:/)
  assert.match(api, /staff_membership\(request\.user, org\)\.role != InstitutionMembership\.Role\.OWNER/)
  assert.match(api, /role=InstitutionMembership\.Role\.OWNER/)
  assert.match(api, /This invitation is no longer authorized/)
  assert.match(api, /Invite the existing Kakshya account as an academic coordinator/)
})

test('owner landing exposes tasks and consistent section navigation without empty history', () => {
  const page = read('src/pages/InstitutionPage.jsx')
  const panel = read('src/components/InstitutionLeadershipPanel.jsx')
  const sidebar = read('src/components/WorkspaceShell.jsx')
  assert.match(page, /\{selectedOrganization \? \([\s\S]*?aria-label="Institution sections"/)
  assert.doesNotMatch(page, /activeTab !== 'overview' \|\| !\['owner', 'coordinator'\]/)
  assert.match(page, /\{lessons\.length \? \(/)
  assert.doesNotMatch(page, /No saved lessons yet/)
  assert.match(panel, /Academic leadership/)
  assert.match(panel, /Manage school/)
  for (const action of ['onRoster(item.id)', 'onTimetable(item.id)', 'onClick={onOpenClassrooms}']) {
    assert.ok(panel.includes(action), action)
  }
  assert.match(panel, /classCount > 3/)
  assert.match(panel, /members.length === 1/)
  assert.match(panel, /<details[^>]*>/)
  assert.match(panel, /Subscription details/)
  assert.match(sidebar, /Teaching at/)
  assert.doesNotMatch(sidebar, /Your institutions/)
})

test('people directory distinguishes institution role, account status and local pagination', () => {
  const members = Array.from({length: 53}, (_,i) => ({
    membership_id: String(i), name: 'Person ' + String(i).padStart(2,'0'),
    email: 'person' + i + '@example.test', role: i === 0 ? 'owner' : i < 30 ? 'teacher' : 'student',
    active: true, is_active: i !== 1
  }))
  members.push({membership_id:'removed', name:'Removed', role:'teacher', active:false, is_active:true})
  const all = peopleDirectory(members)
  assert.equal(all.total, 53)
  assert.equal(all.rows.length,25)
  assert.equal(all.pageCount,3)
  assert.equal(peopleDirectory(members,{page:99}).last,53)
  assert.equal(peopleDirectory(members,{role:'teacher',status:'inactive'}).rows[0].membership_id,'1')
  assert.equal(peopleDirectory(members,{role:'leadership'}).total,1)
  assert.equal(peopleDirectory(members,{query:'PERSON3@EXAMPLE.TEST'}).total,1)
  assert.equal(peopleDirectory(members,{query:'not present'}).first,0)
  assert.equal(memberRoleLabel('coordinator'),'Academic coordinator')
  assert.equal(members.length,54)
})
test('owner leadership is optional and people access changes are deliberately contextual', () => {
  const panel = read('src/components/InstitutionLeadershipPanel.jsx')
  const page = read('src/pages/InstitutionPage.jsx')
  assert.ok(panel.indexOf('aria-label="Manage school"') < panel.indexOf('aria-labelledby="academic-team-heading"'))
  assert.match(panel, /You can manage the school yourself/)
  assert.match(panel, /person\.is_active === true/)
  assert.match(page, /Create account/)
  assert.match(page, /Invite existing account/)
  assert.match(page, /aria-label="Filter by institution role"/)
  assert.match(page, /memberAction === person\.membership_id/)
  assert.match(page, /Their personal Kakshya account remains/)
  assert.match(page, /peopleWritesDisabled = working \|\| refreshing \|\| Boolean\(refreshError\)/)
  assert.match(page, /setPersonQuery\(''\); setPersonRole\('all'\); setPersonStatus\('all'\); setPersonPage\(1\); setMemberAction\(''\)/)
})

test('first classroom setup follows verified records without claiming live readiness', () => {
  const teacher = { id: 't', active: true, is_active: true, assignment_eligibility: { allowed: true, role: 'teacher' } }
  const klass = { id: 'c', status: 'active', teachers: [] }
  const overview = { role: 'owner', members: [], classes: [] }
  assert.equal(firstClassSetup(overview).next, 'create-class')
  assert.equal(firstClassSetup({ ...overview, classes: [klass] }).next, 'people')
  assert.equal(firstClassSetup({ ...overview, classes: [klass], members: [teacher] }).next, 'assign-teacher')
  const assigned = { ...klass, teachers: [{ id: 't' }] }
  assert.equal(firstClassSetup({ ...overview, classes: [assigned], members: [teacher] }).next, 'classrooms')
  assert.equal(firstClassSetup({ ...overview, classes: [assigned], members: [{ ...teacher, is_active: false }] }).hasAssignedTeacher, false)
  assert.equal(firstClassSetup({ ...overview, classes: [{ ...assigned, status: 'archived' }], members: [teacher] }).hasClass, false)
  assert.equal(firstClassSetup({ ...overview, role: 'teacher' }), null)
  assert.equal(firstClassSetup({ ...overview, members: [{}] }), null)
  assert.equal(firstClassSetup({ ...overview, classes: [{ id: 'c' }] }), null)
})

test('owner and coordinator use existing guarded setup actions', () => {
  const page = read('src/pages/InstitutionPage.jsx')
  const guide = read('src/components/InstitutionFirstClassGuide.jsx')
  assert.match(page, /<InstitutionFirstClassGuide overview=\{overview\} disabled=\{peopleWritesDisabled\}/)
  assert.match(page, /onCreateClass=\{\(\) => openModal\('create-class'\)\}/)
  assert.match(guide, /disabled \? null : firstClassSetup\(overview\)/)
  assert.match(guide, /Room connection, schedule, PIN and saved lesson are not verified/)
  assert.doesNotMatch(guide, /createInstitutionClass\(|assignInstitutionMember\(/)
})


test('institution invitation acceptance locks the organization before the invite and validates stored role', () => {
  const api = readFileSync(new URL('../backend/classrooms/institution_views.py', import.meta.url), 'utf8')
  const answer = api.slice(api.indexOf('class InstitutionInvitationAnswerView'), api.indexOf('class InstitutionOverviewView'))
  const locate = answer.indexOf('InstitutionInvitation.objects.only("institution_id")')
  const lockOrg = answer.indexOf('Institution.objects.select_for_update()')
  const lockInvite = answer.indexOf('InstitutionInvitation.objects.select_for_update()')
  const role = answer.indexOf('if invitation.role not in INVITABLE_ROLES:')
  const issuer = answer.indexOf('issuer_roles =')
  const write = answer.indexOf('InstitutionMembership.objects.update_or_create(')
  assert.ok(locate >= 0 && locate < lockOrg && lockOrg < lockInvite && lockInvite < role && role < issuer && issuer < write)
  assert.match(answer, /id=invitation_id, user=request.user, institution=org/)
  assert.match(answer, /not org\.active/)
  assert.match(answer, /invitee = get_object_or_404\(User, pk=request.user.pk\)/)
  assert.match(answer, /not verified_current_account_email\(invitee\)/)
  assert.equal((answer.match(/Institution\.objects\.select_for_update\(\)/g) || []).length, 1)
  const create = api.slice(api.indexOf('class InstitutionClassListCreateView'), api.indexOf('class InstitutionClassAssignmentView'))
  assert.ok(create.indexOf('Institution.objects.select_for_update()') < create.indexOf('require_staff(request, org)'))
})


test('each invitation offer has a new ID and stale responses require a fresh explicit action', () => {
  const api = read('backend/classrooms/institution_views.py')
  const issue = api.slice(api.indexOf('class InstitutionInviteExistingView'), api.indexOf('class InstitutionInvitationAnswerView'))
  assert.ok(issue.indexOf('Institution.objects.select_for_update()') < issue.indexOf('InstitutionInvitation.objects.select_for_update()'))
  assert.match(issue, /invitation_id = uuid4\(\)/)
  assert.match(issue, /\.create\(\s*id=invitation_id, institution=org, user=user, \*\*values/)
  assert.match(issue, /\.update\(id=invitation_id, created_at=now, \*\*values\)/)
  assert.doesNotMatch(issue, /InstitutionInvitation\.objects\.update_or_create/)
  const page = read('src/pages/InstitutionPage.jsx')
  const answer = page.slice(page.indexOf('async function respondToInvite('), page.indexOf('async function addClass('))
  assert.match(answer, /if \(result.status === 404\)[\s\S]*?filter\(item => item.id !== id\)[\s\S]*?await listInstitutions\(\)/)
  assert.match(answer, /Review any current invitation before responding/)
  assert.equal((answer.match(/await answerInstitutionInvitation\(/g) || []).length, 1)
})

// Previous offers do not have a provable destination snapshot. Keep these
// pending offers visible without requesting the invitee’s current email.
test('pending leadership offers support redacted legacy destinations', () => {
  const panel = read('src/components/InstitutionLeadershipPanel.jsx')
  assert.match(panel, /pendingInvitations\.filter\(\(item\) => item\?\.id\)/)
  assert.match(panel, /item\.email \|\| 'Earlier invitation'/)
  const backend = read('backend/classrooms/institution_views.py')
  assert.match(backend, /"email": invitation\.invited_email/)
  assert.doesNotMatch(backend, /"email": invitation\.user\.email/)
})
