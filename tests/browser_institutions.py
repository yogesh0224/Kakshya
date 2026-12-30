"""Real browser acceptance: school-managed teacher uses the existing teaching system.

A managed teacher changes their one-time password, sees institution classes
in the ordinary Classes page, teaches, and creates existing Class Memory.
The principal then sees the verified lesson without teacher privileges.
"""
import os
import re
import unittest
import uuid

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
from io import BytesIO
from pypdf import PdfWriter

from playwright.sync_api import expect, sync_playwright

if __package__:
    from .browser_smoke import PASSWORD
else:
    from browser_smoke import PASSWORD

BASE = os.environ.get("KAKSHYA_BASE_URL", "http://127.0.0.1:5173")


class InstitutionBrowserAcceptance(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pw = sync_playwright().start()
        cls.browser = cls.pw.chromium.launch(headless=True)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.pw.stop()

    def page(self):
        context = self.browser.new_context(viewport={"width": 1280, "height": 820})
        self.addCleanup(context.close)
        return context.new_page()

    def api(self, page, method, path, data=None):
        return page.evaluate(
            """async ({ method,path,data }) => {
              const headers={Accept:'application/json'};
              if(method!=='GET'){
                const csrf=await fetch('/api/auth/csrf/',{credentials:'include'});
                if(!csrf.ok)throw new Error('CSRF failed');
                headers['X-CSRFToken']=(await csrf.json()).csrfToken;
              }
              if(data!==null)headers['Content-Type']='application/json';
              const response=await fetch(path,{
                method,credentials:'include',headers,
                ...(data===null?{}:{body:JSON.stringify(data)})
              });
              let payload;
              try{payload=await response.json()}catch{payload=null}
              return {status:response.status,payload};
            }""",
            {"method":method, "path":path, "data":data},
        )

    def require(self, page, method, path, code, data=None):
        result = self.api(page, method, path, data)
        self.assertEqual(result["status"], code, f"{method} {path}: {result}")
        return result["payload"]

    def login(self, page, email, password):
        page.goto(BASE + "/auth/login")
        page.locator('input[autocomplete="username"]').fill(email)
        page.locator('input[autocomplete="current-password"]').fill(password)
        page.locator('button[type="submit"]').click()

    def test_directory_update_between_render_and_subscription_is_not_lost(self):
        # An isolated React mount, not an authenticated API fixture. Force a
        # real cache publication in a layout effect before passive subscribers
        # attach. This exercises the production hook and memo dependency.
        page = self.page()
        path = BASE + "/__keop_directory_mount_probe__"
        page.route(path, lambda route: route.fulfill(
            status=200, content_type="text/html",
            body='<div id="root"></div><script type="module" src="/tests/classroom_directory_mount_probe.js"></script>',
        ))
        page.goto(path)
        expect(page.get_by_test_id("initial-directory-count")).to_have_text("0")
        expect(page.get_by_test_id("directory-rows")).to_have_text(
            "Assigned during mount", timeout=10000)
        page.get_by_role("button", name="Publish updated class").click()
        expect(page.get_by_test_id("directory-rows")).to_have_text("Assigned after mount")
        page.get_by_role("button", name="Remove class").click()
        expect(page.get_by_test_id("directory-rows")).to_have_text("No classes")

    def test_unsaved_weekly_draft_survives_cancelled_navigation(self):
        owner = self.page()
        self.login(owner, "ci-teacher@example.test", PASSWORD)
        owner.wait_for_url(re.compile(r"/app(?:$|[?#])"), timeout=20000)
        org = self.require(owner, "POST", "/api/institutions/", 201,
                           {"name": "Draft Guard " + uuid.uuid4().hex[:8]})
        org_id = org["id"]
        classroom = self.require(owner, "POST", f"/api/institutions/{org_id}/classes/", 201,
                                 {"name": "Guard Class", "subject": "Mathematics"})
        # Exercise actual React Router, form state and browser history with
        # deterministic classroom read responses, regardless of local flags.
        owner.route("**/api/classroom-access/status/", lambda route: route.fulfill(
            json={"coordinator_setup_enabled": True}))
        owner.route(f"**/api/institutions/{org_id}/classes/{classroom['id']}/class-shifts/",
                    lambda route: route.fulfill(json={"shifts": []}))
        owner.route(f"**/api/institutions/{org_id}/weekly-routines/",
                    lambda route: route.fulfill(json={"routines": []}))
        owner.route(f"**/api/institutions/{org_id}/room-devices/",
                    lambda route: route.fulfill(json={"rooms": []}))
        owner.goto(BASE + f"/institutions?org={org_id}")
        sections = owner.get_by_role("navigation", name="Institution sections")
        sections.get_by_role("button", name="Classrooms", exact=True).click()
        owner.get_by_role("button", name="Schedule", exact=True).click()
        owner.get_by_role("button", name="Set up timetable").click()
        editor = owner.get_by_role("region", name="Weekly timetable editor")
        subject = editor.get_by_role("textbox", name="Lesson 1 subject")
        expect(subject).to_be_visible(timeout=15000)
        subject.fill("Unsaved history regression")
        editor_url = owner.url

        def cancel_and_verify(action):
            action()
            owner.locator("dialog.kk-confirm button:not([data-confirm])").click()
            expect(owner).to_have_url(editor_url)
            expect(subject).to_have_value("Unsaved history regression")

        cancel_and_verify(lambda: sections.get_by_role("button", name="People", exact=True).click())
        sidebar = owner.get_by_role("navigation", name="Workspace navigation")
        cancel_and_verify(lambda: sidebar.get_by_role("link", name="Home", exact=True).click())
        cancel_and_verify(lambda: owner.evaluate("history.back()"))
        # Confirming discard must allow the genuine previous entry, not add
        # another replacement or silently restore the editor.
        owner.evaluate("history.back()")
        owner.locator("dialog.kk-confirm button[data-confirm]").click()
        expect(editor).to_have_count(0)
        expect(owner.get_by_role("heading", name="Timetable", exact=True)).to_be_visible()

    def test_room_directory_and_add_dialog_preserve_context(self):
        owner = self.page()
        self.login(owner, "ci-teacher@example.test", PASSWORD)
        owner.wait_for_url(re.compile(r"/app(?:$|[?#])"), timeout=20000)
        org = self.require(owner, "POST", "/api/institutions/", 201,
                           {"name": "Rooms UX " + uuid.uuid4().hex[:8]})
        org_id = org["id"]
        classroom = self.require(owner, "POST", f"/api/institutions/{org_id}/classes/", 201,
                                 {"name": "Room Test Class", "subject": "Mathematics"})
        # Deterministic read fixture for the directory; do not send room writes.
        owner.route(f"**/api/institutions/{org_id}/room-devices/", lambda route: route.fulfill(
            json={"rooms": [
                {"id": "r1", "name": "101", "enabled": True, "paired": True,
                 "classes": [{"id": classroom["id"], "name": classroom["name"]}]},
                {"id": "r2", "name": "Science Lab", "enabled": True, "paired": False,
                 "classes": [{"id": classroom["id"], "name": classroom["name"]}]},
            ]}))
        owner.goto(BASE + f"/institutions?org={org_id}")
        owner.get_by_role("navigation", name="Institution sections").get_by_role(
            "button", name="Classrooms", exact=True).click()
        owner.get_by_role("button", name="Rooms & boards", exact=True).click()
        expect(owner.get_by_role("heading", name="Teaching rooms")).to_be_visible()
        directory = owner.get_by_role("region", name="Manage rooms")
        expect(directory.get_by_role("heading", name="Science Lab")).to_be_visible()
        owner.get_by_role("button", name="Needs pairing (1)", exact=True).click()
        expect(directory.get_by_role("heading", name="Room 101")).to_have_count(0)
        owner.get_by_role("button", name="All rooms (2)", exact=True).click()
        owner.get_by_role("button", name="Add room", exact=True).click()
        dialog = owner.get_by_role("dialog", name="Add teaching room")
        expect(dialog).to_be_visible()
        choice = dialog.get_by_role("checkbox", name="Room Test Class")
        expect(choice).not_to_be_checked()
        name = dialog.get_by_role("textbox", name="Room number or name")
        name.fill("302")
        choice.check()
        dialog.get_by_role("button", name="Cancel", exact=True).click()
        owner.locator("dialog.kk-confirm button:not([data-confirm])").click()
        expect(name).to_have_value("302")
        expect(choice).to_be_checked()
        dialog.get_by_role("button", name="Cancel", exact=True).click()
        owner.locator("dialog.kk-confirm button[data-confirm]").click()
        expect(dialog).to_have_count(0)
        expect(directory.get_by_role("heading", name="Science Lab")).to_be_visible()

    @unittest.skipUnless(os.environ.get("KAKSHYA_DISPOSABLE_BROWSER_DB") == "1",
                         "Requires explicitly confirmed disposable local fixture database")
    def test_short_code_room_pairing_across_two_browser_profiles(self):
        from urllib.parse import urlsplit
        address = urlsplit(BASE)
        self.assertIn(address.hostname, ("localhost", "127.0.0.1", "::1"),
                      "Do not run write-bearing acceptance against deployment")
        owner = self.page()
        board = self.page()
        self.login(owner, "ci-teacher@example.test", PASSWORD)
        owner.wait_for_url(re.compile(r"/app(?:$|[?#])"), timeout=20000)
        org = self.require(owner, "POST", "/api/institutions/", 201,
                           {"name": "Pairing Acceptance " + uuid.uuid4().hex[:8]})
        org_id = org["id"]
        classroom = self.require(owner, "POST", f"/api/institutions/{org_id}/classes/", 201,
                                 {"name": "Pairing Acceptance Class", "subject": "Mathematics"})
        owner.goto(BASE + f"/institutions?org={org_id}")
        owner.get_by_role("navigation", name="Institution sections").get_by_role(
            "button", name="Classrooms", exact=True).click()
        owner.get_by_role("button", name="Rooms & boards", exact=True).click()
        owner.get_by_role("button", name="Add room", exact=True).click()
        add = owner.get_by_role("dialog", name="Add teaching room")
        add.get_by_role("textbox", name="Room number or name").fill("Room 903")
        choice = add.get_by_role("checkbox", name="Pairing Acceptance Class")
        expect(choice).not_to_be_checked()
        choice.check()
        add.get_by_role("button", name="Create room", exact=True).click()
        connect = owner.get_by_role("dialog", name="Connect board to Room 903")
        expect(connect).to_be_visible(timeout=20000)

        board.goto(BASE + "/classroom")
        board.get_by_role("button", name="Get connection code", exact=True).click()
        short_code = board.get_by_role("region", name="Connect using a short code")
        code = short_code.get_by_text(re.compile(r"^[0-9]{3} [0-9]{3}$"))
        expect(code).to_be_visible(timeout=20000)
        connect.get_by_role("textbox", name="Board connection code").fill(
            code.inner_text().replace(" ", ""))
        connect.get_by_role("button", name="Approve connection", exact=True).click()
        owner.locator("dialog.kk-confirm button[data-confirm]").click()
        expect(connect.get_by_text("Approval is not pairing yet.", exact=False)).to_be_visible()
        expect(short_code.get_by_role("heading", name="Room 903", exact=True)).to_be_visible(timeout=20000)
        before = self.require(owner, "GET", f"/api/institutions/{org_id}/room-devices/", 200)
        self.assertFalse(next(row for row in before["rooms"] if row["name"] == "Room 903")["paired"])
        short_code.get_by_role("button", name="Confirm and connect", exact=True).click()
        expect(board.get_by_role("heading", name="Room 903", exact=True)).to_be_visible(timeout=20000)
        board.locator("summary").filter(has_text="Board settings").click()
        expect(board.get_by_role("button", name="Unpair board", exact=True)).to_be_visible()
        connect.get_by_role("button", name="Done & refresh rooms", exact=True).click()
        # The newly paired browser may already have sent its first heartbeat.
        expect(owner.get_by_text(re.compile(r"^(Paired · connection unknown|Paired · Online)$"))).to_be_visible(timeout=20000)
        after = self.require(owner, "GET", f"/api/institutions/{org_id}/room-devices/", 200)
        self.assertTrue(next(row for row in after["rooms"] if row["name"] == "Room 903")["paired"])
        self.assertEqual(len([c for c in board.context.cookies()
                              if c["name"] == "kakshya_room_board" and c["httpOnly"]]), 1)

    def test_institution_teaching_and_owner_oversight_share_the_existing_workspace(self):
        owner = self.page()
        teacher = self.page()
        self.login(owner, "ci-teacher@example.test", PASSWORD)
        owner.wait_for_url(re.compile(r"/app(?:$|[?#])"), timeout=20000)
        org_name = "Browser Institute " + uuid.uuid4().hex[:8]
        org = self.require(owner, "POST", "/api/institutions/", 201, {"name": org_name})
        org_id = org["id"]
        # Empty institution has one useful primary action on each landing view.
        owner.goto(BASE + f"/institutions?org={org_id}")
        first_class = owner.get_by_role("button", name="Create first class", exact=True)
        expect(first_class).to_be_enabled(timeout=20000)
        expect(owner.get_by_role("heading", name="Class overview")).to_have_count(0)
        owner.get_by_role("navigation", name="Institution sections").get_by_role(
            "button", name="Classrooms", exact=True).click()
        today = owner.get_by_role("region", name="Coordinator daily classroom dashboard")
        expect(today.get_by_role("button", name="Create first class")).to_be_enabled()
        expect(today.get_by_role("button", name="Start class now")).to_have_count(0)
        expect(today.get_by_text("View weekly timetable")).to_have_count(0)

        email = "managed-" + uuid.uuid4().hex[:12] + "@example.test"
        member = self.require(owner, "POST", f"/api/institutions/{org_id}/members/", 201, {
            "name": "Browser Managed Teacher", "email": email, "role": "teacher",
        })
        classroom = self.require(owner, "POST", f"/api/institutions/{org_id}/classes/", 201, {
            "name": "Grade 10 Geometry", "subject": "Mathematics",
        })
        class_id = classroom["id"]
        self.require(owner, "POST",
                     f"/api/institutions/{org_id}/classes/{class_id}/assignments/", 201,
                     {"membership_id": member["membership_id"]})
        owner.goto(BASE + f"/institutions?org={org_id}")
        expect(owner.get_by_role("heading", name=org_name)).to_be_visible(timeout=20000)
        expect(owner.get_by_role("heading", name="Actual teaching activity")).to_have_count(0)
        # Empty lesson history stays hidden until real Class Memory is saved.
        expect(owner.get_by_role("button", name="Add person")).to_have_count(0)
        expect(owner.get_by_role("button", name="Create account")).to_have_count(0)
        sections = owner.get_by_role("navigation", name="Institution sections")
        sections.get_by_role("button", name="People", exact=True).click()
        expect(owner.get_by_role("heading", name="People", exact=True)).to_be_visible()
        search = owner.get_by_role("searchbox", name="Search members")
        for width in (390, 1280):
            owner.set_viewport_size({"width": width, "height": 820})
            expect(search).to_be_visible()
            self.assertTrue(search.evaluate("""input => {
                const icon = input.closest('label').querySelector('svg').getBoundingClientRect()
                const field = input.getBoundingClientRect()
                return field.width > 100 && field.left >= icon.right + 6 && field.right <= window.innerWidth
            }"""))
        search.fill("Browser Managed Teacher")
        expect(owner.get_by_text("Browser Managed Teacher", exact=True).first).to_be_visible()
        search.clear()
        owner.get_by_role("button", name="Create account", exact=True).click()
        add = owner.get_by_role("dialog", name="Add a person")
        expect(add).to_be_visible()
        expect(add.get_by_label("Full name")).to_be_visible()
        add.get_by_role("button", name="Invite existing", exact=True).click()
        invite = owner.get_by_role("dialog", name="Invite an existing user")
        expect(invite).to_be_visible()
        invite.get_by_role("button", name="Close dialog").click()
        sections.get_by_role("button", name="Academics", exact=True).click()
        owner.get_by_role("button", name="All classes", exact=True).click()
        expect(owner.get_by_role("heading", name="Classes", exact=True)).to_be_visible()
        expect(owner.get_by_text("Grade 10 Geometry").first).to_be_visible()
        sections.get_by_role("button", name="Overview", exact=True).click()
        expect(owner.get_by_role("heading", name="Actual teaching activity")).to_have_count(0)

        self.login(teacher, email, member["temporary_password"])
        teacher.wait_for_url(re.compile(r"/auth/change-password"), timeout=20000)
        # The first sign-in must not authorize class-directory reads until
        # Django confirms the mandatory password replacement.
        self.assertEqual(self.api(teacher, "GET", "/api/classes/")["status"], 403)
        class_responses = []
        teacher.on("response", lambda response: class_responses.append(response.status)
                   if response.url.split("?")[0].endswith("/api/classes/") else None)
        teacher.get_by_label("Temporary password").fill(member["temporary_password"])
        replacement = "Test-" + uuid.uuid4().hex + "!7"
        teacher.get_by_placeholder("Create your password").fill(replacement)
        teacher.get_by_label("Confirm new password").fill(replacement)
        teacher.get_by_role("button", name="Set my password").click()
        teacher.wait_for_url(re.compile(r"/app(?:$|[?#])"), timeout=20000)
        denied = self.api(teacher, "POST", "/api/classes/", {
            "name": "Unapproved Personal Tuition", "subject": "Geometry",
        })
        self.assertEqual(denied["status"], 403, denied)
        teacher.goto(BASE + "/classes")
        try:
            expect(teacher.get_by_text("Grade 10 Geometry")).to_be_visible(timeout=20000)
        except AssertionError as failure:
            # Do not reload, retry navigation or alter the browser's directory
            # before capturing the missing-class state. Vite module reads below
            # inspect the same app state; HTTP probes do not hydrate the UI.
            client = teacher.evaluate("""async (classId) => {
              const { getAuthSession } = await import('/src/lib/localAuth.js');
              const { getTeachingClassIds } = await import('/src/lib/localMemberships.js');
              const { getServerClasses } = await import('/src/lib/localClasses.js');
              const { getClassroomLoadState } = await import('/src/lib/classroomStartup.js');
              const { hasTeachingAccess } = await import('/src/lib/localTeachingAccess.js');
              const session = getAuthSession();
              const state = getClassroomLoadState();
              return {
                verified: Boolean(session), teachingEnabled: session?.teachingEnabled,
                mustChangePassword: session?.mustChangePassword,
                teachingAccess: hasTeachingAccess(session?.userId),
                hasCachedClass: getServerClasses().some(row => row.id === classId),
                hasTeachingMembership: getTeachingClassIds(session?.userId).includes(classId),
                directoryStatus: state.status, directoryError: state.error,
                directoryIdentityMatches: state.userId === session?.userId
              };
            }""", class_id)
            identity = self.api(teacher, "GET", "/api/auth/me/")
            directory = self.api(teacher, "GET", "/api/classes/")
            user = identity["payload"] if isinstance(identity["payload"], dict) else {}
            rows = directory["payload"] if isinstance(directory["payload"], list) else []
            assigned = next((row for row in rows if str(row.get("id")) == class_id), None)
            server = {
                "me_status": identity["status"],
                "teaching_enabled": user.get("teaching_enabled"),
                "must_change_password": user.get("must_change_password"),
                "directory_status": directory["status"],
                "assigned_class_present": assigned is not None,
                "membership_role": assigned.get("membership_role") if assigned else None,
            }
            raise AssertionError(
                f"{failure}\\nManaged directory diagnosis: class={class_id}; "
                f"url={teacher.url}; observed_class_statuses={class_responses}; "
                f"client={client}; server={server}; "
                f"body={teacher.locator('body').inner_text()[:2500]!r}"
            ) from failure
        assigned_row = teacher.locator(f'a[href="/classes/{class_id}"]')
        expect(assigned_row).to_contain_text(org_name, timeout=15000)
        expect(assigned_row).to_contain_text("Teaching")
        self.assertIn(200, class_responses,
                      "The managed teacher must refresh the class directory after changing password")

        # A managed class must NEVER open a personal teaching session.
        class_root = f"/api/classes/{class_id}/"
        org_root = f"/api/institutions/{org_id}/"
        self.assertEqual(self.api(teacher, "POST", class_root + "teaching-sessions/",
                                  {"mode": "classroom"})["status"], 403)
        # Upload once, deliberately present the material through a real
        # restricted room turn, then make it private again after saving.
        document = PdfWriter()
        document.add_blank_page(width=612, height=792)
        file_bytes = BytesIO()
        document.write(file_bytes)
        csrf = self.require(teacher, "GET", "/api/auth/csrf/", 200)["csrfToken"]
        uploaded = teacher.context.request.post(
            BASE + "/api/library/assets/",
            multipart={"file": {
                "name": "institution-replay.pdf",
                "mimeType": "application/pdf",
                "buffer": file_bytes.getvalue(),
            }},
            headers={"X-CSRFToken": csrf, "Origin": BASE},
        )
        self.assertEqual(uploaded.status, 201, uploaded.text()[:500])
        material = self.require(teacher, "POST", class_root + "resources/", 201, {
            "name": "Institution replay PDF", "asset_id": uploaded.json()["id"],
            "kind": "pdf", "visibility": "present-only",
        })
        # The browser job explicitly enables real room/PIN access with a
        # disposable cache and DB. No direct model writes or mocked auth.
        board = self.page()
        board.goto(BASE + "/classroom")
        created = self.require(owner, "POST", org_root + "room-devices/", 201, {
            "name": "Oversight acceptance room", "class_ids": [class_id],
            "pairing_mode": "board",
        })
        room_id = created["room"]["id"]
        connect = "/api/classroom-access/rooms/connect/"
        request = self.require(board, "POST", connect + "start/", 201, {})
        self.require(owner, "POST", org_root + f"room-devices/{room_id}/connect/", 200, {
            "code": request["code"], "request_id": request["request_id"], "confirm": True,
        })
        self.require(board, "POST", connect + "claim/", 200, {
            "device_token": request["device_token"], "room_id": room_id,
        })
        # Use today's Nepal schedule, not a hard-coded date that ages out.
        now = datetime.now(ZoneInfo("Asia/Kathmandu"))
        midnight = now.replace(hour=0, minute=0, second=0, microsecond=0)
        shift = self.require(owner, "POST", org_root + f"classes/{class_id}/class-shifts/", 201, {
            "label": "Browser acceptance", "local_date": now.date().isoformat(),
            "opens_at": max(midnight, now - timedelta(minutes=2)).isoformat(),
            "closes_at": (now + timedelta(minutes=45)).isoformat(),
            "timezone_name": "Asia/Kathmandu",
        })
        shift_id = shift["id"]
        self.require(owner, "POST", org_root + f"room-devices/{room_id}/shifts/{shift_id}/launch/", 202, {})
        qr = self.require(board, "POST",
                          f"/api/classroom-access/rooms/shifts/{shift_id}/activation-challenge/", 201, {})
        self.require(teacher, "POST", "/api/classroom-access/activation/approve/", 200,
                     {"challenge": qr["challenge"], "confirm": True})
        pin = self.require(teacher, "POST", org_root + "my-classroom-pin/", 201, {})
        teaching = f"/api/classroom-access/shifts/{shift_id}/teaching/"
        self.require(board, "POST", teaching + "start/", 200,
                     {"teacher_id": member["id"], "pin": pin["pin"]})
        snapshot = {
            "boards": [{"id": "board-1", "name": "Binary subtraction board",
                        "backgroundStyle": "grid", "strokes": []}],
            "pages": [{"resourceId": material["id"], "page": 1, "strokes": []}],
            "visits": [
                {"kind": "resource", "id": material["id"], "page": 1,
                 "client_key": "board-visit:institution-pdf"},
                {"kind": "whiteboard", "id": "board-1",
                 "client_key": "board-visit:institution-board"},
            ],
            "stage": {"mode": "whiteboard", "id": "board-1", "page": 1},
        }
        restored = self.require(board, "GET", teaching + "memory/", 200)
        done = self.require(board, "POST", teaching + "memory/finish/", 201,
                            {"snapshot": snapshot, "expected_revision": restored["revision"],
                             "expected_session_id": restored["session_id"]})
        self.assertTrue(done["saved"])
        memory = self.require(teacher, "GET", f"/api/memories/{done['memory_id']}/", 200)
        self.assertEqual(memory["classroom_id"], class_id)
        self.require(teacher, "PATCH", f"/api/resources/{material['id']}/", 200,
                     {"visibility": "teacher-private"})
        # Owner is not enrolled as a teacher and cannot open the teacher-only
        # raw Class Memory endpoint.
        denied_detail = self.api(owner, "GET", f"/api/memories/{memory['id']}/")
        self.assertEqual(denied_detail["status"], 403, denied_detail)
        owner.get_by_role("button", name="Refresh").click()
        expect(owner.get_by_role("heading", name="Actual teaching activity")).to_be_visible(timeout=15000)
        lesson = owner.get_by_role("link", name="View full Class Memory: " + memory["title"], exact=True)
        expect(lesson).to_be_visible(timeout=15000)
        lesson.click()
        owner.wait_for_url(re.compile(rf"/institutions/{org_id}/memories/{memory['id']}/read"), timeout=20000)
        expect(owner.get_by_role("main", name="Class Memory reader")).to_be_visible(timeout=20000)
        expect(owner.get_by_text("Institution oversight · Read-only Class Memory")).to_be_visible()
        expect(owner.get_by_text("Binary subtraction board").first).to_be_visible()
        replay_file = (
            f"/api/institutions/{org_id}/memories/{memory['id']}/"
            f"resources/{material['id']}/file/"
        )
        self.assertEqual(self.api(owner, "GET", replay_file)["status"], 200)
        self.assertEqual(
            self.api(owner, "GET", f"/api/resources/{material['id']}/file/")["status"],
            403,
        )
        expect(owner.locator('[data-pdf-state="ready"]').first).to_be_visible(timeout=25000)
        expect(owner.get_by_text("This PDF could not be rendered.")).to_have_count(0)
        expect(owner.get_by_role("button", name="Prepare to teach")).to_have_count(0)
        # A principal does not gain access to the teacher-only endpoint.
        self.assertEqual(self.api(owner, "GET", f"/api/memories/{memory['id']}/")["status"], 403)
