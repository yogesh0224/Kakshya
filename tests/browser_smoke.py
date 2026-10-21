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
                    menu = page.locator(".landing-v6-menu-button")
                    expect(menu).to_be_visible()
                    menu.click()
                    expect(page.get_by_role("navigation", name="Mobile navigation")).to_be_visible()
                    self.assertEqual(menu.get_attribute("aria-expanded"), "true")
                    page.keyboard.press("Escape")
                    expect(page.get_by_role("navigation", name="Mobile navigation")).to_have_count(0)
                    expect(menu).to_be_focused()
                    page.evaluate('document.documentElement.style.zoom = "2"')
                    page.screenshot(path=str(ARTIFACTS / "landing-390-zoom200.png"), full_page=True, animations="disabled")

    def test_02_auth_validation_and_server_errors(self):
        page = self.new_page(390)
        page.goto(BASE + "/auth/register")
        expect(page.get_by_role("heading", name="Create your account")).to_be_visible()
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


if __name__ == "__main__":
    unittest.main(verbosity=2)
