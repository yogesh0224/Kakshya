"""Real browser acceptance: all nine admin screens and throttled Django class routes.

This is a regression gate, not a substitute for real screen reader/hardware QA.
"""
import os
import re
import unittest
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get("KAKSHYA_BASE_URL", "http://127.0.0.1:5173")
PASSWORD = os.environ.get("KAKSHYA_BROWSER_TEST_PASSWORD", "Correct-Horse-71!")
ARTIFACTS = Path(os.environ.get("KAKSHYA_BROWSER_ARTIFACTS", "artifacts/browser"))
ARTIFACTS.mkdir(parents=True, exist_ok=True)


class StaffAndPerformanceBrowserAcceptance(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch(headless=True)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()

    def page(self, width=1440):
        context = self.browser.new_context(viewport={"width": width, "height": 850})
        self.addCleanup(context.close)
        return context.new_page()

    def login(self, page, identifier):
        page.goto(BASE + "/auth/login")
        page.locator('input[autocomplete="username"]').fill(identifier)
        page.locator('input[autocomplete="current-password"]').fill(PASSWORD)
        page.locator('button[type="submit"]').click()
        page.wait_for_url(re.compile(r"/app(?:$|[?#])"), timeout=20000)

    def api(self, page, method, path, payload=None):
        return page.evaluate(
            """async ({method,path,payload}) => {
                const headers = {Accept:'application/json'};
                if (method !== 'GET') {
                    const csrf = await fetch('/api/auth/csrf/', {credentials:'include'});
                    if (!csrf.ok) throw Error('CSRF preflight failed');
                    headers['X-CSRFToken'] = (await csrf.json()).csrfToken;
                }
                if (payload !== null) headers['Content-Type'] = 'application/json';
                const response = await fetch(path, {
                    method,credentials:'include',headers,
                    ...(payload === null ? {} : {body:JSON.stringify(payload)})
                });
                let data = null;
                try { data = await response.json(); } catch {}
                return {status:response.status,data};
            }""",
            {"method": method, "path": path, "payload": payload},
        )

    def require(self, page, method, path, code, payload=None):
        response = self.api(page, method, path, payload)
        self.assertEqual(response["status"], code,
                         f"{method} {path}: {response}")
        return response["data"]

    def test_01_all_nine_staff_screens_at_mobile_tablet_desktop(self):
        operator = self.page()
        self.login(operator, "ci-operator@example.test")
        people = self.require(operator, "GET", "/api/admin/users/", 200)
        account_id = next(item["id"] for item in people["results"]
                          if item.get("username") == "ci-teacher")
        destinations = [
            ("/staff-console-9f3c2a71", "Platform overview"),
            ("/staff-console-9f3c2a71/users", "Accounts"),
            ("/staff-console-9f3c2a71/users/new", "Create managed account"),
            (f"/staff-console-9f3c2a71/users/{account_id}", re.compile(r"^Manage")),
            ("/staff-console-9f3c2a71/subscriptions", "Institutions & subscriptions"),
            ("/staff-console-9f3c2a71/teaching", "Teaching requests"),
            ("/staff-console-9f3c2a71/support", "Support cases"),
            ("/staff-console-9f3c2a71/audit", "Audit log"),
            ("/staff-console-9f3c2a71/classes", "Classes"),
        ]
        for width in (390, 768, 1440):
            operator.set_viewport_size({"width": width, "height": 850})
            for path, heading in destinations:
                with self.subTest(width=width, route=path):
                    operator.goto(BASE + path)
                    expect(operator.locator("main")).to_be_visible(timeout=16000)
                    expect(operator.get_by_role("heading", level=1, name=heading)).to_be_visible(timeout=16000)
                    self.assertEqual(operator.locator("h1").count(), 1)
                    expect(operator.get_by_role("navigation", name=
                        "Admin mobile navigation" if width < 1024 else "Admin navigation")).to_be_visible()
                    overflow = operator.evaluate(
                        "document.documentElement.scrollWidth - window.innerWidth")
                    self.assertLessEqual(overflow, 14,
                                         f"Page-level overflow {overflow}px on {path} at {width}px")
                    if width in (390, 1440):
                        filename = re.sub(r"[^a-z0-9]+", "-", path.strip("/") or "overview")
                        operator.screenshot(
                            path=str(ARTIFACTS / f"admin-{filename}-{width}.png"),
                            full_page=True, animations="disabled")
        operator.set_viewport_size({"width": 768, "height": 850})
        operator.goto(BASE + "/staff-console-9f3c2a71/subscriptions")
        operator.evaluate('document.documentElement.style.zoom = "2"')
        expect(operator.get_by_role("heading", level=1, name="Institutions & subscriptions")).to_be_visible()
        operator.screenshot(path=str(ARTIFACTS / "admin-subscriptions-200pct.png"),
                            full_page=True, animations="disabled")

        operator.route("**/api/admin/audit/**", lambda route: route.fulfill(
            status=503, content_type="application/json",
            body='{"detail":"Audit system temporarily unavailable."}'))
        operator.goto(BASE + "/staff-console-9f3c2a71/audit")
        expect(operator.get_by_role("alert")).to_contain_text(
            "Could not verify the audit log", timeout=16000)
        expect(operator.get_by_role("button", name="Retry audit log")).to_be_visible()
        operator.unroute("**/api/admin/audit/**")
        operator.get_by_role("button", name="Retry audit log").click()
        expect(operator.get_by_text("Audit history is unavailable")).to_have_count(0, timeout=16000)

    def test_02_slow_classroom_requests_recover_without_request_storm(self):
        teacher = self.page()
        learner = self.page(390)
        self.login(teacher, "ci-teacher@example.test")
        self.login(learner, "ci-learner@example.test")
        created = self.require(teacher, "POST", "/api/classes/", 201, {
            "name": "Weak network classroom", "subject": "Performance",
        })
        classroom_id = created["id"]
        self.require(teacher, "POST", f"/api/classes/{classroom_id}/memberships/", 201, {
            "email": "ci-learner@example.test", "role": "student",
        })
        cdp = learner.context.new_cdp_session(learner)
        cdp.send("Network.enable")
        cdp.send("Network.emulateNetworkConditions", {
            "offline": False, "latency": 550,
            "downloadThroughput": 16000, "uploadThroughput": 16000,
        })
        class_calls = []
        learner.on("request", lambda req: class_calls.append(req.url)
                   if "/api/classes/" in req.url else None)
        learner.goto(BASE + f"/student/classes/{classroom_id}")
        expect(learner.locator("main").first).to_be_visible(timeout=20000)
        expect(learner.get_by_text("Weak network classroom").first).to_be_visible(timeout=25000)
        learner.wait_for_function(
            """() => performance.getEntriesByType('mark')
                    .some(e => e.name.startsWith('kakshya:student-class-ready:ok'))""",
            timeout=25000,
        )
        self.assertLessEqual(len(class_calls), 12,
                             f"Slow class load triggered {len(class_calls)} classroom requests")
        learner.screenshot(path=str(ARTIFACTS / "student-class-slow-390.png"),
                           full_page=True, animations="disabled")
        # Verify background pause AND recovery under the same slow connection.
        learner.evaluate("""() => {
            Object.defineProperty(document, 'hidden', {configurable:true, get:() => true});
            document.dispatchEvent(new Event('visibilitychange'));
        }""")
        before = len(class_calls)
        learner.wait_for_timeout(6700)
        self.assertEqual(len(class_calls), before, "Hidden tab continued class polling")
        learner.evaluate("""() => {
            Object.defineProperty(document, 'hidden', {configurable:true, get:() => false});
            document.dispatchEvent(new Event('visibilitychange'));
        }""")
        learner.wait_for_timeout(2600)
        self.assertGreater(len(class_calls), before, "Visible tab did not revalidate")
        self.assertLessEqual(len(class_calls) - before, 7,
                             "Foreground wake created redundant request storm")
        cdp.send("Network.emulateNetworkConditions", {
            "offline": False, "latency": 0,
            "downloadThroughput": -1, "uploadThroughput": -1,
        })


if __name__ == "__main__":
    unittest.main(verbosity=2)
