import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { institutionAccessErrorMessage } from '../src/lib/institutionAccessError.js'
import { getInstitutionApplicantState, normalizeContactPhone, validateInstitutionDraft } from '../src/lib/institutionOnboardingFlow.js'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('school onboarding makes eligibility and the next action explicit', () => {
  const applicant = read('src/components/InstitutionAccessRequestPanel.jsx')
  const page = read('src/pages/InstitutionPage.jsx')
  assert.match(applicant, /Request institution access/)
  assert.match(applicant, /For authorized representatives\. Every request is reviewed\./)
  assert.match(applicant, /About your institution/)
  assert.match(applicant, /function DeclinedRequest/)
  assert.match(applicant, /Update and apply again/)
  assert.match(applicant, /Request reference/)
  assert.match(applicant, /Contact: \{\[record\.contact_email, record\.contact_phone\]/)
  assert.match(applicant, /announceInstitutionRequestChange\(\)/)
  assert.match(applicant, /School or college name/)
  assert.match(applicant, /School contact email/)
  assert.match(applicant, /School contact phone number/)
  assert.match(applicant, /It can differ from your Kakshya login email/)
  assert.match(applicant, /Number of teachers/)
  assert.match(applicant, /Estimate only/)
  assert.match(applicant, /No payment required/)
  assert.match(applicant, /Already part of a school using Kakshya/)
  assert.match(page, /<InstitutionAccessRequestPanel onApproved/)
  assert.match(page, /Already authorized to create an independent teaching workspace/)
  assert.doesNotMatch(page, /You're not an institution administrator yet/)
})

test('a first-time visitor chooses school application or existing-school invitation first', () => {
  const request = read('src/components/InstitutionAccessRequestPanel.jsx')
  const chooser = read('src/components/InstitutionEntryChoice.jsx')
  assert.match(request, /const \[step, setStep\] = useState\('start'\)/)
  assert.match(request, /setStep\('start'\)/)
  assert.match(request, /<InstitutionIntentChooser onApply=/)
  assert.match(request, /onJoin=\{\(\) => setStep\('join'\)\}/)
  assert.match(request, /<JoinInstitutionGuide onBack=\{backToOptions\}/)
  assert.match(request, /step === 'details' \|\| step === 'review'/)
  assert.match(chooser, /Choose your path/)
  assert.match(chooser, /Request institution access/)
  assert.match(chooser, /Join an institution/)
  assert.match(chooser, /How invitations work/)
  assert.match(chooser, /Share your Kakshya login email/)
  assert.match(chooser, /For teachers and staff invited by an institution/)
  assert.match(chooser, /Accept the invitation here/)
  assert.match(chooser, /Check my account email/)
  assert.match(request, /startHeadingRef\.current\?\.focus\(\)/)
  assert.match(request, /function beginApplication\(\)/)
  assert.match(request, /onApply=\{beginApplication\}/)
  assert.match(request, /joinHeadingRef\.current\?\.focus\(\)/)
  assert.match(request, /headingRef=\{joinHeadingRef\}/)
  assert.match(request, /statusError && step !== 'join'/)
  assert.match(request, /Joining an existing school\?/)
  assert.match(request, /showForm \|\| \(!loading && statusError && Boolean\(accountId\)\)/)
  assert.match(chooser, /ref=\{headingRef\} tabIndex=\{-1\}/)
})

test('submission blocks repeat clicks synchronously until the response returns', () => {
  const request = read('src/components/InstitutionAccessRequestPanel.jsx')
  assert.match(request, /const submissionInFlightRef = useRef\(false\)/)
  assert.match(request, /submissionInFlightRef\.current = true/)
  assert.match(request, /submissionInFlightRef\.current = false/)
  assert.match(request, /busy \|\| submissionInFlightRef\.current/)
  assert.match(request, /sequence !== sequenceRef\.current/)
  assert.match(request, /requestInstitutionAccess\(check\.values\)/)
})

test('applicant moves through details, an explicit review, and only then submission', () => {
  const ui = read('src/components/InstitutionAccessRequestPanel.jsx')
  assert.match(ui, /function ApplicationProgress\(\{ step \}\)/)
  assert.match(ui, /Application progress/)
  assert.match(ui, /School details/)
  assert.match(ui, /Review & send/)
  assert.match(ui, /<form onSubmit=\{showReview\}/)
  assert.match(ui, /setStep\('review'\)/)
  assert.match(ui, /step === 'details'/)
  assert.match(ui, /step === 'review'/)
  assert.match(ui, /Review your request/)
  assert.match(ui, /<dl className=/)
  assert.match(ui, /Edit details/)
  assert.match(ui, /Submit request/)
  assert.match(ui, /requestInstitutionAccess\(check\.values\)/)
  assert.match(ui, /validateInstitutionDraft\(\{ name, email, phone, seats, message \}\)/)
  assert.doesNotMatch(ui, /createAdminSubscription|createAdminInstitution/)
})

test('status failures, account switching and submission races fail closed', () => {
  const ui = read('src/components/InstitutionAccessRequestPanel.jsx')
  assert.match(ui, /const showForm = !loading && !statusError/)
  assert.match(ui, /getInstitutionApplicantState/)
  assert.match(ui, /listMyInstitutionAccessRequests/)
  assert.match(ui, /paused new submissions to avoid duplicate applications/)
  assert.match(ui, /setHistory\(\[\]\)/)
  assert.match(ui, /setName\(''\)/)
  assert.match(ui, /setSeats\(''\)/)
  assert.match(ui, /sequence !== sequenceRef\.current/)
  assert.match(ui, /if \(result\.status === 409\)/)
  assert.match(ui, /await refresh\(\)/)
  assert.match(ui, /emailVerified === false/)
  assert.match(ui, /Verify your account email in Settings/)
  assert.match(ui, /Your application is with our team/)
  assert.match(ui, /Awaiting review/)
  assert.match(ui, /Your school is ready/)
})

test('validation rejects malformed requests and normalizes legitimate drafts', () => {
  const draft = validateInstitutionDraft({
    name: '  Hill School  ', email: ' Office@hill.example.org ',
    phone: '+977 9812345678', seats: '12', message: '  Interested in a pilot  ',
  })
  assert.equal(draft.ok, true)
  assert.deepEqual(draft.values, {
    institution_name: 'Hill School',
    contact_email: 'Office@hill.example.org',
    contact_phone: '+9779812345678',
    requested_teacher_seats: 12,
    message: 'Interested in a pilot',
  })
  for (const badSeats of ['', '0', '-1', '501', '1.2', '1e2', 'NaN']) {
    assert.equal(validateInstitutionDraft({
      name: 'Hill School', email: 'office@hill.example.org', phone: '+9779812345678', seats: badSeats,
    }).ok, false, badSeats)
  }
  assert.equal(validateInstitutionDraft({ name: ' ', email: 'bad', phone: '+9779812345678', seats: '5' }).ok, false)
  assert.equal(validateInstitutionDraft({
    name: 'Valid School', email: 'office@hill.example.org', phone: '+9779812345678', seats: '5',
    message: 'x'.repeat(1001),
  }).ok, false)
})

test('phone contact must include country code and survives review and approval', () => {
  assert.equal(normalizeContactPhone('+977 9812345678'), '+9779812345678')
  assert.equal(normalizeContactPhone('+1 (800) 555-1234'), '+18005551234')
  for (const phone of ['', '9812345678', '123', '+977-abcd', '+1234567890123456']) {
    assert.equal(normalizeContactPhone(phone), null, phone)
    const invalid = validateInstitutionDraft({
      name: 'Hill School', email: 'office@hill.example.org', phone, seats: '5',
    })
    assert.equal(invalid.ok, false)
    assert.match(invalid.errors.phone, /country code/)
  }
  const panel = read('src/components/InstitutionAccessRequestPanel.jsx')
  const reviewer = read('src/components/InstitutionAccessReviewPanel.jsx')
  const django = read('backend/operations/institution_onboarding_views.py')
  const migration = read('backend/operations/migrations/0006_institution_contact_phone.py')
  assert.match(panel, /type="tel"/)
  assert.match(panel, /Contact phone/)
  assert.match(panel, /normalizeContactPhone\(phone\)/)
  assert.match(reviewer, /href=\{'tel:' \+ item.contact_phone\}/)
  assert.match(django, /"contact_phone": record.contact_phone/)
  assert.match(django, /contact_phone=phone/)
  assert.match(django, /contact_phone=application.contact_phone/)
  assert.match(migration, /model_name="institutionaccessrequest"/)
  assert.match(migration, /model_name="institution"/)
  assert.match(read('backend/operations/billing_views.py'), /"contact_phone": item.contact_phone/)
})

test('onboarding type and motion stay legible and respect reduced-motion settings', () => {
  const panel = read('src/components/InstitutionAccessRequestPanel.jsx')
  const entry = read('src/components/InstitutionEntryChoice.jsx')
  const css = read('src/index.css')
  assert.match(panel, /A few details to get started/)
  assert.match(panel, /const inputClass = .*text-\[15px\]/)
  assert.match(panel, /const labelClass = .*text-\[14px\]/)
  assert.match(panel, /const helpClass = .*text-\[13px\]/)
  assert.match(panel, /motion-safe:animate-spin/)
  assert.match(panel, /institution-step-enter/)
  assert.match(entry, /institution-step-enter/)
  assert.match(css, /prefers-reduced-motion: no-preference/)
  assert.match(css, /prefers-reduced-motion: reduce/)
  assert.match(css, /animation: institution-step-arrive 220ms/)
})

test('pending states take priority over older approved history', () => {
  assert.equal(getInstitutionApplicantState({ loading: true, history: [], error: '' }), 'loading')
  assert.equal(getInstitutionApplicantState({ loading: false, history: [], error: 'unavailable' }), 'unavailable')
  assert.equal(getInstitutionApplicantState({
    loading: false, error: '', history: [{ status: 'pending' }, { status: 'approved' }],
  }), 'pending')
  assert.equal(getInstitutionApplicantState({
    loading: false, error: '', history: [{ status: 'approved' }],
  }), 'approved')
  assert.equal(getInstitutionApplicantState({ loading: false, error: '', history: [] }), 'applying')
  assert.equal(getInstitutionApplicantState({
    loading: false, error: '', history: [{ status: 'declined' }],
  }), 'declined')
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
  assert.match(institutionAccessErrorMessage(404, { detail: 'Not found.' }), /applications are unavailable right now/)
  assert.match(institutionAccessErrorMessage(502, null), /temporarily unavailable/)
  assert.match(institutionAccessErrorMessage(500, { detail: 'private stack trace' }), /couldn't complete your request/)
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

test('institution requests remain reachable without putting Institutions in every sidebar', () => {
  const institution = read('src/pages/InstitutionPage.jsx')
  const nav = read('src/components/WorkspaceShell.jsx')
  const publicPage = read('src/pages/ForInstitutionsPage.jsx')
  const app = read('src/App.jsx')
  assert.match(institution, /<InstitutionAccessRequestPanel onApproved/)
  assert.match(institution, /Create personal workspace/)
  assert.match(nav, /institutionNavFromDirectory\(result\.data\)/)
  assert.match(nav, /currentInstitutionNavigation\.staff/)
  assert.doesNotMatch(nav, /session\?\.authSource === 'django'[\s\S]*?label: 'Institutions'/)
  assert.match(publicPage, /to="\/institutions"/)
  assert.match(app, /path="\/for-institutions"/)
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
