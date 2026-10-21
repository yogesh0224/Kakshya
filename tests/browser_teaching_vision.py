"""Actual browser + Django regressions for Past Lessons, safe reuse and focus (#75 #76 #78 #82)."""
import os
import re
import unittest
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get("KAKSHYA_BASE_URL", "http://127.0.0.1:5173")
PASSWORD = os.environ.get("KAKSHYA_BROWSER_TEST_PASSWORD", "Correct-Horse-71!")
ARTIFACTS = Path(os.environ.get("KAKSHYA_BROWSER_ARTIFACTS", "artifacts/browser"))
ARTIFACTS.mkdir(parents=True, exist_ok=True)


class TeachingMemoryProjectorAcceptance(unittest.TestCase):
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

    def api(self, page, method, path, data=None):
        return page.evaluate(
            """async ({method,path,data}) => {
                const headers = {Accept: 'application/json'};
                if (method !== 'GET') {
                    const csrf = await fetch('/api/auth/csrf/', {credentials:'include'});
                    if (!csrf.ok) throw new Error('CSRF request failed');
                    headers['X-CSRFToken'] = (await csrf.json()).csrfToken;
                }
                if (data !== null) headers['Content-Type'] = 'application/json';
                const response = await fetch(path, {
                    method, credentials:'include',headers,
                    ...(data === null ? {} : {body:JSON.stringify(data)})
                });
                let payload=null;
                try {payload=await response.json();}catch{}
                return {status:response.status,payload};
            }""",
            {"method": method, "path": path, "data": data},
        )

    def require(self, page, method, path, status, data=None):
        result = self.api(page, method, path, data)
        self.assertEqual(result["status"], status, f"{method} {path}: {result}")
        return result["payload"]

    def test_01_saved_teacher_lesson_survives_refresh_and_reuses_only_materials(self):
        teacher = self.page()
        learner = self.page(390)
        outsider = self.page()
        self.login(teacher, "ci-teacher@example.test")
        self.login(learner, "ci-learner@example.test")
        self.login(outsider, "ci-outsider@example.test")

        source = self.require(teacher, "POST", "/api/classes/", 201, {
            "name": "Vision chemistry source", "subject": "Chemistry",
        })
        destination = self.require(teacher, "POST", "/api/classes/", 201, {
            "name": "Vision chemistry destination", "subject": "Science",
        })
        source_id, destination_id = source["id"], destination["id"]
        src = f"/api/classes/{source_id}/"
        dest = f"/api/classes/{destination_id}/"
        self.require(teacher, "POST", src + "memberships/", 201, {
            "email": "ci-learner@example.test", "role": "student",
        })
        resource = self.require(teacher, "POST", src + "resources/", 201, {
            "name": "Chemistry reference link",
            "kind": "link",
            "source_url": "https://example.com/chemistry-syllabus",
            "visibility": "class-visible",
        })
        session = self.require(teacher, "POST", src + "teaching-sessions/", 201, {
            "mode": "classroom",
        })
        stage = f"/api/teaching-sessions/{session['id']}/"
        self.require(teacher, "POST", stage + "moments/", 201, {
            "kind": "resource", "resource_id": resource["id"], "resource_position": 1,
            "client_key": "vision-resource-1",
        })
        board = self.require(teacher, "POST", stage + "whiteboards/", 201, {
            "name": "Chemistry explanations", "client_key": "vision-board-1",
        })
        self.require(teacher, "POST", stage + "moments/", 201, {
            "kind": "whiteboard", "whiteboard_id": board["id"],
            "client_key": "vision-whiteboard-moment-1",
        })
        strokes = [{"id": "vision-pen-1", "points": [
            {"x": 0.2, "y": 0.3}, {"x": 0.6, "y": 0.7}
        ]}]
        self.require(teacher, "PUT", stage + "annotations/", 200, {
            "target_kind": "whiteboard", "whiteboard_id": board["id"],
            "expected_revision": 0, "strokes": strokes,
        })
        memory = self.require(teacher, "POST", stage + "end/", 201, {
            "title": "Chemical reactions saved lesson",
        })
        memory_id = memory["id"]
        original = self.require(teacher, "GET", f"/api/memories/{memory_id}/", 200)
        snapshot = original["snapshot"]
        self.assertEqual(len(snapshot["trace"]), 2)
        self.assertEqual(snapshot["trace"][1]["strokes_snapshot"], strokes)
        self.assertEqual(snapshot["annotations"][0]["strokes"], strokes)

        # A different class has no implied access to this Class Memory.
        self.assertEqual(self.require(teacher, "GET", dest + "memories/", 200), [])
        self.assertIn(memory_id, [m["id"] for m in
                                  self.require(learner, "GET", src + "memories/", 200)])
        self.assertEqual(self.api(learner, "GET", dest + "memories/")["status"], 403)
        self.assertEqual(self.api(outsider, "GET", f"/api/memories/{memory_id}/")["status"], 403)

        teacher.goto(BASE + f"/classes/{source_id}/memories")
        expect(teacher.get_by_role("heading", name="Past lessons")).to_be_visible(timeout=20000)
        expect(teacher.get_by_text("Chemical reactions saved lesson").first).to_be_visible()
        expect(teacher.get_by_text("Last taught:", exact=False).first).to_be_visible()
        teacher.screenshot(path=str(ARTIFACTS / "vision-past-lessons-1440.png"),
                           full_page=True, animations="disabled")
        teacher.reload()
        expect(teacher.get_by_text("Chemical reactions saved lesson").first).to_be_visible(timeout=20000)
        teacher.goto(BASE + f"/classes/{source_id}/memory/{memory_id}")
        expect(teacher.get_by_text("Teach again with these materials")).to_be_visible(timeout=20000)
        jump = teacher.get_by_role("button", name="View final taught moment")
        expect(jump).to_be_visible()
        jump.click()
        expect(teacher.get_by_text("Moment 2 of 2").first).to_be_visible()
        teacher.screenshot(path=str(ARTIFACTS / "vision-memory-review-1440.png"),
                           full_page=True, animations="disabled")
        teacher.get_by_text("Teach again with these materials").click()
        teacher.wait_for_url(re.compile(f"/classes/{source_id}/start"), timeout=12000)
        # The source memory is a review record; the next lesson isn't its ink.
        self.require(teacher, "GET", f"/api/memories/{memory_id}/", 200)

        self.assertEqual(self.api(learner, "POST",
            dest + f"reuse-memory/{memory_id}/", {"visibility": "class-visible"})["status"], 403)
        reused = self.require(teacher, "POST",
            dest + f"reuse-memory/{memory_id}/", 200, {"visibility": "teacher-private"})
        self.assertEqual(reused["created_count"], 1)
        self.assertEqual(reused["requested_count"], 1)
        self.assertEqual(reused["resources"][0]["visibility"], "teacher-private")
        self.assertEqual(self.require(teacher, "GET", f"/api/memories/{memory_id}/", 200)
                         ["snapshot"], snapshot)
        copied = self.require(teacher, "GET", dest + "resources/", 200)
        self.assertEqual(len(copied), 1)
        self.assertNotEqual(copied[0]["id"], resource["id"])
        # Same import must be idempotent and must never turn private into shared.
        again = self.require(teacher, "POST", dest + f"reuse-memory/{memory_id}/", 200,
                             {"visibility": "class-visible"})
        self.assertEqual(again["created_count"], 0)
        self.assertEqual(again["resources"][0]["visibility"], "teacher-private")

        next_lesson = self.require(teacher, "POST", dest + "teaching-sessions/", 201, {
            "mode": "classroom",
        })
        next_stage = f"/api/teaching-sessions/{next_lesson['id']}/"
        self.assertEqual(self.require(teacher, "GET", next_stage + "annotations/", 200), [])
        self.assertEqual(self.require(teacher, "GET", next_stage + "moments/", 200), [])

        # Focus is reversible through Escape, including if native fullscreen is used.
        teacher.goto(BASE + f"/classes/{destination_id}/live")
        enter = teacher.get_by_role("button", name="Enter presentation focus")
        expect(enter).to_be_visible(timeout=20000)
        enter.click()
        exit_button = teacher.get_by_role("button", name="Exit presentation focus")
        expect(exit_button).to_be_visible(timeout=20000)
        expect(exit_button).to_be_focused()
        teacher.screenshot(path=str(ARTIFACTS / "vision-presentation-focus-1440.png"),
                           full_page=True, animations="disabled")
        teacher.keyboard.press("Escape")
        expect(enter).to_be_visible(timeout=12000)
        expect(enter).to_be_focused()
        teacher.set_viewport_size({"width": 390, "height": 850})
        expect(enter).to_be_visible()
        teacher.screenshot(path=str(ARTIFACTS / "vision-teaching-desk-390.png"),
                           full_page=True, animations="disabled")

        learner.goto(BASE + f"/classes/{source_id}/memories")
        self.assertNotIn(f"/classes/{source_id}/memories", learner.url)
