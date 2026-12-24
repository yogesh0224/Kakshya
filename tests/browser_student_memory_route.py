"""Browser acceptance for Class Memory direct links after late enrollment.

The class-list response is intentionally stale while the authenticated
class detail and memory endpoints use real Django/PostgreSQL. The guard must
reconcile a newly approved student without bypassing revocation checks.
"""
import json
import os
import re
import unittest
from io import BytesIO
from zipfile import ZipFile, ZIP_DEFLATED
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get("KAKSHYA_BASE_URL", "http://127.0.0.1:5173")
PASSWORD = os.environ.get("KAKSHYA_BROWSER_TEST_PASSWORD", "Correct-Horse-71!")
ARTIFACTS = Path(os.environ.get("KAKSHYA_BROWSER_ARTIFACTS", "artifacts/browser"))
ARTIFACTS.mkdir(parents=True, exist_ok=True)


class StudentMemoryEnrollmentRouteRegression(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch(headless=True)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()

    def page(self):
        context = self.browser.new_context(viewport={"width": 390, "height": 850})
        self.addCleanup(context.close)
        return context.new_page()

    def login(self, page, email):
        page.goto(BASE + "/auth/login")
        page.locator('input[autocomplete="username"]').fill(email)
        page.locator('input[autocomplete="current-password"]').fill(PASSWORD)
        page.locator('button[type="submit"]').click()
        page.wait_for_url(re.compile(r"/app(?:$|[?#])"), timeout=20000)

    def api(self, page, method, path, payload=None):
        return page.evaluate(
            """async ({method, path, payload}) => {
              const headers = { Accept: 'application/json' };
              if (method !== 'GET') {
                const csrf = await fetch('/api/auth/csrf/', {credentials: 'include'});
                if (!csrf.ok) throw Error('Browser CSRF preflight failed');
                headers['X-CSRFToken'] = (await csrf.json()).csrfToken;
              }
              if (payload !== null) headers['Content-Type'] = 'application/json';
              const response = await fetch(path, {
                method, headers, credentials: 'include',
                ...(payload === null ? {} : {body: JSON.stringify(payload)})
              });
              let data = null;
              try { data = await response.json(); } catch { /* DELETE 204 */ }
              return {status: response.status, data};
            }""",
            {"method": method, "path": path, "payload": payload},
        )

    def require(self, page, method, path, expected, payload=None):
        result = self.api(page, method, path, payload)
        self.assertEqual(result["status"], expected, f"{method} {path}: {result}")
        return result["data"]

    def test_saved_wide_slide_focus_and_full_writing_preserve_overlay(self):
        """A real uploaded PPTX and Django workspace-v2 stroke share one viewport.

        This test captures exactly the regression in the owner's screenshot:
        a huge classroom writing surface made the replayed slide look tiny.
        """
        teacher_context = self.browser.new_context(viewport={"width": 1440, "height": 900})
        self.addCleanup(teacher_context.close)
        student_context = self.browser.new_context(viewport={"width": 1440, "height": 900})
        self.addCleanup(student_context.close)
        teacher = teacher_context.new_page()
        student = student_context.new_page()
        self.login(teacher, "ci-teacher@example.test")
        self.login(student, "ci-learner@example.test")
        classroom = self.require(teacher, "POST", "/api/classes/", 201, {
            "name": "Slide reader proportions", "subject": "Presentations",
        })
        class_id = classroom["id"]
        room = f"/api/classes/{class_id}/"
        self.require(teacher, "POST", room + "memberships/", 201, {
            "email": "ci-learner@example.test", "role": "student",
        })

        # Small, valid OOXML fixture, passed through Django's real asset
        # validation and preview parser. No screenshot mocks or local state.
        pptx = BytesIO()
        with ZipFile(pptx, "w", ZIP_DEFLATED) as archive:
            archive.writestr("ppt/presentation.xml",
                '<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">'
                '<p:sldSz cx="12192000" cy="6858000"/></p:presentation>')
            archive.writestr("ppt/slides/slide1.xml",
                '<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" '
                'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">'
                '<p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>'
                'Slide readability proof'
                '</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>')
        csrf = self.require(teacher, "GET", "/api/auth/csrf/", 200)["csrfToken"]
        uploaded = teacher.context.request.post(
            BASE + "/api/library/assets/",
            multipart={"file": {"name": "reader-proportions.pptx",
                                "mimeType": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
                                "buffer": pptx.getvalue()}},
            headers={"X-CSRFToken": csrf, "Origin": BASE},
        )
        self.assertEqual(uploaded.status, 201, uploaded.text()[:600])
        resource = self.require(teacher, "POST", room + "resources/", 201, {
            "name": "Slide readability proof", "kind": "pptx",
            "visibility": "class-visible", "asset_id": uploaded.json()["id"],
        })

        session = self.require(teacher, "POST", room + "teaching-sessions/", 201, {
            "mode": "classroom",
        })
        stage = f"/api/teaching-sessions/{session['id']}/"
        self.require(teacher, "POST", stage + "moments/", 201, {
            "kind": "resource", "resource_id": resource["id"],
            "resource_position": 1, "client_key": "wide-presentation-moment",
        })
        self.require(teacher, "PUT", stage + "annotations/", 200, {
            "target_kind": "resource", "resource_id": resource["id"],
            "resource_position": 1, "expected_revision": 0,
            "strokes": [{
                "id": "saved-wide-workspace-ink", "space": "workspace-v2",
                "workspaceAspectRatio": 2.75, "tool": "pen", "color": "#2563eb",
                "width": 6, "opacity": 0.95,
                "points": [{"x": -210, "y": 350}, {"x": 480, "y": 450}],
            }],
        })
        geometry = {"version": 1, "stageAspect": 16/9, "pageAspect": 16/9,
                    "pageWidthFraction": 1, "frameLeft": 0, "frameTop": 0,
                    "frameWidth": 1, "frameHeight": 1, "zoom": 1,
                    "panX": 0, "panY": 0}
        captured_ink = [{"id": "checkpoint-ink", "space": "workspace-v2",
                         "tool": "pen", "color": "#dc2626", "width": 5,
                         "points": [{"x": 400, "y": 400}, {"x": 600, "y": 500}]}]
        self.require(teacher, "PATCH", stage + "state/", 200, {
            "current_stage": {"mode": "resource", "resource_id": resource["id"], "page": 1},
            "expected_revision": 0,
            "viewport_updates": [{"client_key": "wide-presentation-moment",
                                  "resource_id": resource["id"], "page": 1,
                                  "snapshots": [{"geometry": geometry, "strokes": [], "atSeconds": 1},
                                                {"geometry": {**geometry, "zoom": 2}, "strokes": captured_ink, "atSeconds": 4}]}],
        })
        memory = self.require(teacher, "POST", stage + "end/", 201, {
            "title": "Widescreen PPTX reading proof",
        })
        try:
            url = BASE + f"/student/classes/{class_id}/memory/{memory['id']}"
            # Old links deliberately show the final saved visit.
            student.goto(url + "?moment=0&view=history")
            stage_view = student.locator('[aria-label="Saved presentation workspace"]')
            expect(stage_view).to_be_visible(timeout=25000)
            slide = stage_view.locator("[data-presentation-slide-frame]")
            expect(slide).to_be_visible()
            # A saved lesson is not a duplicate of the clean resources library:
            # annotations are always shown and the stage stays uncropped.
            expect(stage_view.locator('svg path').first).to_be_visible()
            expect(student.get_by_role("button", name="Hide saved teacher writing")).to_have_count(0)
            expect(student.get_by_role("button", name="Slide focus")).to_have_count(0)
            stage_rect = stage_view.bounding_box()
            slide_rect = slide.bounding_box()
            # Preserve actual slide proportions, rather than requiring empty gutters.
            self.assertAlmostEqual(slide_rect["width"] / slide_rect["height"], 16/9, delta=0.04)
            self.assertGreater(slide_rect["width"] / stage_rect["width"], 0.50)
            self.assertGreaterEqual(slide_rect["x"], stage_rect["x"] - 2)
            self.assertLessEqual(slide_rect["x"] + slide_rect["width"], stage_rect["x"] + stage_rect["width"] + 2)
            student.get_by_role("button", name="As taught", exact=True).click()
            group = student.get_by_role("group", name="Captured views of this visit")
            expect(group.get_by_role("button", name="View 1 · 0:01 · 100%", exact=True)).to_have_attribute("aria-current", "step")
            expect(stage_view.locator("svg path")).to_have_count(0)
            student.get_by_role("button", name="Next page or lesson moment").click()
            expect(group.get_by_role("button", name=re.compile("View 2 · 0:04 · 200%"))).to_have_attribute("aria-current", "step")
            expect(stage_view.locator("svg path").first).to_be_visible()
            self.assertIn("checkpoint=1", student.url)
            student.reload()
            expect(group.get_by_role("button", name=re.compile("View 2 · 0:04 · 200%"))).to_have_attribute("aria-current", "step", timeout=25000)
            student.get_by_role("button", name="Next page or lesson moment").click()
            expect(group.get_by_role("button", name="Final saved view")).to_have_attribute("aria-current", "step")
            student.get_by_role("button", name="Full material", exact=True).click()
            expect(group).to_have_count(0)
            expect(stage_view.locator("svg path").first).to_be_visible()
            # Expanding navigation changes viewport, not teacher ink or lesson.
            student.get_by_role("button", name="Enter focused study view").click()
            expect(stage_view.locator("svg path").first).to_be_visible()
            expect(student.get_by_role("button", name="Exit focused study view").first).to_be_visible()
            # Summary prioritizes status and next actions instead of tall
            # status/metrics/continuation cards or an exposed UUID.
            teacher.goto(BASE + f"/classes/{class_id}/live/summary")
            summary = teacher.get_by_role("region", name="Lesson summary")
            expect(summary.get_by_text("Lesson saved", exact=True)).to_be_visible(timeout=20000)
            expect(summary.get_by_role("heading", name="Slide reader proportions")).to_be_visible()
            expect(summary.get_by_role("button", name="Review Class Memory")).to_be_visible()
            expect(summary.get_by_role("button", name="Go to class")).to_be_visible()
            self.assertLess(summary.bounding_box()["height"], 525)
            expect(summary.get_by_text("Lesson ID:", exact=False)).to_be_hidden()
            summary.get_by_text("Lesson details").click()
            expect(summary.get_by_text("Lesson ID:", exact=False)).to_be_visible()
            saved = self.require(teacher, "GET", f"/api/memories/{memory['id']}/", 200)
            strokes = [doc["strokes"] for doc in saved["snapshot"]["annotations"]
                       if doc["target_kind"] == "resource"]
            self.assertTrue(any(stroke.get("space") == "workspace-v2"
                                for group in strokes for stroke in group), strokes)
        except Exception:
            student.screenshot(path=str(ARTIFACTS / "student-slide-fit-failure.png"), full_page=True)
            raise

    def test_late_enrollment_uses_scoped_detail_and_revocation_blocks_memory(self):
        teacher = self.page()
        student = self.page()
        self.login(teacher, "ci-teacher@example.test")
        self.login(student, "ci-learner@example.test")

        # Record the exact listing before enrollment; the browser will
        # continue receiving this authorized but stale response after joining.
        previous = self.require(student, "GET", "/api/classes/", 200)
        classroom = self.require(teacher, "POST", "/api/classes/", 201, {
            "name": "Late enrollment route acceptance", "subject": "Class Memory",
        })
        class_id = classroom["id"]
        self.assertNotIn(class_id, [str(item["id"]) for item in previous])
        room = f"/api/classes/{class_id}/"
        membership = self.require(teacher, "POST", room + "memberships/", 201, {
            "email": "ci-learner@example.test", "role": "student",
        })
        session = self.require(teacher, "POST", room + "teaching-sessions/", 201, {
            "mode": "classroom",
        })
        stage = f"/api/teaching-sessions/{session['id']}/"
        board = self.require(teacher, "POST", stage + "whiteboards/", 201, {
            "name": "Enrollment board", "client_key": "late-enrollment-board",
        })
        self.require(teacher, "POST", stage + "moments/", 201, {
            "kind": "whiteboard", "whiteboard_id": board["id"],
            "client_key": "late-enrollment-moment",
        })
        memory = self.require(teacher, "POST", stage + "end/", 201, {
            "title": "Late enrollment Class Memory proof",
        })
        memory_id = memory["id"]

        student.route("**/api/classes/", lambda route: route.fulfill(
            status=200, content_type="application/json",
            body=json.dumps(previous),
        ))
        detail_responses = []
        student.on("response", lambda response: detail_responses.append(response.status)
                   if response.url.endswith(f"/api/classes/{class_id}/") else None)
        url = BASE + f"/student/classes/{class_id}/memory/{memory_id}"
        try:
            student.goto(url)
            expect(student.get_by_text("Late enrollment Class Memory proof").first).to_be_visible(
                timeout=20000,
            )
            self.assertIn(200, detail_responses, "Guard did not verify late enrollment with Django")
            self.require(student, "GET", f"/api/memories/{memory_id}/", 200)

            # A stale list or previously hydrated browser membership must
            # not grant access after the teacher revokes enrollment.
            self.require(teacher, "DELETE", room + f"memberships/{membership['id']}/", 204)
            self.assertEqual(self.api(student, "GET", f"/api/memories/{memory_id}/")["status"], 403)
            student.goto(url)
            expect(student.get_by_text("You cannot access this class").first).to_be_visible(
                timeout=20000,
            )
            self.assertIn(403, detail_responses, "Revoked student was not rechecked by Django")
        except Exception:
            student.screenshot(
                path=str(ARTIFACTS / "student-late-enrollment-route-failure.png"),
                full_page=True,
            )
            print("STUDENT ROUTE FAILURE URL:", student.url,
                  "BODY:", student.locator("body").inner_text()[:1200],
                  "DETAIL STATUSES:", detail_responses, flush=True)
            raise
