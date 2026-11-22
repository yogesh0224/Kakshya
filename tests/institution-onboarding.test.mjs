import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { institutionAccessErrorMessage } from '../src/lib/institutionAccessError.js'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('requesting institution access cannot create an owned subscription in the browser', () => {
  const applicant = read('src/components/InstitutionAccessRequestPanel.jsx')
  const api = read('src/lib/institutionApi.js')
  assert.match(applicant, /Submit for review/)
  assert.match(applicant, /awaiting review/)
  assert.match(applicant, /listMyInstitutionAccessRequests/)
  assert.match(applicant, /requestInstitutionAccess\(\{/)
  assert.match(applicant, /Verify your account email in Settings/)
  assert.match(api, /\/api\/institution-access\/requests\//)
  assert.doesNotMatch(applicant, /createAdminSubscription|createAdminInstitution/)
})

test('application status is checked before a user can submit and UI stays compact', () => {
  const applicant = read('src/components/InstitutionAccessRequestPanel.jsx')
  const page = read('src/pages/InstitutionPage.jsx')
  assert.match(applicant, /const showForm = !loading && !statusError/)
  assert.match(applicant, /paused new submissions to avoid duplicate applications/)
  assert.match(applicant, /if \(result\.status === 409\)/)
  assert.match(applicant, /<details className=/)
  assert.match(applicant, /Number of teachers/)
  assert.match(applicant, /Submit for review/)
  assert.match(applicant, /setName\(''\)/)
  assert.match(applicant, /setHistory\(\[\]\)/)
  assert.match(page, /<InstitutionAccessRequestPanel onApproved/)
  assert.match(page, /<details className="group mt-5 max-w-\[1080px\]/)
  assert.match(page, /Already authorized to create an independent teaching workspace\?/)
  assert.doesNotMatch(page, /You're not an institution administrator yet/)
  assert.doesNotMatch(page, /autoFocus required minLength=\{2\} maxLength=\{180\}/)
})

test('first-time institution setup explains eligibility, contact details, and review', () => {
  const applicant = read('src/components/InstitutionAccessRequestPanel.jsx')
  const page = read('src/pages/InstitutionPage.jsx')
  assert.match(applicant, /Bring your school to Kakshya/)
  assert.match(applicant, /lg:grid-cols-/)
  assert.match(applicant, /<ReviewSteps\/>/)
  assert.match(applicant, /School details/)
  assert.match(applicant, /principals, owners or staff authorized to represent a school/)
  assert.match(applicant, /School or college name/)
  assert.match(applicant, /Official school contact email/)
  assert.match(applicant, /different[\s\S]*from your personal Kakshya login email/)
  assert.match(applicant, /Number of teachers/)
  assert.match(applicant, /Estimate only/)
  assert.match(applicant, /aria-describedby="institution-email-help"/)
  assert.match(applicant, /setSeats\(''\)/)
  assert.match(applicant, /What happens after you submit/)
  assert.match(applicant, /Joining a school that already uses Kakshya/)
  assert.match(applicant, /emailVerified === false/)
  assert.match(page, /\(!list \|\| loading \|\| organizations.length > 0\)/)
  assert.match(page, /Already authorized to create an independent teaching workspace/)
  assert.doesNotMatch(page, /Need a separate personal workspace\?/)
})

test('platform staff are directed to review applications, not applicant self-service', () => {
  const page = read('src/pages/InstitutionPage.jsx')
  assert.match(page, /const isPlatformStaff = Boolean\(getAuthSession\(\)\?\.isStaff\)/)
  assert.match(page, /!organizations.length && isPlatformStaff/)
  assert.match(page, /Institution applications/)
  assert.match(page, /Review school applications/)
  assert.match(page, /to="\/staff-console-9f3c2a71\/subscriptions"/)
  assert.match(page, /!organizations.length && canCreate && !isPlatformStaff/)
})

test('institution request errors distinguish deployment, server, and verification failures', () => {
  assert.match(institutionAccessErrorMessage(404, { detail: 'Not found.' }), /not available on this deployment/)
  assert.match(institutionAccessErrorMessage(502, null), /temporarily unavailable/)
  assert.match(institutionAccessErrorMessage(500, { detail: 'private stack trace' }), /server error/)
  assert.doesNotMatch(institutionAccessErrorMessage(500, { detail: 'private stack trace' }), /private stack trace/)
  assert.match(institutionAccessErrorMessage(401, null), /session has expired/)
  assert.equal(
    institutionAccessErrorMessage(403, { detail: 'Verify your Kakshya account email.' }),
    'Verify your Kakshya account email.',
  )
  assert.equal(
    institutionAccessErrorMessage(400, { detail: 'Choose between 1 and 500 teacher seats.' }),
    'Choose between 1 and 500 teacher seats.',
  )
  assert.match(read('src/lib/institutionApi.js'), /status: response\.status/)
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
  assert.match(institution, /Create personal workspace/)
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
