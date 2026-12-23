import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('Library clears sensitive state on account changes and fences pending I/O', () => {
  const page = read('src/pages/LibraryPage.jsx')
  assert.match(page, /subscribeToAuthChanges\(\(\) => \{/)
  assert.match(page, /authVersion\.current \+= 1/)
  for (const reset of ["setResources([])", "setShareId('')", "setManageId('')", "setStorageUsage(null)"]) {
    assert.ok(page.includes(reset), reset)
  }
  assert.match(page, /startedVersion !== authVersion\.current/)
  assert.match(page, /const result = await uploadLibraryAsset\(file\)[\s\S]*?if \(startedVersion !== authVersion\.current\) return/)
  assert.match(page, /const result = await deleteLibraryAsset\(item\.assetId\)[\s\S]*?if \(startedVersion !== authVersion\.current\) return/)
  assert.match(page, /shareResourceWithClass\(classItem\.id, resource, visibility\)[\s\S]*?if \(startedVersion !== authVersion\.current\) return/)
})

test('teaching workspace invalidates PIN and stale QR responses on account changes', () => {
  const page = read('src/pages/InstitutionTeacherWorkspacePage.jsx')
  assert.match(page, /subscribeToAuthChanges\(\(\) => \{/)
  assert.match(page, /authEpoch\.current \+= 1/)
  assert.match(page, /pinRequestVersion\.current \+= 1/)
  for (const reset of ["setPrivatePin('')", "setPinIssued(false)", "setData(null)", "setScanner(false)"]) {
    assert.ok(page.includes(reset), reset)
  }
  assert.match(page, /const currentScope = \(\) => getAuthSession\(\)\?\.userId/)
  assert.match(page, /const isCurrent = \(epoch, account\) => epoch === authEpoch\.current && account === currentScope\(\)/)
  assert.match(page, /const startedEpoch = authEpoch\.current, account = currentScope\(\)\s+setLoading/)
  assert.match(page, /getInstitutionTeacherWorkspace\(orgId\)\.then\(\(result\) => \{\s*if \(!alive \|\| !isCurrent\(startedEpoch, account\)\) return/)
  assert.match(page, /const result = await resolveManualShiftCode\(manualCode\)\s*if \(!isCurrent\(startedEpoch, account\) \|\| ticket !== manualVersion\.current\) return/)
  assert.match(page, /const result = await issueMyInstitutionPin\(orgId, replace\)\s*if \(ticket !== pinRequestVersion\.current \|\| !isCurrent\(epoch, account\)\) return/)
  assert.match(page, /const result = await revealMyInstitutionPin\(orgId\)\s*if \(ticket !== pinRequestVersion\.current \|\| !isCurrent\(epoch, account\)\) return/)
  assert.match(page, /disclosure === pinDisclosureVersion\.current && document\.visibilityState !== 'hidden'/)
  const approval = read('src/pages/ClassShiftApprovalPage.jsx')
  assert.match(approval, /subscribeToAuthChanges\(\(\) => \{/)
  assert.match(approval, /const result = await approveShiftChallenge\(challenge, authRevision.current\)\s*if \(ticket !== version\.current \|\| !isCurrentAccount\(\)\) return/)
})

test('backend PIN revocation shares institution lock and is independently audited', () => {
  const services = read('backend/classroom_access/services.py')
  const institution = read('backend/classrooms/institution_views.py')
  const admin = read('backend/operations/billing_views.py')
  assert.match(services, /def revoke_teacher_pins_for_membership_change/)
  assert.match(services, /teacher_daily_pin_revoked_on_access_removal/)
  assert.match(services, /Institution\.objects\.select_for_update\(\)\.get\(pk=institution\.pk\)/)
  assert.match(institution, /ClassMembership\.objects\.filter\([\s\S]*?revoke_teacher_pins_for_membership_change/)
  assert.match(institution, /if removed_teacher and not ClassMembership\.objects\.filter/)
  assert.match(admin, /revoke_teacher_pins_for_membership_change/)
})

test('uploads are scoped and throttled before parsing, private views never cache', () => {
  const views = read('backend/classrooms/views.py')
  const settings = read('backend/kakshya/settings.py')
  const institution = read('backend/classrooms/institution_views.py')
  assert.match(views, /throttle_scope = "library_upload"/)
  assert.match(views, /if self\.request\.method == "POST":[\s\S]*?return \[ScopedRateThrottle\(\)\]/)
  assert.match(settings, /"library_upload": os\.environ\.get\("KAKSHYA_LIBRARY_UPLOAD_RATE", "30\/hour"\)/)
  assert.match(institution, /class InstitutionTeacherWorkspaceView\(PrivateClassroomResponseMixin, APIView\)/)
  assert.match(institution, /class InstitutionOverviewView\(PrivateClassroomResponseMixin, APIView\)/)
  assert.match(institution, /class InstitutionMemberCreateView\(PrivateClassroomResponseMixin, APIView\)/)
})

test('web links reject non-web schemes and credentialed destinations at UI and API', () => {
  const page = read('src/pages/LibraryPage.jsx')
  const api = read('backend/classrooms/serializers.py')
  assert.match(page, /function validLibraryLink\(value\)/)
  assert.match(page, /return Boolean\(safeExternalHttpUrl\(value\)\)/)
  const policy = read('src/lib/safeExternalHttpUrl.js')
  assert.match(policy, /\['http:', 'https:'\]\.includes\(url\.protocol\)/)
  assert.match(policy, /url\.username \|\| url\.password/)
  assert.match(page, /!name \|\| !validLibraryLink\(url\)/)
  assert.match(api, /if not safe_external_http_url\(source_url\):/)
  const serverPolicy = read('backend/classrooms/external_links.py')
  assert.match(serverPolicy, /parsed\.scheme\.lower\(\) not in \("http", "https"\)/)
  assert.match(serverPolicy, /parsed\.username is not None or parsed\.password is not None/)
})

test('asset listing redacts revoked class association metadata and keeps query count bounded', () => {
  const access = read('backend/classrooms/access.py')
  const view = read('backend/classrooms/views.py')
  const serializer = read('backend/classrooms/serializers.py')
  const regressions = read('backend/classrooms/test_storage_budgets.py')
  assert.match(access, /def accessible_teacher_classroom_ids\(user\):/)
  assert.match(access, /role=ClassMembership\.Role\.TEACHER/)
  assert.match(access, /status=ClassMembership\.Status\.ACTIVE/)
  assert.match(access, /institution_role_allows_class_role\(/)
  assert.match(view, /allowed_classes = accessible_teacher_classroom_ids\(request\.user\)/)
  assert.match(view, /classroom_id__in=allowed_classes/)
  assert.match(view, /to_attr="_authorized_class_links"/)
  assert.match(serializer, /getattr\(obj, "_authorized_class_links", \(\)\)/)
  assert.doesNotMatch(serializer, /for item in obj\.class_resources\.all\(\)/)
  assert.match(regressions, /def test_revoked_school_class_names_and_ids_are_not_exposed_by_owned_assets/)
  assert.match(regressions, /def test_pausing_class_assignment_hides_class_links_even_with_school_role/)
  assert.match(regressions, /test_library_class_links_are_owner_scoped_and_query_count_is_bounded/)
})

test('Library upload requires a teacher, but old owned files can still be cleaned up', () => {
  const view = read('backend/classrooms/views.py')
  const tests = read('backend/classrooms/test_storage_budgets.py')
  const post = view.slice(view.indexOf('class ResourceAssetListCreateView'), view.indexOf('class ResourceStorageUsageView'))
  assert.match(post, /if not has_teaching_entitlement\(request\.user\):/)
  assert.match(post, /status=status\.HTTP_403_FORBIDDEN/)
  assert.match(post, /serializer = ResourceAssetSerializer/)
  assert.match(tests, /def test_ordinary_student_cannot_turn_library_upload_into_file_storage/)
  assert.match(tests, /def test_removed_teaching_access_blocks_new_uploads_but_keeps_owned_files/)
  assert.match(tests, /self\.client\.delete\(f"\/api\/library\/assets\/\{asset_id\}\/"\)/)
})

test('request attack matrix covers UUID guessing, student secrecy and revocation', () => {
  const attacks = read('backend/classrooms/test_library_attack_matrix.py')
  assert.match(attacks, /class LibraryAttackMatrixTests\(APITestCase\):/)
  assert.match(attacks, /def test_cross_account_resource_uuids_do_not_bypass_teacher_ownership/)
  assert.match(attacks, /def test_student_cannot_view_private_or_present_only_even_knowing_resource_uuid/)
  assert.match(attacks, /def test_paused_student_loses_class_visible_file_and_preview_access/)
  assert.match(attacks, /def test_signed_out_and_unrelated_user_cannot_read_any_attached_file/)
  assert.match(attacks, /f"\/api\/resources\/\{resource_id\}\/\{suffix\}"/)
  assert.match(attacks, /b""\.join\(visible\.streaming_content\)/)
  const pin = read('backend/classroom_access/test_pin_reveal.py')
  assert.match(pin, /check_teacher_daily_pin\(/)
  assert.match(pin, /def test_school_removal_invalidates_pin_even_after_reassignment/)
})

test('PIN issuer permissions are rechecked after institution lock and current account state', () => {
  const service = read('backend/classroom_access/services.py')
  const daily = service.slice(service.indexOf('def issue_teacher_daily_pin('), service.indexOf('def recover_teacher_daily_pin('))
  const revoke = service.slice(service.indexOf('def revoke_teacher_daily_pin('), service.indexOf('def _aware('))
  const shared = read('backend/classroom_access/teaching_services.py')
  const issueShared = shared.slice(shared.indexOf('def issue_shared_pin('), shared.indexOf('def revoke_shared_pin('))
  const revokeShared = shared.slice(shared.indexOf('def revoke_shared_pin('), shared.indexOf('def roster_for_shift('))
  const authorizationAfterLock = (source, lock, guard) => {
    const firstLock = source.indexOf(lock)
    const firstGuard = source.indexOf(guard)
    assert.ok(firstLock !== -1 && firstGuard > firstLock, 'Permission must be checked after lock')
  }
  authorizationAfterLock(daily, 'Institution.objects.select_for_update().get(', 'require_coordinator(coordinator, institution)')
  authorizationAfterLock(revoke, 'Institution.objects.select_for_update().get(', 'require_coordinator(coordinator, institution)')
  authorizationAfterLock(issueShared, 'Institution.objects.select_for_update().get(', 'require_coordinator(coordinator, institution)')
  authorizationAfterLock(revokeShared, 'Institution.objects.select_for_update().get(', 'require_coordinator(coordinator, institution)')
  assert.match(service, /user__is_active=True/)
  assert.match(daily, /teacher.refresh_from_db\(fields=\["is_active"\]\)/)
})

test('board reauthorizes after institution lock before verifying PIN or opening lesson', () => {
  const source = read('backend/classroom_access/teaching_services.py')
  const claim = source.slice(source.indexOf('def claim_shift_teacher('), source.indexOf('def end_shift_teacher('))
  const lock = claim.indexOf('locked_institution = Institution.objects.select_for_update().get(')
  const refresh = claim.indexOf('teacher.refresh_from_db(fields=["is_active"])')
  const recheck = claim.indexOf('not eligible_teacher(teacher, shift.classroom)', lock)
  const pinCheck = claim.indexOf('matches = check_teacher_daily_pin(')
  const createSession = claim.indexOf('lesson = start_teaching_session(')
  assert.ok(lock >= 0 && lock < refresh && refresh < recheck && recheck < pinCheck && pinCheck < createSession)
  assert.match(claim, /if \(room_session is None\) == \(lobby_session is None\):/)
  const decisionClock = claim.indexOf('now = now or timezone.now()')
  assert.ok(decisionClock > lock && decisionClock < pinCheck)
  for (const guard of ['shift.opens_at - TEACHING_EARLY <= now < shift.closes_at', 'current_period = (_period_for_teacher_now(', 'room_session.refresh_from_db()', 'lobby_session.refresh_from_db()', 'paired_room_launch_ready(', 'room_day_approved(', 'returning = used and _returning_teacher_allowed(']) {
    const index = claim.indexOf(guard)
    assert.ok(index > decisionClock && index < pinCheck, guard + ' must use the post-lock clock')
  }
  const approval = read('backend/classroom_access/lobby_services.py')
  const issue = approval.slice(approval.indexOf('def create_shift_activation_challenge('), approval.indexOf('def _require_planned_room_launch('))
  const validate = approval.slice(approval.indexOf('def _check_challenge('), approval.indexOf('def preview_shift_activation('))
  assert.ok(issue.indexOf('now = now or timezone.now()') > issue.indexOf('ClassShift.objects.select_for_update().get('))
  assert.match(issue, /_require_planned_room_launch\(shift, room_session=room_session, now=now\)/)
  assert.match(validate, /_require_planned_room_launch\(shift, room_session=room_session, now=now\)/)
  assert.match(claim, /if not locked_institution.active or not eligible_teacher/)
  assert.match(claim, /institution=locked_institution, teacher=teacher/)
  assert.match(source, /Classroom.objects.select_for_update\(\).get\(pk=shift.classroom_id\)/)
  assert.match(source, /ClassShift.objects.select_for_update\(\).get\(pk=shift.pk\)/)

  const tests = read('backend/classroom_access/test_pin_revocation_lock_order.py')
  for (const required of [
    'test_coordinator_cannot_issue_teacher_pin_after_concurrent_revocation',
    'test_coordinator_cannot_revoke_teacher_pin_after_concurrent_revocation',
    'test_coordinator_cannot_issue_or_revoke_shared_pin_after_revocation',
    'test_disabled_coordinator_cannot_issue_teacher_pin_after_lock',
    'test_disabled_teacher_cannot_issue_self_service_pin_after_lock',
    'test_disabled_teacher_cannot_claim_board_using_stale_user_instance',
  ]) {
    assert.ok(tests.includes('def ' + required + '(self):'), required)
  }
  assert.match(tests, /with self\.at_institution_lock\(self\.disable_teacher\):/)
})

test('teacher PIN reveal reauthorizes under institution lock before recovering plaintext', () => {
  const service = read('backend/classroom_access/services.py')
  const start = service.indexOf('def recover_teacher_daily_pin(')
  const end = service.indexOf('def check_teacher_daily_pin(', start)
  const reveal = service.slice(start, end)
  const lock = reveal.indexOf('Institution.objects.select_for_update().get(')
  const userRefresh = reveal.indexOf('teacher.refresh_from_db(fields=["is_active"])')
  const role = reveal.indexOf('InstitutionMembership.objects.filter(')
  const classroom = reveal.indexOf('Classroom.objects.filter(')
  const record = reveal.indexOf('record = TeacherDailyPin.objects.select_for_update().filter(')
  const audit = reveal.indexOf('action="teacher_daily_pin_self_viewed"')
  assert.ok(lock >= 0 && lock < userRefresh && userRefresh < role &&
    role < classroom && classroom < record && record < audit)
  assert.match(service.slice(start - 25, start), /@transaction.atomic/)
  assert.match(reveal, /if not institution.active or not teacher.is_active or not has_teaching_entitlement/)
  const tests = read('backend/classroom_access/test_pin_reveal.py')
  assert.match(tests, /def test_pin_reveal_rechecks_school_role_after_institution_lock/)
  assert.match(tests, /def test_pin_reveal_rechecks_disabled_account_after_institution_lock/)
  assert.match(tests, /action="teacher_daily_pin_self_viewed"/)
})

test('PostgreSQL PIN race suite uses distinct connections and proves row blocking', () => {
  const code = read('backend/classroom_access/test_pin_postgres_concurrency.py')
  assert.match(code, /class PostgresPinConcurrencyTests\(TransactionTestCase\):/)
  assert.match(code, /if connection\.vendor != "postgresql":/)
  assert.match(code, /ThreadPoolExecutor\(max_workers=1\)/)
  assert.match(code, /connections\["default"\]\.close\(\)/)
  assert.match(code, /SELECT pg_backend_pid\(\)/)
  assert.match(code, /SELECT pg_blocking_pids\(%s\)/)
  assert.match(code, /Institution\.objects\.select_for_update\(\)\.get\(pk=self\.org\.pk\)/)
  assert.match(code, /self\.assertTrue\([\s\S]*?blocked,/)
  for (const scenario of [
    'test_revoked_coordinator_cannot_issue_after_waiting_on_real_row_lock',
    'test_revoked_coordinator_cannot_issue_shared_pin_after_row_lock',
    'test_revoked_coordinator_cannot_revoke_teacher_pin_after_row_lock',
    'test_revoked_coordinator_cannot_revoke_shared_pin_after_row_lock',
    'test_disabled_coordinator_cannot_issue_after_real_row_lock',
    'test_removed_teacher_cannot_issue_self_pin_after_real_row_lock',
    'test_disabled_teacher_cannot_issue_self_pin_after_real_row_lock',
    'test_revoke_wins_over_inflight_pin_reveal',
    'test_disabled_account_cannot_reveal_pin_after_real_row_lock',
    'test_board_claim_cannot_beat_committed_teacher_removal',
    'test_uncontested_teacher_issue_succeeds_after_lock_is_released',
  ]) {
    assert.ok(code.includes('def ' + scenario + '(self):'), scenario)
  }
  // Never turn these real locking tests into TestCase (which wraps an outer
  // transaction and hides rows from other concurrent database connections).
  assert.doesNotMatch(code, /class PostgresPinConcurrencyTests\(TestCase\):/)
  // A non-Postgres run must FAIL, not report eleven misleading green skips.
  assert.match(code, /if connection\.vendor != "postgresql":\s+self\.fail\(/)
  assert.doesNotMatch(code, /self\.skipTest\(/)
  // The reused room fixture invokes cache.clear(): protect external Redis.
  assert.match(code, /"BACKEND": "django\.core\.cache\.backends\.locmem\.LocMemCache"/)
  assert.match(code, /"LOCATION": "isolated-postgres-pin-concurrency"/)
  // Fixture initialization errors should be surfaced, not disguised as
  // a queue timeout; mutation is only allowed after a confirmed blocker.
  assert.match(code, /ready\.put_nowait\(\("error", f"\{type\(exc\)\.__name__\}: \{exc\}"\)\)/)
  assert.match(code, /if signal != "ready":/)
  assert.match(code, /if blocked:\s+mutate\(\)/)
})
