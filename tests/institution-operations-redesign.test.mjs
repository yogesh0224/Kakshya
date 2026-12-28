import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { institutionReadiness, latestInstitutionGrant, indexLatestInstitutionGrants, institutionReadinessFromGrant } from '../src/lib/institutionReadiness.js'

const institution = (extra = {}) => ({
  id: 'school-1', name: 'Marathon Studies', active: true,
  teacher_count: 1,
  owner: { id: 'user-1', name: 'Principal', email: 'principal@example.test' },
  ...extra,
})
const grant = (extra = {}) => ({
  id: 'grant-1', target_type: 'institution', target: { id: 'school-1' },
  plan: 'institution', status: 'active', teacher_seats: 3,
  starts_at: '2026-01-01T00:00:00Z',
  ends_at: '2027-01-01T00:00:00Z',
  updated_at: '2026-11-10T10:00:00Z', ...extra,
})
const now = Date.parse('2026-11-19T00:00:00Z')
const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('operator can distinguish active institution with no recorded plan', () => {
  const state = institutionReadiness(institution(), [], now)
  assert.equal(state.accessLabel, 'No grant recorded')
  assert.equal(state.needsAttention, true)
  assert.deepEqual(state.problems, ['No grant recorded'])
})

test('missing owner is an issue even if a plan is recorded', () => {
  const state = institutionReadiness(institution({ owner: null }), [grant()], now)
  assert.equal(state.accessLabel, 'Grant recorded')
  assert.deepEqual(state.problems, ['Owner not assigned'])
})

test('subscription statuses and term bounds are not confused with operating status', () => {
  assert.equal(institutionReadiness(institution(), [grant({ status: 'trialing' })], now).accessLabel, 'Pilot recorded')
  assert.equal(institutionReadiness(institution(), [grant({ ends_at: '2026-11-01T00:00:00Z' })], now).accessLabel, 'Grant term ended')
  assert.equal(institutionReadiness(institution(), [grant({ starts_at: '2026-12-01T00:00:00Z' })], now).accessLabel, 'Grant begins later')
  assert.equal(institutionReadiness(institution(), [grant({ status: 'paused' })], now).accessLabel, 'Grant paused')
  const paused = institutionReadiness(institution({ active: false }), [grant()], now)
  assert.deepEqual(paused.problems, ['Institution paused'])
})

test('latest explicit plan record wins and individual plans cannot leak into institutions', () => {
  const results = [grant(), grant({ id: 'grant-2', status: 'paused', updated_at: '2026-11-18T00:00:00Z' }), {
    ...grant({ id: 'personal', updated_at: '2026-11-19T10:00:00Z' }),
    target_type: 'user', target: { id: 'school-1' },
  }]
  assert.equal(latestInstitutionGrant('school-1', results)?.id, 'grant-2')
  assert.equal(institutionReadiness(institution(), results, now).accessLabel, 'Grant paused')
})

test('teacher seat excess is visible without changing authorization', () => {
  const state = institutionReadiness(institution({ teacher_count: 5 }), [grant()], now)
  assert.ok(state.problems.includes('Teacher seats exceeded'))
  assert.equal(state.teacherCount, 5)
  assert.equal(state.seatCount, 3)
})

