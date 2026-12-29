"""Browser acceptance with synthetic Google responses. No real credentials or accounts."""
import os
import unittest
from urllib.parse import urlencode

from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get("KAKSHYA_BASE_URL", "http://localhost:5173").rstrip("/")
STATE = "a" * 43
CODE = "4/synthetic-browser-code"


class GoogleAuthBrowserTests(unittest.TestCase):
    def setUp(self):
        self.playwright = sync_playwright().start()
        self.addCleanup(self.playwright.stop)
        self.browser = self.playwright.chromium.launch(headless=True)
        self.addCleanup(self.browser.close)
        self.page = self.browser.new_page(viewport={"width": 1280, "height": 800})
        self.enabled = True
        self.callback_success = False
        self.callback_requests = []
        self.page.route("**/api/**", self.api)

    def api(self, route):
        path = route.request.url.split("?", 1)[0]
        response = {}
        status = 200
        if path.endswith("/api/auth/me/"):
            status = 403
        elif path.endswith("/api/auth/google/status/"):
            response = {"enabled": self.enabled}
        elif path.endswith("/api/auth/csrf/"):
            response = {"csrfToken": "synthetic"}
        elif path.endswith("/api/auth/google/start/"):
            response = {"authorization_url": "https://accounts.google.com/o/oauth2/v2/auth?" + urlencode({
                "client_id": "test.apps.googleusercontent.com", "redirect_uri": BASE + "/auth/google/callback",
                "response_type": "code", "scope": "openid email", "state": STATE,
                "nonce": "b" * 43, "code_challenge": "c" * 43,
                "code_challenge_method": "S256", "prompt": "select_account",
            })}
        elif path.endswith("/api/auth/google/callback/"):
            self.callback_requests.append(route.request.post_data_json)
            if self.callback_success:
                response = {
                    "id": "00000000-0000-4000-8000-000000000001", "email": "synthetic@gmail.com",
                    "name": "Synthetic User", "email_verified": True, "is_active": True,
                    "is_staff": False, "is_superuser": False, "must_change_password": False,
                    "teaching_enabled": False, "can_create_personal_class": False,
                }
            else:
                status = 400
        elif path.endswith("/api/classes/"):
            response = []
        route.fulfill(status=status, json=response)

    def test_buttons_only_appear_when_enabled_and_password_stays_available(self):
        for path in ("/auth/login", "/auth/register"):
            with self.subTest(path=path):
                self.enabled = True
                self.page.goto(BASE + path)
                expect(self.page.get_by_role("button", name="Continue with Google")).to_be_visible()
                expect(self.page.locator("input[type=password]")).to_be_visible()
                self.enabled = False
                with self.page.expect_response("**/api/auth/google/status/"):
                    self.page.reload()
                expect(self.page.locator("input[type=password]")).to_be_visible()
                expect(self.page.get_by_role("button", name="Continue with Google")).to_have_count(0)

    def test_start_uses_only_google_and_callback_scrubs_code_on_failure(self):
        # Never send traffic to the real identity provider.
        self.page.route("https://accounts.google.com/**", lambda route: route.fulfill(
            content_type="text/html", body="Synthetic Google authorization destination"
        ))
        self.page.goto(BASE + "/auth/login")
        self.page.get_by_role("button", name="Continue with Google").click()
        self.page.wait_for_url("https://accounts.google.com/o/oauth2/v2/auth**")
        self.page.goto(BASE + "/auth/google/callback?" + urlencode({"code": CODE, "state": STATE}))
        expect(self.page.get_by_role("heading", name="Google sign-in incomplete")).to_be_visible()
        self.assertEqual(self.page.url, BASE + "/auth/google/callback")
        self.assertEqual(self.callback_requests, [{"code": CODE, "state": STATE}])
        expect(self.page.get_by_role("link", name="Back to sign in")).to_be_visible()

    def test_verified_callback_creates_one_frontend_session(self):
        self.callback_success = True
        self.page.goto(BASE + "/auth/google/callback?" + urlencode({"code": CODE, "state": STATE}))
        self.page.wait_for_url(BASE + "/app")
        self.assertEqual(self.callback_requests, [{"code": CODE, "state": STATE}])
        self.assertTrue(self.page.evaluate(
            """code => !Object.keys(localStorage).some(k => (localStorage.getItem(k) || '').includes(code)) &&
                     !Object.keys(sessionStorage).some(k => (sessionStorage.getItem(k) || '').includes(code))""", CODE
        ))
