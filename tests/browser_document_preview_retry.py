"""A transient Django document-preview failure must recover in the actual teaching desk."""
import os
import re
import unittest

from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get("KAKSHYA_BASE_URL", "http://127.0.0.1:5173")
PASSWORD = os.environ.get("KAKSHYA_BROWSER_TEST_PASSWORD", "Correct-Horse-71!")


class ResourcePreviewRetryAcceptance(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch(headless=True)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()

    def test_01_teacher_can_retry_failed_live_reference_preview(self):
        context = self.browser.new_context(viewport={"width": 768, "height": 850})
        self.addCleanup(context.close)
        teacher = context.new_page()
        teacher.goto(BASE + "/auth/login")
        teacher.locator('input[autocomplete="username"]').fill("ci-teacher@example.test")
        teacher.locator('input[autocomplete="current-password"]').fill(PASSWORD)
        teacher.locator('button[type="submit"]').click()
        teacher.wait_for_url(re.compile(r"/app(?:$|[?#])"), timeout=20000)

        def api(method, path, payload=None):
            return teacher.evaluate(
                """async ({method,path,payload}) => {
                  const headers = {Accept:'application/json'};
                  if (method !== 'GET') {
                    const csrf = await fetch('/api/auth/csrf/', {credentials:'include'});
                    if (!csrf.ok) throw Error('Cannot read CSRF');
                    headers['X-CSRFToken'] = (await csrf.json()).csrfToken;
                  }
                  if (payload !== null) headers['Content-Type'] = 'application/json';
                  const response = await fetch(path, {
                    method, credentials:'include',headers,
                    ...(payload === null ? {} : {body:JSON.stringify(payload)})
                  });
                  let data = null;
                  try {data = await response.json();} catch {}
                  return {status:response.status,data};
                }""",
                {"method": method, "path": path, "payload": payload})
        def required(method, path, status, payload=None):
            result = api(method, path, payload)
            self.assertEqual(result["status"], status, f"{method} {path}: {result}")
            return result["data"]

        classroom = required("POST", "/api/classes/", 201, {
            "name": "Document retry classroom", "subject": "Geography",
        })
        class_id = classroom["id"]
        item = required("POST", f"/api/classes/{class_id}/resources/", 201, {
            "name": "Atlas teaching reference",
            "kind": "link",
            "source_url": "https://example.com/atlas",
            "visibility": "class-visible",
        })
        required("POST", f"/api/classes/{class_id}/teaching-sessions/", 201, {
            "mode": "classroom",
        })

        path = f"**/api/resources/{item['id']}/preview/"
        requests = []
        def fail_until_retry(route):
            requests.append(route.request.url)
            if len(requests) == 1:
                route.fulfill(status=503, content_type="application/json",
                    body='{"detail":"Preview temporarily unavailable"}')
            else:
                route.continue_()
        teacher.route(path, fail_until_retry)
        teacher.goto(BASE + f"/classes/{class_id}/live")
        expect(teacher.get_by_text("Document preview unavailable")).to_be_visible(timeout=25000)
        expect(teacher.get_by_role("alert").filter(
            has_text="Preview temporarily unavailable")).to_be_visible()
        teacher.get_by_role("button", name="Retry document preview").click()
        expect(teacher.get_by_text("Open reference")).to_be_visible(timeout=25000)
        self.assertGreaterEqual(len(requests), 2,
            "Manual retry must bypass the previous preview cache")
        self.assertEqual(teacher.get_by_text("Document preview unavailable").count(), 0)


if __name__ == '__main__':
    unittest.main(verbosity=2)