test('operations UI is task-based and keeps manual tools behind admin route', () => {
  const page = read('src/pages/AdminSubscriptionsPage.jsx')
  const detail = read('src/components/InstitutionDetailPanel.jsx')
  const app = read('src/App.jsx')
  assert.match(page, /title=\{view === 'requests'/)
  assert.match(page, /Review requests/)
  assert.match(read('src/components/ProviderDirectory.jsx'), /Find an institution/)
  assert.match(page, /Institution subscriptions/)
  assert.match(app, /<AdminPlansPage/)
  assert.match(app, /classes\/plans.*Navigate replace/)
  assert.match(read('src/pages/AdminPlansPage.jsx'), /fetchPlanDirectory/)
  assert.match(page, /institution.id === manage/)
  assert.match(page, /<InstitutionDetailPanel/)
  assert.doesNotMatch(page, /const navItems =/)
  assert.doesNotMatch(page, /What needs action/)
  assert.doesNotMatch(page, /<Metric/)
  assert.match(detail, /Next: Assign an owner/)
  assert.match(detail, /Next: Set up a subscription/)
  assert.match(detail, /'Overview', 'Teachers', 'Classes', 'Students', 'Subscription'/)
  assert.match(detail, /<InstitutionRoster/)
  assert.match(detail, /embedded org=\{institution.id\}/)
  assert.match(detail, /Assign verified owner/)
  assert.match(detail, /Review and save terms/)
  assert.match(app, /AdminSubscriptionsLegacyPage/)
  assert.match(app, /subscriptions\/legacy/)
})

test('owner assignment requires verified confirmation and audit on the server', () => {
  const backend = read('backend/operations/institution_onboarding_views.py')
  assert.match(backend, /class AdminInstitutionOwnerProvisionView\(APIView\)/)
  assert.match(backend, /permission_classes = \[IsAdminUser\]/)
  assert.match(backend, /select_for_update/)
  assert.match(backend, /verified_contact\(user\)/)
  assert.match(backend, /authority_verified/)
  assert.match(backend, /institution.owner_assigned/)
})

test('operator can add a school through clear request instructions without bypassing review', () => {
  const page = read('src/pages/AdminSubscriptionsPage.jsx')
  const shell = read('src/components/AdminShell.jsx')
  assert.match(page, /Add institution/)
  assert.match(page, /Copy request page link/)
  assert.match(page, /Representative signs in/)
  assert.match(page, /They open For Institutions and request access/)
  assert.match(page, /window\.location\.origin \+ '\/for-institutions'/)
  assert.match(page, /You approve it in Review requests/)
  assert.doesNotMatch(page, /const navItems =/)
  assert.match(shell, /label: 'Institutions', to: '\/staff-console-9f3c2a71\/subscriptions'/)
  assert.doesNotMatch(shell, /Plans & institutions/)
})

test('empty review queue has one helpful state, not two dead-end panels', () => {
  const reviewer = read('src/components/InstitutionAccessReviewPanel.jsx')
  const page = read('src/pages/AdminSubscriptionsPage.jsx')
  assert.match(reviewer, /records\.length === 0/)
  assert.match(reviewer, /No requests waiting/)
  assert.doesNotMatch(reviewer, /You're up to date/)
  assert.match(page, /Institution unavailable/)
  assert.doesNotMatch(page, /Select an institution/)
})

test('linear grant selection and indexed readiness match legacy stable ordering', () => {
  const previous = (id, rows) => rows.filter((item) =>
    item?.target_type === 'institution' && String(item.target?.id) === String(id)
  ).slice().sort((a, b) => {
    const stamp = (entry) => Date.parse(entry?.updated_at || entry?.created_at || '') || 0
    return stamp(b) - stamp(a)
  })[0] || null
  const rows = [
    null, grant({ id: 'older', updated_at: '1969-01-01T00:00:00Z' }),
    grant({ id: 'invalid', target: { id: 7 }, updated_at: 'invalid' }),
    grant({ id: 'fallback', target: { id: '7' }, updated_at: '', created_at: '2026-11-17T00:00:00Z' }),
    grant({ id: 'same-time', target: { id: 7 }, updated_at: '2026-11-17T00:00:00Z' }),
    grant({ id: 'user', target_type: 'user', target: { id: 7 }, updated_at: '2026-11-18T00:00:00Z' }),
    grant({ id: 'newest', status: 'paused' }),
    grant({ id: 'same-newest', status: 'active' }),
    grant({ id: 'missing-target', target: null, updated_at: '' }),
  ]
  for (const source of [rows, [...rows].reverse(), []]) {
    const original = source.slice()
    const index = indexLatestInstitutionGrants(source)
    for (const id of ['school-1', 7, '7', 'unknown', undefined]) {
      const expected = previous(id, source)
      assert.equal(latestInstitutionGrant(id, source), expected)
      assert.equal(index.get(String(id))?.grant || null, expected)
      assert.deepEqual(
        institutionReadinessFromGrant(institution({ id }), index.get(String(id))?.grant, now),
        institutionReadiness(institution({ id }), source, now)
      )
    }
    assert.deepEqual(source, original)
  }
})

test('index visits subscription entries once for many institutions', () => {
  let reads = 0
  const rows = Array.from({ length: 1000 }, (_, i) => ({
    ...grant({ id: 'grant-' + i, target: { id: 'school-' + (i % 100) } }),
    get target_type() { reads++; return 'institution' },
  }))
  const index = indexLatestInstitutionGrants(rows)
  assert.equal(index.size, 100)
  for (let i = 0; i < 100; i++) {
    assert.equal(index.get('school-' + i).grant.id, 'grant-' + i)
  }
  assert.equal(reads, rows.length)
  const page = read('src/pages/AdminSubscriptionsPage.jsx')
  assert.match(page, /const latestByInstitution = indexLatestInstitutionGrants\(subscriptions\)/)
  assert.match(page, /institutionReadinessFromGrant\(institution, latestByInstitution\.get\(String\(institution.id\)\)/)
})
