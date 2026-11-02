"""Real two-account learner request discovery, privacy and approval flow (#231)."""
import os
import re
import unittest

from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get("KAKSHYA_BASE_URL", "http://127.0.0.1:5173")
PASSWORD = os.environ.get("KAKSHYA_BROWSER_TEST_PASSWORD", "Correct-Horse-71!")


class LearnerClassRequestsAcceptance(unittest.TestCase):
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

    def login(self, page, identity):
        page.goto(BASE + "/auth/login")
        page.locator('input[autocomplete="username"]').fill(identity)
        page.locator('input[autocomplete="current-password"]').fill(PASSWORD)
        page.locator('button[type="submit"]').click()
        page.wait_for_url(re.compile(r"/app(?:$|[?#])"), timeout=20000)

    def api(self, page, method, path, payload=None):
        return page.evaluate("""async ({method,path,payload}) => {
          const headers={Accept:'application/json'};
          if(method!=='GET') {
            const csrf=await fetch('/api/auth/csrf/',{credentials:'include'});
            if(!csrf.ok) throw Error('CSRF unavailable');
            headers['X-CSRFToken']=(await csrf.json()).csrfToken;
          }
          if(payload!==null) headers['Content-Type']='application/json';
          const res=await fetch(path,{method,credentials:'include',headers,
            ...(payload===null?{}:{body:JSON.stringify(payload)})});
          let data=null;try{data=await res.json()}catch{}
          return {status:res.status,data};
        }""", {"method": method, "path": path, "payload": payload})

    def require(self, page, method, path, status, payload=None):
        result = self.api(page, method, path, payload)
        self.assertEqual(result["status"], status, f"{method} {path}: {result}")
        return result["data"]

    def test_pending_request_survives_navigation_and_teacher_approval(self):
        teacher = self.page()
        learner = self.page(390)
        outsider = self.page()
        self.login(teacher, "ci-teacher@example.test")
        self.login(learner, "ci-learner@example.test")
        self.login(outsider, "ci-outsider@example.test")
        room = self.require(teacher, "POST", "/api/classes/", 201, {
            "name": "Pending Requests Physics", "subject": "Physics",
        })
        cid = room["id"]
        base = f"/api/classes/{cid}/"
        request = self.require(learner, "POST", base + "join-requests/", 201, {
            "method": "Class code",
        })
        self.assertEqual(request["status"], "pending")

        other = self.require(outsider, "GET", "/api/classes/join-requests/mine/", 200)
        self.assertNotIn(cid, [row["class_id"] for row in other])
        self.assertNotIn(cid, [item["id"] for item in self.require(learner, "GET", "/api/classes/", 200)])

        learner.goto(BASE + "/classes?view=learning")
        section = learner.get_by_role("region", name="Class requests")
        expect(section).to_be_visible(timeout=15000)
        expect(section.get_by_text("Pending Requests Physics")).to_be_visible()
        expect(section.get_by_text("Pending teacher approval")).to_be_visible()
        self.assertEqual(section.get_by_role("link", name="Open invitation").get_attribute("href"),
                         "/join/" + room["class_code"])
        learner.reload()
        expect(section.get_by_text("Pending teacher approval")).to_be_visible(timeout=15000)

        self.require(teacher, "POST",
                     base + f"join-requests/{request['id']}/approve/", 200, {})
        section.get_by_role("button", name="Refresh requests").click()
        expect(section.get_by_role("button", name="Refresh joined classes")).to_be_visible(
            timeout=15000,
        )
        section.get_by_role("button", name="Refresh joined classes").click()
        expect(learner.get_by_role("link", name=re.compile("Pending Requests Physics"))).to_be_visible(
            timeout=15000,
        )
        expect(section.get_by_text("Pending teacher approval")).to_have_count(0, timeout=15000)
        expect(section.get_by_text("No class requests to show.")).to_be_visible(timeout=15000)
        self.assertEqual(self.require(learner, "GET", base, 200)["membership_role"], "student")

