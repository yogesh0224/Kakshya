import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('requesting institution access cannot create an owned subscription in the browser', () => {
  const applicant = read('src/components/InstitutionAccessRequestPanel.jsx')
  const api = read('src/lib/institutionApi.js')
  assert.match(applicant, /Request review — no payment/)
  assert.match(applicant, /Awaiting review/)
  assert.match(applicant, /listMyInstitutionAccessRequests/)
  assert.match(applicant, /requestInstitutionAccess\(\{/)
  assert.match(applicant, /Verify your account email in Settings/)
  assert.match(api, /\/api\/institution-access\/requests\//)
  assert.doesNotMatch(applicant, /createAdminSubscription|createAdminInstitution/)
})

test('platform operator sees one reviewed activation workflow and explicit no-payment warning', () => {
  const panel = read('src/components/InstitutionAccessReviewPanel.jsx')
  const admin = read('src/pages/AdminSubscriptionsPage.jsx')
  assert.match(admin, /<InstitutionAccessReviewPanel onProcessed=\{refresh\}/)
  assert.match(admin, /subscriptions\/legacy/)
  const legacy = read('src/pages/AdminSubscriptionsLegacyPage.jsx')
  assert.match(legacy, /Advanced: manually create institution or subscription records/)
  assert.match(panel, /Approve and issue access/)
  assert.match(panel, /Decline/)
  assert.match(panel, /authority_verified: true/)
  assert.match(panel, /It does NOT collect payment or automatically stop access at expiry/)
  assert.match(panel, /independently verified this applicant/)
  assert.match(panel, /requested_teacher_seats/)
})

test('request and review surfaces clear private data on account changes', () => {
  const applicant = read('src/components/InstitutionAccessRequestPanel.jsx')
  const operator = read('src/components/InstitutionAccessReviewPanel.jsx')
  for (const source of [applicant, operator]) {
    assert.match(source, /subscribeToAuthChanges/)
    assert.match(source, /getAuthSession\(\)\?\.userId/)
    assert.match(source, /setHistory\(\[\]\)|setRecords\(\[\]\)/)
  }
})

test('institution requests are discoverable to authenticated accounts', () => {
  const institution = read('src/pages/InstitutionPage.jsx')
  const nav = read('src/components/WorkspaceShell.jsx')
  assert.match(institution, /<InstitutionAccessRequestPanel onApproved/)
  assert.match(institution, /Create a personal teaching-management workspace/)
  assert.match(nav, /session\?\.authSource === 'django'[\s\S]*?Institutions/)
})

test('all onboarding server writes use explicit authentication and auditable approval', () => {
  const api = read('backend/operations/institution_onboarding_views.py')
  const routes = read('backend/operations/urls.py')
  assert.match(api, /class MyInstitutionAccessRequestsView\(APIView\):[\s\S]*permission_classes = \[IsAuthenticated\]/)
  assert.match(api, /class AdminInstitutionAccessDecisionView\(APIView\):[\s\S]*permission_classes = \[IsAdminUser\]/)
  assert.match(api, /User\.objects\.select_for_update/)
  assert.match(api, /InstitutionMembership\.objects\.create\(/)
  assert.match(api, /Subscription\.objects\.create\(/)
  assert.match(api, /record_admin_action\(/)
  assert.match(api, /verify.*authority|authority_verified/)
  assert.match(routes, /institution-requests\//)
})
