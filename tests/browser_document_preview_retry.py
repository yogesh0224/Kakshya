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
        # A link is rendered as a separate reference card, not via the
        # document-preview endpoint. Upload a real tiny PNG asset so this
        # exercises the authenticated resource-preview component.
        asset = teacher.evaluate("""async () => {
          const token = (await (await fetch('/api/auth/csrf/', {
            credentials: 'include'})).json()).csrfToken;
          const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7+KkMAAAAASUVORK5CYII=';
          const bytes = Uint8Array.from(atob(png), char => char.charCodeAt(0));
          const form = new FormData();
          form.append('file', new Blob([bytes], {type:'image/png'}), 'atlas-preview.png');
          const response = await fetch('/api/library/assets/', {
            method:'POST', credentials:'include', headers:{'X-CSRFToken':token},
            body:form,
          });
          return {status:response.status, data:await response.json()};
        }""")
        self.assertEqual(asset["status"], 201, asset)
        item = required("POST", f"/api/classes/{class_id}/resources/", 201, {
            "name": "Atlas teaching image",
            "kind": "image",
            "asset_id": asset["data"]["id"],
            "visibility": "class-visible",
        })
        # Use the real preflight to hydrate the newly added material and pass
        # its selected ID into the live teaching desk, rather than opening a
        # blank, unprepared live route.
        teacher.goto(BASE + f"/classes/{class_id}/start")
        expect(teacher.get_by_text("Atlas teaching image").first).to_be_visible(timeout=20000)
        item_button = teacher.get_by_role("button", name=re.compile(r"Atlas teaching image"))
        expect(item_button).to_be_visible(timeout=20000)
        if item_button.get_attribute("aria-pressed") != "true":
            item_button.click()
        self.assertEqual(item_button.get_attribute("aria-pressed"), "true")
        start = teacher.get_by_role("button", name="Start teaching")
        expect(start).to_be_enabled(timeout=20000)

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
        start.click()
        teacher.wait_for_url(re.compile(rf"/classes/{class_id}/live"), timeout=20000)
        expect(teacher.get_by_text("Document preview unavailable")).to_be_visible(timeout=25000)
        expect(teacher.get_by_role("alert").filter(
            has_text="Preview temporarily unavailable")).to_be_visible()
        teacher.get_by_role("button", name="Retry document preview").click()
        expect(teacher.get_by_role("img", name="Atlas teaching image")).to_be_visible(timeout=25000)
        self.assertGreaterEqual(len(requests), 2,
            "Manual retry must bypass the previous preview cache")
        self.assertEqual(teacher.get_by_text("Document preview unavailable").count(), 0)


if __name__ == '__main__':
    unittest.main(verbosity=2)
