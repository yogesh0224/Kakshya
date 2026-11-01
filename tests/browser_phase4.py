"""Browser acceptance checks for server teaching access, account-local settings, support
history and safe deep links. Designed to run against actual Django/Postgres + Vite."""
import os
import re
import unittest
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get("KAKSHYA_BASE_URL", "http://127.0.0.1:5173")
PASSWORD = os.environ.get("KAKSHYA_BROWSER_TEST_PASSWORD", "Correct-Horse-71!")
ARTIFACTS = Path(os.environ.get("KAKSHYA_BROWSER_ARTIFACTS", "artifacts/browser"))
ARTIFACTS.mkdir(parents=True, exist_ok=True)


class Phase4BrowserAcceptance(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch(headless=True)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()

    def new_page(self, width=768):
        context = self.browser.new_context(viewport={"width": width, "height": 820})
        self.addCleanup(context.close)
        return context.new_page()

    def sign_in(self, page, identifier):
        page.goto(BASE + "/auth/login")
        page.locator('input[autocomplete="username"]').fill(identifier)
        page.locator('input[autocomplete="current-password"]').fill(PASSWORD)
        page.locator('button[type="submit"]').click()
        page.wait_for_url(re.compile(r"/app(?:$|[?#])"), timeout=20000)

    def api(self, page, method, path, payload=None):
        return page.evaluate(
            """async ({method, path, payload}) => {
              const headers = {Accept: 'application/json'};
              if (!['GET', 'HEAD'].includes(method)) {
                const response = await fetch('/api/auth/csrf/', {
                  credentials: 'include', headers: {Accept: 'application/json'}
                });
                if (!response.ok) throw Error('CSRF preflight unavailable');
                headers['X-CSRFToken'] = (await response.json()).csrfToken;
              }
              if (payload !== null) headers['Content-Type'] = 'application/json';
              const response = await fetch(path, {
                method, credentials: 'include', headers,
                ...(payload === null ? {} : {body: JSON.stringify(payload)})
              });
              let data = null;
              try { data = await response.json(); } catch {}
              return {status: response.status, data};
            }""",
            {"method": method, "path": path, "payload": payload}
        )

    def expect_api(self, page, method, path, code, payload=None):
        result = self.api(page, method, path, payload)
        self.assertEqual(result["status"], code, f"{method} {path}: {result}")
        return result["data"]

    def test_01_teacher_entitlement_revocation_blocks_new_sessions(self):
        teacher = self.new_page()
        learner = self.new_page(390)
        operator = self.new_page()
        self.sign_in(teacher, "ci-revocable-teacher@example.test")
        self.sign_in(learner, "ci-learner@example.test")
        self.sign_in(operator, "ci-phase4-operator@example.test")
        teacher_info = self.expect_api(teacher, "GET", "/api/auth/me/", 200)
        teacher_id = teacher_info["id"]
        # Restore even when an assertion fails so no shared browser fixture is
        # poisoned for later test cases in the suite.
        self.addCleanup(lambda: self.api(operator, "PATCH",
            f"/api/admin/users/{teacher_id}/", {"teaching_enabled": True}))
        self.assertTrue(self.expect_api(
            teacher, "GET", "/api/auth/teaching-access/", 200)["teaching_enabled"])
        self.assertFalse(self.expect_api(
            learner, "GET", "/api/auth/teaching-access/", 200)["teaching_enabled"])
        self.assertEqual(self.api(learner, "POST", "/api/classes/",
                                  {"name": "Unauthorized class"})["status"], 403)
        created = self.expect_api(teacher, "POST", "/api/classes/", 201, {
            "name": "Phase 4 entitlement test", "subject": "Practice",
        })
        classroom = f"/api/classes/{created['id']}/"
        updated = self.expect_api(
            operator, "PATCH", f"/api/admin/users/{teacher_id}/", 200,
            {"teaching_enabled": False})
        self.assertFalse(updated["teaching_enabled"])
        status = self.expect_api(teacher, "GET", "/api/auth/teaching-access/", 200)
        self.assertFalse(status["teaching_enabled"])
        self.assertEqual(self.api(teacher, "POST", "/api/classes/",
                                  {"name": "Prohibited class"})["status"], 403)
        self.assertEqual(self.api(
            teacher, "POST", classroom + "teaching-sessions/",
            {"mode": "classroom"})["status"], 403)
        teacher.goto(BASE + "/teach")
        expect(teacher.get_by_text("Teaching is paused")).to_be_visible(timeout=20000)
        teacher.screenshot(path=str(ARTIFACTS / "phase4-paused-teacher-768.png"),
                           full_page=True, animations="disabled")
        self.expect_api(operator, "PATCH", f"/api/admin/users/{teacher_id}/",
                        200, {"teaching_enabled": True})
        self.assertTrue(self.expect_api(
            teacher, "GET", "/api/auth/teaching-access/", 200)["teaching_enabled"])

    def test_02_support_history_is_server_scoped_and_retryable(self):
        student = self.new_page(390)
        teacher = self.new_page()
        self.sign_in(student, "ci-learner@example.test")
        self.sign_in(teacher, "ci-teacher@example.test")
        created = self.expect_api(student, "POST", "/api/support/cases/", 201, {
            "category": "other",
            "subject": "Browser support case for account isolation",
            "message": "Please verify this history exists only for the creator.",
        })
        cases = self.expect_api(student, "GET", "/api/support/cases/", 200)
        self.assertIn(created["id"], [item["id"] for item in cases["results"]])
        other = self.expect_api(teacher, "GET", "/api/support/cases/", 200)
        self.assertNotIn(created["id"], [item["id"] for item in other["results"]])
        student.goto(BASE + "/support")
        expect(student.get_by_text(created["subject"])).to_be_visible(timeout=20000)
        student.screenshot(path=str(ARTIFACTS / "phase4-support-mobile-390.png"),
                           full_page=True, animations="disabled")

        # A failed history fetch cannot be falsely displayed as an empty account.
        student.route("**/api/support/cases/**", lambda route: route.fulfill(
            status=503, content_type="application/json",
            body='{"detail":"Temporarily unavailable"}'))
        student.reload()
        expect(student.get_by_role("alert").first).to_be_visible(timeout=12000)
        expect(student.get_by_role("button", name="Retry support history")).to_be_visible()
        self.assertEqual(student.get_by_text(created["subject"]).count(), 0)
        student.unroute("**/api/support/cases/**")
        student.get_by_role("button", name="Retry support history").click()
        expect(student.get_by_text(created["subject"])).to_be_visible(timeout=20000)

    def test_03_preferences_are_device_local_and_retired_language_route_is_safe(self):
        first = self.new_page(390)
        second = self.new_page(768)
        self.sign_in(first, "ci-learner@example.test")
        self.sign_in(second, "ci-learner@example.test")
        # The retired language route now redirects to the profile.
        first.goto(BASE + "/settings/language")
        first.wait_for_url(re.compile(r"/settings/profile(?:$|[?#])"), timeout=15000)
        expect(first.get_by_text("English interface")).to_have_count(0)
        first.goto(BASE + "/settings/preferences")
        second.goto(BASE + "/settings/preferences")
        first_motion = first.get_by_role("button", name="Reduce motion")
        second_motion = second.get_by_role("button", name="Reduce motion")
        expect(first_motion).to_have_attribute("aria-pressed", "false", timeout=15000)
        expect(second_motion).to_have_attribute("aria-pressed", "false", timeout=15000)
        first_motion.click()
        expect(first_motion).to_have_attribute("aria-pressed", "true")
        first.reload()
        second.reload()
        expect(first.get_by_role("button", name="Reduce motion")).to_have_attribute(
            "aria-pressed", "true", timeout=15000)
        expect(second.get_by_role("button", name="Reduce motion")).to_have_attribute(
            "aria-pressed", "false", timeout=15000)
        self.assertNotEqual(first.evaluate("localStorage.getItem('kakshya:user-settings:v1')"),
                            second.evaluate("localStorage.getItem('kakshya:user-settings:v1')"))

    def test_04_stale_links_do_not_expose_classes_and_allow_recovery(self):
        anonymous = self.new_page(390)
        anonymous.goto(BASE + "/student/classes/missing/not-a-link")
        expect(anonymous.get_by_text("Page not found")).to_be_visible(timeout=18000)
        expect(anonymous.get_by_role("link", name="Sign in")).to_be_visible()

        learner = self.new_page(390)
        teacher = self.new_page(768)
        self.sign_in(learner, "ci-learner@example.test")
        self.sign_in(teacher, "ci-teacher@example.test")
        # A syntactically valid but missing UUID must never use demo fallback.
        ghost = "11111111-1111-4111-8111-111111111111"
        learner.goto(BASE + f"/student/classes/{ghost}")
        expect(learner.get_by_text("Class not found")).to_be_visible(timeout=20000)
        self.assertNotIn("Demo classroom", learner.locator("body").inner_text())
        teacher.goto(BASE + f"/classes/{ghost}")
        expect(teacher.get_by_text("Class not found")).to_be_visible(timeout=20000)
        teacher.screenshot(path=str(ARTIFACTS / "phase4-missing-teacher-768.png"),
                           full_page=True, animations="disabled")

    def test_05_background_class_polling_pauses_and_resumes(self):
        teacher = self.new_page()
        student = self.new_page(390)
        self.sign_in(teacher, "ci-teacher@example.test")
        self.sign_in(student, "ci-learner@example.test")
        created = self.expect_api(teacher, "POST", "/api/classes/", 201, {
            "name": "Phase 4 polling visibility", "subject": "Testing",
        })
        class_id = created["id"]
        self.expect_api(teacher, "POST", f"/api/classes/{class_id}/memberships/", 201,
                        {"email": "ci-learner@example.test", "role": "student"})
        calls = []
        student.on("request", lambda request: calls.append(request.url)
                   if "/api/classes/" in request.url else None)
        student.goto(BASE + f"/student/classes/{class_id}")
        expect(student.locator("main").first).to_be_visible(timeout=20000)
        student.wait_for_load_state("networkidle", timeout=20000)
        student.evaluate("""() => {
          Object.defineProperty(document, 'hidden', {configurable:true, get:() => true});
          document.dispatchEvent(new Event('visibilitychange'));
        }""")
        start = len(calls)
        student.wait_for_timeout(6500)
        self.assertEqual(len(calls), start,
                         f"Hidden student class fetched {calls[start:]} despite pause")
        student.evaluate("""() => {
          Object.defineProperty(document, 'hidden', {configurable:true, get:() => false});
          document.dispatchEvent(new Event('visibilitychange'));
        }""")
        student.wait_for_function(
            "previous => window.__phase4PollResume !== undefined || false",
            arg=start, timeout=1000
        ) if False else None
        # Visibility-triggered refresh may be debounced behind an in-flight
        # request. Give it one bounded real polling interval before failing.
        student.wait_for_timeout(12000)
        self.assertGreater(len(calls), start,
                           "Visible student class should resume checking Django")


if __name__ == "__main__":
    unittest.main(verbosity=2)
