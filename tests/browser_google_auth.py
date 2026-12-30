"""Browser acceptance with synthetic Google responses. No real credentials or accounts."""
import os
import unittest
from urllib.parse import urlencode

from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get("KAKSHYA_BASE_URL", "http://localhost:5173").rstrip("/")
STATE = "a" * 43
CODE = "4/synthetic-browser-code"
CONFIRMATION = "d" * 43
IDENTITY = {
    "id": "00000000-0000-4000-8000-000000000001", "email": "synthetic@gmail.com",
    "name": "Synthetic User", "email_verified": True, "is_active": True,
    "is_staff": False, "is_superuser": False, "must_change_password": False,
    "teaching_enabled": False, "can_create_personal_class": False,
}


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
        self.authenticated = False
        self.linked = False
        self.needs_reconnect = False
        self.has_password = True
        self.connection_requests = []
        self.connection_failure = False
        self.connection_unavailable = False
        self.page.route("**/api/**", self.api)

    def api(self, route):
        path = route.request.url.split("?", 1)[0]
        response = {}
        status = 200
        if path.endswith("/api/auth/me/"):
            if self.authenticated:
                response = IDENTITY
            else:
                status = 403
        elif path.endswith("/api/auth/google/connection/"):
            if self.connection_unavailable:
                status = 503
            else:
                response = {
                    "enabled": self.enabled, "linked": self.linked,
                    "can_connect": self.enabled and self.has_password and (not self.linked or self.needs_reconnect),
                    "can_disconnect": self.linked and self.has_password,
                    "needs_reconnect": self.needs_reconnect, "has_password": self.has_password,
                }
        elif path.endswith("/api/auth/google/link/callback/"):
            self.connection_requests.append(("callback", route.request.post_data_json))
            response = {"status": "password_confirmation_required", "confirmation_id": CONFIRMATION,
                        "email": IDENTITY["email"]}
        elif path.endswith("/api/auth/google/link/confirm/"):
            self.connection_requests.append(("confirm", route.request.post_data_json))
            if self.connection_failure:
                status = 400
            else:
                self.linked = True
                self.needs_reconnect = False
                response = {"linked": True}
        elif path.endswith("/api/auth/google/disconnect/"):
            self.connection_requests.append(("disconnect", route.request.post_data_json))
            self.linked = False
            self.needs_reconnect = False
            response = {"linked": False}
        elif path.endswith("/api/auth/google/status/"):
            response = {"enabled": self.enabled}
        elif path.endswith("/api/auth/csrf/"):
            response = {"csrfToken": "synthetic"}
        elif path.endswith(("/api/auth/google/start/", "/api/auth/google/link/start/")):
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


    def open_security(self):
        self.authenticated = True
        self.page.goto(BASE + "/auth/login")
        self.page.wait_for_url(BASE + "/app")
        self.page.goto(BASE + "/settings/security")
        return self.page.get_by_role("region", name="Connected accounts")

    def test_link_requires_explicit_password_and_keeps_existing_session(self):
        self.page.route("https://accounts.google.com/**", lambda route: route.fulfill(
            content_type="text/html", body="Synthetic Google authorization destination"
        ))
        panel = self.open_security()
        expect(panel.get_by_text("Not connected", exact=True)).to_be_visible()
        with self.page.expect_request("**/api/auth/google/link/start/"):
            panel.get_by_role("button", name="Connect Google").click()
        self.page.wait_for_url("https://accounts.google.com/o/oauth2/v2/auth**")
        self.page.goto(BASE + "/auth/google/callback?" + urlencode({"code": CODE, "state": STATE}))
        expect(self.page.get_by_role("heading", name="Confirm Google connection")).to_be_visible()
        self.assertEqual(self.page.url, BASE + "/auth/google/callback")
        self.assertEqual(self.connection_requests, [("callback", {"code": CODE, "state": STATE})])
        self.assertEqual(self.callback_requests, [])
        expect(self.page.get_by_role("button", name="Confirm connection")).to_be_disabled()
        self.page.get_by_label("Current Kakshya password").fill("synthetic-password")
        self.page.get_by_role("button", name="Confirm connection").click()
        self.page.wait_for_url(BASE + "/settings/security")
        expect(panel.get_by_text("Connected", exact=True)).to_be_visible()
        self.assertEqual(self.connection_requests[-1], ("confirm", {
            "confirmation_id": CONFIRMATION, "password": "synthetic-password"
        }))
        self.assertTrue(self.page.evaluate(
            """secret => !Object.keys(localStorage).some(k => (localStorage.getItem(k) || '').includes(secret)) &&
                          !Object.keys(sessionStorage).some(k => (sessionStorage.getItem(k) || '').includes(secret))""", CONFIRMATION
        ))

    def test_wrong_password_never_retries_confirmation(self):
        self.authenticated = True
        self.connection_failure = True
        self.page.goto(BASE + "/auth/google/callback?" + urlencode({"code": CODE, "state": STATE}))
        self.page.get_by_label("Current Kakshya password").fill("wrong")
        self.page.get_by_role("button", name="Confirm connection").click()
        expect(self.page.get_by_role("heading", name="Google connection incomplete")).to_be_visible()
        expect(self.page.get_by_role("button", name="Confirm connection")).to_have_count(0)
        self.assertEqual(len(self.connection_requests), 2)
        self.assertEqual(self.callback_requests, [])

    def test_disconnect_requires_password_and_refreshes_server_status(self):
        self.linked = True
        panel = self.open_security()
        panel.get_by_role("button", name="Disconnect Google").click()
        expect(panel.get_by_role("button", name="Confirm disconnection")).to_be_disabled()
        panel.get_by_label("Confirm Kakshya password").fill("synthetic-password")
        panel.get_by_role("button", name="Cancel").click()
        self.assertEqual(self.connection_requests, [])
        panel.get_by_role("button", name="Disconnect Google").click()
        expect(panel.get_by_label("Confirm Kakshya password")).to_have_value("")
        panel.get_by_label("Confirm Kakshya password").fill("synthetic-password")
        panel.get_by_role("button", name="Confirm disconnection").click()
        expect(panel.get_by_text("Not connected", exact=True)).to_be_visible()
        self.assertEqual(self.connection_requests, [("disconnect", {"password": "synthetic-password"})])

    def test_google_only_cannot_disconnect_and_password_guidance_is_visible(self):
        self.linked = True
        self.has_password = False
        panel = self.open_security()
        expect(panel.get_by_text("Google is your only sign-in method.", exact=False)).to_be_visible()
        expect(panel.get_by_role("button", name="Disconnect Google")).to_have_count(0)
        expect(self.page.get_by_text("You do not have a Kakshya password.", exact=False)).to_be_visible()

    def test_reconnect_and_disabled_provider_states(self):
        self.linked = True
        self.needs_reconnect = True
        panel = self.open_security()
        expect(panel.get_by_role("button", name="Reconnect Google")).to_be_visible()
        self.enabled = False
        self.page.reload()
        expect(panel.get_by_role("button", name="Disconnect Google")).to_be_visible()
        expect(panel.get_by_role("button", name="Reconnect Google")).to_have_count(0)

    def test_unavailable_status_does_not_claim_disconnected(self):
        self.connection_unavailable = True
        panel = self.open_security()
        expect(panel.get_by_text("Google connection status is unavailable.")).to_be_visible()
        expect(panel.get_by_role("button", name="Connect Google")).to_have_count(0)
        self.connection_unavailable = False
        panel.get_by_role("button", name="Retry").click()
        expect(panel.get_by_role("button", name="Connect Google")).to_be_visible()
