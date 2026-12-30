import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { institutionNavFromDirectory, institutionNavForAccount } from '../src/lib/institutionNavigation.js'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('ordinary accounts never get institution management just for signing in', () => {
  const empty = institutionNavFromDirectory({ institutions: [], invitations: [] })
  const failedOrMissing = institutionNavFromDirectory(null)
  const student = institutionNavFromDirectory({
    institutions: [{ id: 'a', role: 'student', name: 'School A', is_assigned_teacher: false }],
  })
  for (const state of [empty, failedOrMissing, student]) {
    assert.equal(state.staff, false)
    assert.equal(state.invitations, false)
    assert.deepEqual(state.teachers, [])
  }
})

test('management is visible only for server-confirmed owner, coordinator or manager', () => {
  for (const role of ['owner', 'coordinator', 'manager']) {
    const nav = institutionNavFromDirectory({
      institutions: [{ id: 'a', role, name: 'Hill Academy' }],
    })
    assert.equal(nav.staff, true)
    assert.equal(nav.multipleManaged, false)
  }
  const multi = institutionNavFromDirectory({
    institutions: [{ id: 'a', role: 'owner' }, { id: 'b', role: 'coordinator' }],
  })
  assert.equal(multi.staff, true)
  assert.equal(multi.multipleManaged, true)
})

test('assigned teachers keep only their named institution workspaces', () => {
  const teacher = { id: 'school-one', name: 'Hill Academy', role: 'teacher', is_assigned_teacher: true }
  const nav = institutionNavFromDirectory({
    institutions: [teacher, { id: 'school-two', role: 'teacher', is_assigned_teacher: false }],
  })
  assert.equal(nav.staff, false)
  assert.deepEqual(nav.teachers, [teacher])

  // Dual-role staff retain their personal teaching/PIN destination.
  const combined = institutionNavFromDirectory({
    institutions: [
      { id: 'school-one', name: 'Hill Academy', role: 'owner', is_assigned_teacher: true },
      { id: 'school-two', name: 'Park School', role: 'teacher', is_assigned_teacher: true },
    ],
  })
  assert.equal(combined.staff, true)
  assert.equal(combined.teachers.length, 2)
  assert.equal(combined.teachers[0].id, 'school-one')
  assert.equal(combined.teachers[1].id, 'school-two')
})

