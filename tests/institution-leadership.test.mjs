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
  assert.match(panel, /Invite academic coordinator/)
  assert.match(panel, /No academic coordinator has accepted access yet/)
  assert.match(panel, /Waiting for acceptance/)
  assert.match(panel, /They must accept in their own Institutions workspace/)
  assert.doesNotMatch(panel, /createInstitutionAccount|updateAdminSubscription|createAdminSubscription/)
})

test('owner sees commercial record, not an editable subscription or payment controls', () => {
  const panel = read('src/components/InstitutionLeadershipPanel.jsx')
  const backend = read('backend/classrooms/institution_views.py')
  assert.match(panel, /Subscription on file/)
  assert.match(panel, /Kakshya platform staff manage subscription terms/)
  assert.match(panel, /A plan record does not confirm payment/)
  assert.match(backend, /owner_only = acting_role == InstitutionMembership\.Role\.OWNER/)
  assert.match(backend, /"pending_coordinator_invitations":/)
  assert.match(backend, /"owner_plan_record":/)
  assert.match(backend, /"teacher_seats": owner_plan\.teacher_seats/)
  assert.doesNotMatch(panel, /admin\/subscriptions|card details|Update payment/)
})

test('coordinator has academic actions but cannot appoint coordinators or issue platform plans', () => {
  const panel = read('src/components/InstitutionLeadershipPanel.jsx')
  const api = read('backend/classrooms/institution_views.py')
  assert.match(panel, /Your role: Academic coordinator/)
  assert.match(panel, /Open today's classrooms/)
  assert.match(panel, /Manage classes/)
  assert.match(panel, /Manage people/)
  assert.match(panel, /Only the institution owner appoints coordinators/)
  assert.match(api, /Only owners can add coordinators/)
  assert.match(api, /InstitutionMembership\.Role\.COORDINATOR and not \(/)
  assert.match(api, /role=InstitutionMembership\.Role\.OWNER/)
  assert.match(api, /This coordinator invitation is no longer authorized/)
})
