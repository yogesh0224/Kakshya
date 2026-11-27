import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { institutionStartTab, canAppointAcademicCoordinator } from '../src/lib/institutionLeadership.js'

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
  assert.match(panel, /Who manages your classes\?/)
  assert.match(panel, /Manage school/)
  for (const title of ['People', 'Classes', 'Classrooms']) {
    assert.ok(panel.includes('title="' + title + '"'), title)
  }
  assert.match(panel, /<details[^>]*>/)
  assert.match(panel, /Subscription details/)
  assert.match(sidebar, /Teaching at/)
  assert.doesNotMatch(sidebar, /Your institutions/)
})
