"""Real Chromium smoke coverage against Vite + a migrated Django/PostgreSQL backend.

Deliberately narrow first #149 slice: browser layout, keyboard navigation,
real teacher/learner sessions and backend authorization. Not full classroom E2E.
"""
import json
import os
import re
import unittest
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get("KAKSHYA_BASE_URL", "http://127.0.0.1:5173")
PASSWORD = os.environ.get("KAKSHYA_BROWSER_TEST_PASSWORD", "Correct-Horse-71!")
ARTIFACTS = Path(os.environ.get("KAKSHYA_BROWSER_ARTIFACTS", "artifacts/browser"))
ARTIFACTS.mkdir(parents=True, exist_ok=True)


class KakshyaBrowserSmoke(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch(headless=True)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()

    def new_page(self, width=1440):
        context = self.browser.new_context(viewport={"width": width, "height": 850})
        self.addCleanup(context.close)
        return context.new_page()

    def sign_in(self, page, identifier):
        page.goto(BASE + "/auth/login")
        page.locator('input[autocomplete="username"]').fill(identifier)
        page.locator('input[autocomplete="current-password"]').fill(PASSWORD)
        page.locator('button[type="submit"]').click()
        page.wait_for_url(re.compile(r"/app(?:$|[?#])"), timeout=20000)
        expect(page.locator("main").first).to_be_visible(timeout=15000)

    def api(self, page, method, path, payload=None):
        """Execute actual same-origin Django requests from an authenticated browser tab.

        Browser-managed session cookies and CSRF handling are intentionally
        exercised; separate Playwright contexts simulate different devices.
        """
        result = page.evaluate(
            """async ({ method, path, payload }) => {
              const headers = { Accept: 'application/json' };
              if (!['GET', 'HEAD'].includes(method)) {
                const csrf = await fetch('/api/auth/csrf/', {
                  credentials: 'include', headers: { Accept: 'application/json' }
                });
                if (!csrf.ok) throw Error('Cannot establish browser CSRF token');
                headers['X-CSRFToken'] = (await csrf.json()).csrfToken;
              }
              if (payload !== null) headers['Content-Type'] = 'application/json';
              const response = await fetch(path, {
                method, headers, credentials: 'include',
                ...(payload === null ? {} : { body: JSON.stringify(payload) }),
              });
              let data = null;
              try { data = await response.json(); } catch { /* 204, non-JSON */ }
              return { status: response.status, data };
            }""",
            {"method": method, "path": path, "payload": payload},
        )
        return result

    def expect_api(self, page, method, path, expected, payload=None):
        result = self.api(page, method, path, payload)
        self.assertEqual(result["status"], expected,
                         f"{method} {path}: expected {expected}, got {result}")
        return result["data"]

    def test_01_public_layout_and_mobile_keyboard(self):
        for width in (390, 768, 1440):
            with self.subTest(width=width):
                page = self.new_page(width)
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                page.goto(BASE, wait_until="domcontentloaded")
                try:
                    expect(page.locator("h1").first).to_be_visible(timeout=20000)
                except AssertionError:
                    page.screenshot(path=str(ARTIFACTS / f"failure-landing-{width}.png"), full_page=True)
                    print("PUBLIC LANDING FAILURE:", width, "URL:", page.url,
                          "BODY:", page.locator("body").inner_text()[:1600],
                          "PAGE ERRORS:", errors, flush=True)
                    raise
                self.assertEqual(page.locator("h1").count(), 1)
                self.assertEqual(page.locator('img:not([alt])').count(), 0)
                page.screenshot(path=str(ARTIFACTS / f"landing-{width}.png"), full_page=True, animations="disabled")
                self.assertLessEqual(
                    page.evaluate("document.documentElement.scrollWidth - window.innerWidth"),
                    12, f"Unexpected horizontal overflow at width={width}"
                )
                if width == 390:
                    navigation = page.get_by_role("navigation", name="Public navigation")
                    for label in ("For teachers", "For students", "Institutions"):
                        expect(navigation.get_by_role("link", name=label)).to_be_visible()
                    menu = page.locator('button[aria-controls="landing-mobile-navigation"]')
                    expect(menu).to_be_visible()
                    menu.click()
                    expect(page.get_by_role("navigation", name="Mobile navigation")).to_be_visible()
                    self.assertEqual(menu.get_attribute("aria-expanded"), "true")
                    page.keyboard.press("Escape")
                    expect(page.get_by_role("navigation", name="Mobile navigation")).to_have_count(0)
                    expect(menu).to_be_focused()
                    page.evaluate('document.documentElement.style.zoom = "2"')
                    page.screenshot(path=str(ARTIFACTS / "landing-390-zoom200.png"), full_page=True, animations="disabled")

    def test_small_screen_board_choices_and_workspace_navigation(self):
        page = self.new_page(320)
        page.goto(BASE + "/auth/login")
        page.get_by_role("button", name="Open board").click()
        board = page.get_by_role("navigation", name="Shared board access")
        expect(board.get_by_role("link", name="Institution board")).to_have_attribute("href", "/classroom")
        board.get_by_role("link", name="Personal board").click()
        pin = page.get_by_label("Daily PIN", exact=True)
        expect(pin).to_be_visible()
        proceed = page.get_by_role("button", name="Continue", exact=True)
        expect(proceed).to_be_disabled()
        pin.fill("12345678901")
        expect(proceed).to_be_disabled()
        pin.fill("123456789012")
        expect(proceed).to_be_enabled()
        self.assertEqual(page.evaluate("document.documentElement.scrollWidth"), 320)

        self.sign_in(page, "ci-teacher@example.test")
        self.expect_api(page, "POST", "/api/classes/", 201,
                        {"name": "Compact navigation check", "subject": "Math"})
        for route, landmark in [("/settings/profile", "Settings navigation"),
                                ("/classes", "Filter classes by role")]:
            page.goto(BASE + route)
            nav = page.locator(f'[aria-label="{landmark}"]')
            expect(nav).to_be_visible()
            expect(page.locator("main")).to_have_count(1)
            self.assertTrue(nav.evaluate("el => el.scrollWidth <= el.clientWidth"))
            self.assertEqual(page.evaluate("document.documentElement.scrollWidth"), 320)
        expect(page.get_by_role("link", name="Create class", exact=True)).to_have_count(1)

    def test_02_auth_validation_and_server_errors(self):
        page = self.new_page(390)
        page.goto(BASE + "/auth/register")
        expect(page.get_by_role("heading", name="Create account")).to_be_visible()
        page.locator('input[autocomplete="name"]').fill("Browser Test")
        page.locator('input[autocomplete="email"]').fill("wrong-email")
        page.locator('input[autocomplete="new-password"]').fill("Valid-Test-71!")
        self.assertFalse(page.locator('input[autocomplete="email"]').evaluate("(el) => el.validity.valid"))
        page.screenshot(path=str(ARTIFACTS / "register-validation.png"), full_page=True)
        # Simulate an actual backend 500 on the authentication POST.
        page.goto(BASE + "/auth/login")
        page.route(
            "**/api/auth/login/",
            lambda route: route.fulfill(
                status=500, content_type="application/json",
                body=json.dumps({"detail": "Authentication service temporarily unavailable."})
            ),
        )
        page.locator('input[autocomplete="username"]').fill("ci-learner@example.test")
        page.locator('input[autocomplete="current-password"]').fill(PASSWORD)
        page.locator('button[type="submit"]').click()
        expect(page.get_by_role("alert")).to_contain_text("Authentication service temporarily unavailable.", timeout=10000)

    def test_03_two_real_accounts_and_staff_only_api(self):
        teacher = self.new_page()
        learner = self.new_page(390)
        self.sign_in(teacher, "ci-teacher@example.test")
        self.sign_in(learner, "ci-learner@example.test")
        # Backend determines permissions; the presence of a nav link is not authorization.
        teacher_status = teacher.request.get(BASE + "/api/auth/teaching-access/")
        learner_status = learner.request.get(BASE + "/api/auth/teaching-access/")
        self.assertEqual(teacher_status.status, 200)
        self.assertEqual(learner_status.status, 200)
        self.assertTrue(teacher_status.json()["teaching_enabled"])
        self.assertFalse(learner_status.json()["teaching_enabled"])
        for role, page in (("teacher", teacher), ("learner", learner)):
            result = page.request.get(BASE + "/api/admin/overview/")
            self.assertIn(result.status, (401, 403), f"{role} could access staff-only overview")
        teacher.goto(BASE + "/classes")
        expect(teacher.locator("main").first).to_be_visible(timeout=20000)
        teacher.screenshot(path=str(ARTIFACTS / "teacher-classes-1440.png"), full_page=True, animations="disabled")
        learner.goto(BASE + "/student/classes")
        expect(learner.locator("main").first).to_be_visible(timeout=20000)
        learner.screenshot(path=str(ARTIFACTS / "learner-classes-390.png"), full_page=True, animations="disabled")


    def test_04_real_two_device_classroom_lifecycle_and_event_privacy(self):
        """Create > request > approve > announce/share > teach/ink > memory."""
        teacher = self.new_page()
        learner = self.new_page(390)
        outsider = self.new_page()
        self.sign_in(teacher, "ci-teacher@example.test")
        self.sign_in(learner, "ci-learner@example.test")
        self.sign_in(outsider, "ci-outsider@example.test")

        created = self.expect_api(teacher, "POST", "/api/classes/", 201, {
            "name": "Browser Chemistry 114-116",
            "subject": "Chemistry", "institution": "Kakshya CI",
        })
        class_id = created["id"]
        classroom = f"/api/classes/{class_id}/"
        self.assertEqual(self.api(outsider, "GET", classroom)["status"], 403)
        self.assertEqual(self.api(learner, "GET", classroom)["status"], 403)

        requested = self.expect_api(
            learner, "POST", classroom + "join-requests/", 201,
            {"method": "Class code"},
        )
        request_id = requested["id"]
        teacher_events = self.expect_api(teacher, "GET", "/api/notifications/", 200)
        self.assertIn("join:" + request_id,
                      [event["id"] for event in teacher_events["notifications"]])
        self.expect_api(
            teacher, "POST", classroom + f"join-requests/{request_id}/approve/", 200, {},
        )
        self.expect_api(learner, "GET", classroom, 200)
        approved = self.expect_api(learner, "GET", "/api/notifications/", 200)
        self.assertIn("approved:" + request_id,
                      [event["id"] for event in approved["notifications"]])

        announcement = self.expect_api(
            teacher, "POST", classroom + "announcements/", 201,
            {"text": "Bring your notebook for today's lesson."},
        )
        received = self.expect_api(learner, "GET", classroom + "announcements/", 200)
        self.assertEqual(received["announcement"]["id"], announcement["id"])
        self.assertEqual(received["announcement"]["text"], announcement["text"])
        self.assertEqual(received["announcement"]["created_at"], announcement["created_at"])
        self.assertEqual(self.api(outsider, "GET", classroom + "announcements/")["status"], 403)

        events = self.expect_api(learner, "GET", "/api/notifications/", 200)
        notice_id = "announcement:" + announcement["id"]
        item = next(item for item in events["notifications"] if item["id"] == notice_id)
        self.assertTrue(item["unread"])
        self.assertEqual(item["target"], f"/student/classes/{class_id}")
        self.assertTrue(item["time"])
        self.expect_api(learner, "PATCH", "/api/notifications/", 200, {"ids": [notice_id]})
        learner.reload()
        persisted = self.expect_api(learner, "GET", "/api/notifications/", 200)
        self.assertFalse(next(i for i in persisted["notifications"] if i["id"] == notice_id)["unread"])
        unrelated = self.expect_api(outsider, "GET", "/api/notifications/", 200)
        self.assertNotIn(notice_id, [i["id"] for i in unrelated["notifications"]])
        self.assertEqual(
            self.api(outsider, "PATCH", "/api/notifications/", {"ids": [notice_id]})["status"],
            403,
        )

        private = self.expect_api(teacher, "POST", classroom + "resources/", 201, {
            "name": "Chemistry reference", "kind": "link",
            "source_url": "https://example.com/chemistry-reference",
            "visibility": "teacher-private",
        })
        resource_id = private["id"]
        resources = self.expect_api(learner, "GET", classroom + "resources/", 200)
        self.assertNotIn(resource_id, [item["id"] for item in resources])
        shared = self.expect_api(
            teacher, "PATCH", f"/api/resources/{resource_id}/", 200,
            {"visibility": "class-visible"},
        )
        self.assertEqual(shared["visibility"], "class-visible")
        resources = self.expect_api(learner, "GET", classroom + "resources/", 200)
        self.assertIn(resource_id, [item["id"] for item in resources])
        self.assertEqual(self.api(outsider, "GET", classroom + "resources/")["status"], 403)
        events = self.expect_api(learner, "GET", "/api/notifications/", 200)
        self.assertTrue(any(i["kind"] == "resource" and resource_id in i["id"]
                            for i in events["notifications"]))

        session = self.expect_api(
            teacher, "POST", classroom + "teaching-sessions/", 201,
            {"mode": "classroom"},
        )
        session_id = session["id"]
        session_api = f"/api/teaching-sessions/{session_id}/"
        self.assertEqual(self.api(outsider, "GET", session_api + "state/")["status"], 403)
        self.assertEqual(self.api(learner, "POST", session_api + "whiteboards/",
                                  {"name": "Forbidden board"})["status"], 403)
        live = self.expect_api(learner, "GET", "/api/notifications/", 200)
        self.assertIn("live:" + session_id,
                      [event["id"] for event in live["notifications"]])

        board = self.expect_api(
            teacher, "POST", session_api + "whiteboards/", 201,
            {"name": "Acids and bases", "client_key": "ci-board-1"},
        )
        self.expect_api(
            teacher, "POST", session_api + "moments/", 201,
            {"kind": "whiteboard", "whiteboard_id": board["id"],
             "client_key": "ci-moment-1"},
        )
        strokes = [{"id": "ci-ink-1", "points": [{"x": 0.1, "y": 0.2}, {"x": 0.6, "y": 0.7}]}]
        ink = {
            "target_kind": "whiteboard", "whiteboard_id": board["id"],
            "strokes": strokes, "expected_revision": 0,
        }
        updated = self.expect_api(teacher, "PUT", session_api + "annotations/", 200, ink)
        self.assertEqual(updated["revision"], 1)
        # Real multi-tab stale revision never overwrites the acknowledged ink.
        stale = self.expect_api(teacher, "PUT", session_api + "annotations/", 409, ink)
        self.assertEqual(stale["code"], "stale_annotation_revision")
        for endpoint in ("annotations/", "moments/", "whiteboards/"):
            self.assertEqual(self.expect_api(learner, "GET", session_api + endpoint, 200), [])
        learner_state = self.expect_api(learner, "GET", session_api + "state/", 200)
        self.assertFalse(learner_state["follow_enabled"])
        self.assertEqual(learner_state["current_stage"]["mode"], "hidden")
        state = self.expect_api(teacher, "GET", session_api + "state/", 200)
        stage = {"mode": "whiteboard", "board": {"id": board["id"], "name": board["name"]},
                 "follow_enabled": True, "annotations": strokes}
        change = {"current_stage": stage, "expected_revision": state["revision"]}
        self.assertEqual(self.api(learner, "PATCH", session_api + "state/", change)["status"], 403)
        self.expect_api(teacher, "PATCH", session_api + "state/", 200, change)
        learner_state = self.expect_api(learner, "GET", session_api + "state/", 200)
        self.assertTrue(learner_state["follow_enabled"])
        self.assertEqual(learner_state["current_stage"]["board"]["id"], board["id"])
        learner_ink = self.expect_api(learner, "GET", session_api + "annotations/", 200)
        self.assertEqual(learner_ink[0]["strokes"], strokes)
        self.assertEqual(self.api(outsider, "GET", session_api + "annotations/")["status"], 403)
        state = self.expect_api(teacher, "GET", session_api + "state/", 200)
        stage["follow_enabled"] = False
        self.expect_api(teacher, "PATCH", session_api + "state/", 200,
                        {"current_stage": stage, "expected_revision": state["revision"]})
        for endpoint in ("annotations/", "moments/", "whiteboards/"):
            self.assertEqual(self.expect_api(learner, "GET", session_api + endpoint, 200), [])
        learner_state = self.expect_api(learner, "GET", session_api + "state/", 200)
        self.assertFalse(learner_state["follow_enabled"])
        self.assertEqual(learner_state["current_stage"]["mode"], "hidden")
        self.assertEqual(self.expect_api(teacher, "GET", session_api + "annotations/", 200)[0]["strokes"], strokes)
        memory = self.expect_api(
            teacher, "POST", session_api + "end/", 201,
            {"title": "Chemistry CI class memory"},
        )
        memories = self.expect_api(learner, "GET", classroom + "memories/", 200)
        self.assertIn(memory["id"], [m["id"] for m in memories])
        self.assertEqual(self.api(outsider, "GET", classroom + "memories/")["status"], 403)
        self.assertFalse(any(i["id"] == "live:" + session_id for i in
                             self.expect_api(learner, "GET", "/api/notifications/", 200)["notifications"]))

        teacher.goto(BASE + f"/classes/{class_id}")
        learner.goto(BASE + f"/student/classes/{class_id}")
        expect(teacher.locator("main").first).to_be_visible(timeout=20000)
        expect(learner.locator("main").first).to_be_visible(timeout=20000)
        teacher.screenshot(path=str(ARTIFACTS / "teacher-real-class-1440.png"),
                           full_page=True, animations="disabled")
        learner.screenshot(path=str(ARTIFACTS / "learner-real-class-390.png"),
                           full_page=True, animations="disabled")

    def test_05_staff_only_writes_and_authoritative_audit(self):
        """Staff permission is enforced at endpoints, with persisted audit evidence."""
        teacher = self.new_page()
        outsider = self.new_page(390)
        operator = self.new_page()
        self.sign_in(teacher, "ci-teacher@example.test")
        self.sign_in(outsider, "ci-outsider@example.test")
        self.sign_in(operator, "ci-operator@example.test")
        outsider_user = self.expect_api(outsider, "GET", "/api/auth/me/", 200)
        user_id = outsider_user["id"]

        for page in (teacher, outsider):
            for path in (
                "/api/admin/overview/", "/api/admin/users/",
                "/api/admin/teaching-requests/", "/api/admin/support-cases/",
                "/api/admin/classes/", "/api/admin/institutions/",
                "/api/admin/subscriptions/", "/api/admin/audit/",
            ):
                self.assertIn(self.api(page, "GET", path)["status"], (401, 403), path)
            self.assertEqual(self.api(
                page, "PATCH", f"/api/admin/users/{user_id}/",
                {"teaching_enabled": True},
            )["status"], 403)
            self.assertEqual(self.api(
                page, "POST", "/api/admin/institutions/",
                {"name": "Unauthorized institution"},
            )["status"], 403)

        status_before = self.expect_api(outsider, "GET", "/api/auth/teaching-access/", 200)
        self.assertFalse(status_before["teaching_enabled"])
        updated = self.expect_api(
            operator, "PATCH", f"/api/admin/users/{user_id}/", 200,
            {"teaching_enabled": True},
        )
        self.assertTrue(updated["teaching_enabled"])
        audit = self.expect_api(operator, "GET", "/api/admin/audit/?action=user.access.updated", 200)
        records = [item for item in audit["results"] if str(item["target_id"]) == str(user_id)]
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["action"], "user.access.updated")
        self.assertIn("teaching_enabled", str(records[0].get("metadata", {})))
        self.assertEqual(self.api(outsider, "GET", "/api/admin/audit/")["status"], 403)
        operator.goto(BASE + "/staff-console-9f3c2a71/audit")
        expect(operator.locator("main").first).to_be_visible(timeout=20000)
        operator.screenshot(path=str(ARTIFACTS / "staff-audit-1440.png"),
                            full_page=True, animations="disabled")



if __name__ == "__main__":
    unittest.main(verbosity=2)
