"""Real-browser integrated Library + saved-PDF ink + permission acceptance.

Uses actual isolated CI Django logins and generated PDF bytes, not mocks,
the owner's existing accounts, localStorage substitutes, or static screenshots.
"""

import io
import os
import re
import unittest
import uuid
from pathlib import Path

from pypdf import PdfWriter
from playwright.sync_api import expect, sync_playwright


BASE = os.environ.get("KAKSHYA_BASE_URL", "http://127.0.0.1:5173")
PASSWORD = os.environ.get("KAKSHYA_BROWSER_TEST_PASSWORD", "Correct-Horse-71!")
ARTIFACTS = Path(os.environ.get("KAKSHYA_BROWSER_ARTIFACTS", "artifacts/browser"))
ARTIFACTS.mkdir(parents=True, exist_ok=True)


class LibraryMemoryReplayBrowserAcceptance(unittest.TestCase):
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

    def login(self, page, account):
        page.goto(BASE + "/auth/login")
        page.locator('input[autocomplete="username"]').fill(account)
        page.locator('input[autocomplete="current-password"]').fill(PASSWORD)
        page.locator('button[type="submit"]').click()
        page.wait_for_url(re.compile(r"/app(?:$|[?#])"), timeout=20000)

    def api(self, page, method, path, payload=None):
        return page.evaluate(
            """async ({method, path, payload}) => {
                const headers = { Accept: 'application/json' };
                if (method !== 'GET') {
                    const csrf = await fetch('/api/auth/csrf/', {credentials:'include'});
                    if (!csrf.ok) throw Error('Missing CSRF');
                    headers['X-CSRFToken'] = (await csrf.json()).csrfToken;
                }
                if (payload !== null) headers['Content-Type'] = 'application/json';
                const response = await fetch(path, {
                    method, headers, credentials: 'include',
                    ...(payload === null ? {} : {body: JSON.stringify(payload)})
                });
                let data = null;
                try { data = await response.json(); } catch { /* 204 or file */ }
                return {status: response.status, data};
            }""",
            {"method": method, "path": path, "payload": payload},
        )

    def require(self, page, method, path, status, payload=None):
        actual = self.api(page, method, path, payload)
        self.assertEqual(actual["status"], status, f"{method} {path}: {actual}")
        return actual["data"]

    def test_pdf_replay_ink_library_retention_and_revoked_student_access(self):
        teacher, learner, outsider = self.page(), self.page(390), self.page(768)
        self.login(teacher, "ci-teacher@example.test")
        self.login(learner, "ci-learner@example.test")
        self.login(outsider, "ci-outsider@example.test")

        classroom = self.require(teacher, "POST", "/api/classes/", 201, {
            "name": "Integrated memory document retention", "subject": "Algebra",
        })
        cid = classroom["id"]
        room = f"/api/classes/{cid}/"
        self.require(teacher, "POST", room + "memberships/", 201, {
            "email": "ci-learner@example.test", "role": "student",
        })

        pdf = io.BytesIO()
        writer = PdfWriter()
        writer.add_blank_page(width=612, height=792)
        filename = f"integrated-replay-proof-{uuid.uuid4().hex[:8]}.pdf"
        writer.add_metadata({"/Title": filename})
        writer.write(pdf)
        csrf = self.require(teacher, "GET", "/api/auth/csrf/", 200)["csrfToken"]
        uploaded = teacher.context.request.post(
            BASE + "/api/library/assets/",
            multipart={"file": {
                "name": filename,
                "mimeType": "application/pdf",
                "buffer": pdf.getvalue(),
            }},
            headers={"X-CSRFToken": csrf, "Origin": BASE},
        )
        self.assertEqual(uploaded.status, 201, uploaded.text()[:500])
        asset_id = uploaded.json()["id"]
        resource = self.require(teacher, "POST", room + "resources/", 201, {
            "name": "Algebra annotated PDF",
            "kind": "pdf", "visibility": "class-visible", "asset_id": asset_id,
        })
        rid = resource["id"]

        session = self.require(teacher, "POST", room + "teaching-sessions/", 201, {
            "mode": "classroom",
        })
        stage = f"/api/teaching-sessions/{session['id']}/"
        self.require(teacher, "POST", stage + "moments/", 201, {
            "kind": "resource", "resource_id": rid, "resource_position": 1,
            "client_key": "replay-first-visit",
        })
        self.require(teacher, "PUT", stage + "annotations/", 200, {
            "target_kind": "resource", "resource_id": rid,
            "resource_position": 1, "expected_revision": 0,
            "strokes": [{
                "id": "real-saved-pdf-ink", "tool": "pen", "space": "workspace-v2",
                "workspaceAspectRatio": 2.75, "color": "#2563eb",
                "width": 6, "opacity": 0.95,
                "points": [{"x": 60, "y": 180}, {"x": 400, "y": 310}],
            }],
        })
        saved = self.require(teacher, "POST", stage + "end/", 201, {
            "title": "Annotated PDF saved to Class Memory",
        })
        mid = saved["id"]
        saved_ink = self.require(teacher, "GET", f"/api/memories/{mid}/", 200)["snapshot"]
        self.assertEqual(
            saved_ink["trace"][0]["strokes_snapshot"][0]["id"],
            "real-saved-pdf-ink",
        )

        self.assertEqual(self.api(outsider, "GET", f"/api/memories/{mid}/")["status"], 403)
        self.assertEqual(self.api(outsider, "GET", f"/api/resources/{rid}/file/")["status"], 403)
        self.assertEqual(self.api(learner, "DELETE", f"/api/resources/{rid}/")["status"], 403)
        self.assertEqual(self.api(teacher, "DELETE", f"/api/resources/{rid}/")["status"], 409)
        self.assertEqual(self.api(teacher, "DELETE", f"/api/library/assets/{asset_id}/")["status"], 409)

        try:
            learner.goto(BASE + f"/student/classes/{cid}/memory/{mid}")
            stage_view = learner.locator('[aria-label="Saved presentation workspace"]')
            expect(stage_view).to_be_visible(timeout=25000)
            expect(stage_view.locator('svg path').first).to_be_visible(timeout=20000)
            expect(stage_view.locator('[data-pdf-state="ready"]').first).to_be_visible(timeout=25000)
            learner.reload()
            expect(stage_view.locator('svg path').first).to_be_visible(timeout=25000)
            expect(stage_view.locator('[data-pdf-state="ready"]').first).to_be_visible(timeout=25000)

            teacher.goto(BASE + "/library")
            manage = teacher.get_by_role("button", name=f"Manage {filename}")
            expect(manage).to_be_visible(timeout=20000)
            manage.click()
            dialog = teacher.get_by_role("dialog", name="Manage resource")
            expect(dialog.get_by_role("button", name="Delete from Library")).to_be_disabled()

            self.require(teacher, "PATCH", f"/api/resources/{rid}/", 200, {
                "visibility": "teacher-private",
            })
            self.assertEqual(self.api(learner, "GET", f"/api/resources/{rid}/file/")["status"], 403)
            self.assertEqual(self.api(learner, "GET", f"/api/resources/{rid}/preview/")["status"], 403)
            self.assertEqual(self.api(learner, "GET", f"/api/memories/{mid}/")["status"], 404)
            learner.reload()
            expect(learner.get_by_role("heading", name="Class Memory unavailable", exact=True)).to_be_visible(timeout=25000)
            expect(stage_view).to_have_count(0)
            self.assertEqual(
                self.require(teacher, "GET", f"/api/memories/{mid}/", 200)["snapshot"],
                saved_ink,
            )

            self.require(teacher, "PATCH", f"/api/resources/{rid}/", 200, {
                "visibility": "class-visible",
            })
            self.assertEqual(
                self.require(learner, "GET", f"/api/memories/{mid}/", 200)["snapshot"]["trace"][0]["strokes_snapshot"],
                saved_ink["trace"][0]["strokes_snapshot"],
            )
            learner.reload()
            expect(learner.locator('[aria-label="Saved presentation workspace"] svg path').first).to_be_visible(timeout=25000)
        except Exception:
            learner.screenshot(path=str(ARTIFACTS / "library-memory-learner-failure.png"), full_page=True)
            teacher.screenshot(path=str(ARTIFACTS / "library-memory-teacher-failure.png"), full_page=True)
            raise
