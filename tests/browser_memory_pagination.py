"""Real browser regression: the notebook never downloads every ink snapshot."""
import os
import re
import unittest

from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get("KAKSHYA_BASE_URL", "http://127.0.0.1:5173")
PASSWORD = os.environ.get("KAKSHYA_BROWSER_TEST_PASSWORD", "Correct-Horse-71!")


class ClassMemorySummaryBrowserAcceptance(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch(headless=True)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()

    def page(self):
        context = self.browser.new_context(viewport={"width": 1280, "height": 850})
        self.addCleanup(context.close)
        return context.new_page()

    def login(self, page):
        page.goto(BASE + "/auth/login")
        page.locator('input[autocomplete="username"]').fill("ci-teacher@example.test")
        page.locator('input[autocomplete="current-password"]').fill(PASSWORD)
        page.locator('button[type="submit"]').click()
        page.wait_for_url(re.compile(r"/app(?:$|[?#])"), timeout=20000)

    def api(self, page, method, path, payload=None):
        result = page.evaluate("""async ({method,path,payload}) => {
          const headers = {Accept:'application/json'};
          if(method!=='GET') {
            const csrf=await fetch('/api/auth/csrf/',{credentials:'include'});
            if(!csrf.ok) throw Error('Cannot obtain CSRF');
            headers['X-CSRFToken']=(await csrf.json()).csrfToken;
          }
          if(payload!==null) headers['Content-Type']='application/json';
          const response=await fetch(path,{credentials:'include',method,headers,
            ...(payload===null?{}:{body:JSON.stringify(payload)})});
          let body=null;try{body=await response.json()}catch{}
          return {status:response.status,body};
        }""", {"method": method, "path": path, "payload": payload})
        return result

    def require(self, page, method, path, code, payload=None):
        response = self.api(page, method, path, payload)
        self.assertEqual(response["status"], code, f"{path}: {response}")
        return response["body"]

    def test_notebook_uses_ink_free_page_and_detail_uses_one_memory(self):
        teacher = self.page()
        self.login(teacher)
        classroom = self.require(teacher, "POST", "/api/classes/", 201, {
            "name": "Page-sized Class Memory", "subject": "Performance",
        })
        cid = classroom["id"]
        root = f"/api/classes/{cid}/"
        resource = self.require(teacher, "POST", root + "resources/", 201, {
            "name": "Private replay test reference", "kind": "link",
            "source_url": "https://example.com/performance",
            "visibility": "class-visible",
        })
        session = self.require(teacher, "POST", root + "teaching-sessions/", 201, {
            "mode": "classroom",
        })
        stage = f"/api/teaching-sessions/{session['id']}/"
        self.require(teacher, "POST", stage + "moments/", 201, {
            "kind": "resource", "resource_id": resource["id"],
            "resource_position": 1, "client_key": "paged-history-1",
        })
        memory = self.require(teacher, "POST", stage + "end/", 201, {
            "title": "One authorized lesson",
        })
        mid = memory["id"]
        page = self.require(teacher, "GET", root + "memories/?view=summary&page_size=20", 200)
        self.assertIsInstance(page["results"], list)
        self.assertTrue(all(entry["summary"] for entry in page["results"]))
        self.assertNotIn("strokes_snapshot", str(page))
        self.assertNotIn("annotations': [{'", str(page))

        calls = []
        def on_response(response):
            if "/api/classes/" in response.url and "/memories/" in response.url or                     response.url.split("?")[0].endswith(f"/api/memories/{mid}/"):
                calls.append((response.url, response.status))
        teacher.on("response", on_response)
        teacher.goto(BASE + f"/classes/{cid}/memories")
        expect(teacher.get_by_text("One authorized lesson").first).to_be_visible(timeout=15000)
        self.assertTrue(any("view=summary" in url and code == 200 for url, code in calls),
                        f"Notebook must use compact list, calls={calls}")
        self.assertFalse(any(
            url.split("?")[0].endswith(f"/api/classes/{cid}/memories/")
            and "view=summary" not in url for url, _ in calls
        ), f"Notebook unexpectedly requested all raw snapshots: {calls}")

        calls.clear()
        teacher.goto(BASE + f"/classes/{cid}/memory/{mid}")
        expect(teacher.get_by_role("region", name="Saved teaching content")).to_be_visible(timeout=15000)
        self.assertTrue(any(url.split("?")[0].endswith(f"/api/memories/{mid}/")
                            and code == 200 for url, code in calls), f"Missing scoped detail: {calls}")
        self.assertFalse(any(url.split("?")[0].endswith(f"/api/classes/{cid}/memories/")
                             for url, _ in calls), f"Replay fetched entire history: {calls}")