test('pending invitations are discoverable without a permanent generic Institutions item', () => {
  const nav = institutionNavFromDirectory({ institutions: [], invitations: [{ id: 'invite-one' }] })
  assert.equal(nav.staff, false)
  assert.equal(nav.invitations, true)
  const shell = read('src/components/WorkspaceShell.jsx')
  assert.match(shell, /currentInstitutionNavigation\.invitations/)
  assert.match(shell, /label: 'Institution invitation'/)
  assert.match(shell, /currentInstitutionNavigation\.staff/)
  assert.match(shell, /currentInstitutionNavigation\.teachers\.map/)
  assert.match(shell, /to: '\/institution-workspace\/'/)
  assert.doesNotMatch(shell, /session\?\.authSource === 'django'\s*\? \[\{ label: 'Institutions'/)
})

test('an account switch cannot show the previous account\'s school or invitation', () => {
  const previous = {
    ...institutionNavFromDirectory({
      institutions: [{ id: 'school-one', name: 'School A', role: 'owner' }],
      invitations: [{ id: 'invitation-one' }],
    }),
    accountId: 'account-a',
  }
  assert.equal(institutionNavForAccount('account-a', previous), previous)
  const switched = institutionNavForAccount('account-b', previous)
  assert.equal(switched.staff, false)
  assert.equal(switched.invitations, false)
  assert.deepEqual(switched.teachers, [])
  assert.equal(institutionNavForAccount(undefined, previous).staff, false)
  const shell = read('src/components/WorkspaceShell.jsx')
  assert.match(shell, /subscribeToAuthChanges\(\(\) => setSession\(getAuthSession\(\)\)\)/)
  assert.match(shell, /institutionNavForAccount\(session\?\.userId, institutionNavigation\)/)
  assert.match(shell, /getAuthSession\(\)\?\.userId !== session\.userId/)
})

test('pending and declined applications have a recoverable status entry', () => {
  const cases = [
    { status: 'pending', expected: true },
    { status: 'declined', expected: true },
    { status: 'approved', expected: false },
  ]
  for (const { status, expected } of cases) {
    const nav = institutionNavFromDirectory(
      { institutions: [], invitations: [] },
      { results: [{ id: 'req-1', status }] },
    )
    assert.equal(nav.activeRequest, expected, status)
    assert.equal(nav.staff, false)
  }
  const pastDecline = institutionNavFromDirectory(
    { institutions: [], invitations: [] },
    { results: [{ id: 'approved', status: 'approved' }, { id: 'older', status: 'declined' }] },
  )
  assert.equal(pastDecline.activeRequest, false)
  const shell = read('src/components/WorkspaceShell.jsx')
  const panel = read('src/components/InstitutionAccessRequestPanel.jsx')
  assert.match(shell, /label: 'Institution request'/)
  assert.match(shell, /listMyInstitutionAccessRequests\(\)/)
  assert.match(shell, /INSTITUTION_REQUESTS_CHANGED/)
  assert.match(panel, /announceInstitutionRequestChange\(\)/)
  assert.match(panel, /latest\?\.status === 'declined'/)
})

test('For Institutions is public, accessible by desktop and mobile, and retains reviewed sign-in flow', () => {
  const app = read('src/App.jsx')
  const landing = read('src/pages/PublicLandingPage.jsx')
  const publicPage = read('src/pages/ForInstitutionsPage.jsx')
  const css = read('src/styles/ForInstitutionsPage.css')
  const auth = read('src/pages/AuthPages.jsx')
  const admin = read('src/pages/AdminSubscriptionsPage.jsx')

  assert.match(app, /path="\/for-institutions" element=\{<ForInstitutionsPage/)
  assert.match(app, /path="\/institutions" element=\{<RequireAuth>/)
  assert.match(landing, /href="#schools"/)
  assert.match(landing, /<section id="schools">[\s\S]*to="\/for-institutions"/)
  assert.match(landing, /aria-label="Public navigation">\s*<SectionLinks/)
  assert.match(landing, /aria-label="Mobile navigation"\s*>\s*\{login\}[\s\S]*?\{boards\}/)
  assert.match(publicPage, /For Institutions/)
  assert.match(publicPage, /Request institution access/)
  assert.match(publicPage, /A clear way to begin/)
  assert.match(publicPage, /We verify your request/)
  assert.match(publicPage, /After approval, set up classes and invite educators/)
  assert.match(publicPage, /does not activate a plan or take payment/)
  assert.doesNotMatch(publicPage, /institution-public-preview|institution-public-start/)
  assert.match(publicPage, /navigation\.staff/)
  assert.match(publicPage, /navigation\.invitations/)
  assert.match(publicPage, /navigation\.activeRequest/)
  assert.match(publicPage, /institutionNavForAccount\(session\?\.userId, institutionNavigation\)/)
  assert.match(publicPage, /to="\/institutions"/)
  assert.match(publicPage, /state=\{\{ from: '\/institutions' \}\}/)
  assert.match(auth, /navigate\(location\.state\?\.from \|\| '\/app'/)
  assert.match(auth, /location\.state\?\.from === '\/institutions'/)
  assert.match(admin, /window\.location\.origin \+ '\/for-institutions'/)
  assert.match(css, /institution-public-process-steps/)
  assert.match(css, /@media \(max-width: 580px\)/)
  assert.match(css, /prefers-reduced-motion: reduce/)
  assert.doesNotMatch(publicPage, /instant access|approved automatically|Create a school instantly/i)
})

test('platform review stays protected by the backend rather than sidebar visibility', () => {
  const backend = read('backend/operations/institution_onboarding_views.py')
  assert.match(backend, /class MyInstitutionAccessRequestsView\(APIView\):[\s\S]*?permission_classes = \[IsAuthenticated\]/)
  assert.match(backend, /class AdminInstitutionAccessDecisionView\(APIView\):[\s\S]*?permission_classes = \[IsAdminUser\]/)
  assert.match(backend, /authority_verified/)
})
