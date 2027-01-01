"""Chromium keyboard-accessible chronological Class Memory regression, teacher/student."""
import os
import re
import unittest
from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get("KAKSHYA_BASE_URL", "http://127.0.0.1:5173")
PASSWORD = os.environ.get("KAKSHYA_BROWSER_TEST_PASSWORD", "Correct-Horse-71!")


class MemoryMomentKeyboardAcceptance(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch(headless=True)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()

    def new_page(self, width):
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
                method, credentials:'include', headers,
                ...(payload === null ? {} : {body:JSON.stringify(payload)})
              });
              let data = null;
              try {data=await response.json();} catch {}
              return {status:response.status,data};
            }""",
            {"method": method, "path": path, "payload": payload}
        )

    def require(self, page, method, path, code, payload=None):
        result = self.api(page, method, path, payload)
        self.assertEqual(result["status"], code, f"{method} {path}: {result}")
        return result["data"]

    def check_moment_keyboard(self, page, url):
        page.goto(BASE + url)
        group = page.get_by_role("group", name="Lesson notes")
        expect(group).to_be_visible(timeout=20000)
        chips = group.get_by_role("button")
        expect(chips).to_have_count(2)
        chips.first.focus()
        chips.first.press("End")
        expect(chips.last).to_be_focused()
        expect(chips.last).to_have_attribute("aria-current", "location")
        chips.last.press("Home")
        expect(chips.first).to_be_focused()
        expect(chips.first).to_have_attribute("aria-current", "location")
        chips.first.press("ArrowRight")
        expect(chips.last).to_be_focused()
        expect(chips.last).to_have_attribute("aria-current", "location")
        chips.last.press("ArrowLeft")
        expect(chips.first).to_be_focused()
        expect(chips.first).to_have_attribute("aria-current", "location")
        expect(page.get_by_role("main", name="Class Memory reader")).to_be_visible()
        page.get_by_role("button", name="Enter focused study view").click()
        expect(page.get_by_role("button", name="Exit focused study view")).to_be_visible()
        page.get_by_role("button", name="Exit focused study view").click()

    def test_cookie_only_student_opens_lesson_without_home_redirect(self):
        teacher = self.new_page(1440)
        learner = self.new_page(390)
        self.login(teacher, "ci-teacher@example.test")
        self.login(learner, "ci-learner@example.test")
        room = self.require(teacher, "POST", "/api/classes/", 201, {"name": "Direct lesson link"})
        path = f"/api/classes/{room['id']}/"
        self.require(teacher, "POST", path + "memberships/", 201, {
            "email": "ci-learner@example.test", "role": "student",
        })
        session = self.require(teacher, "POST", path + "teaching-sessions/", 201, {"mode": "classroom"})
        stage = f"/api/teaching-sessions/{session['id']}/"
        board = self.require(teacher, "POST", stage + "whiteboards/", 201, {
            "name": "Proof", "client_key": "proof-board",
        })
        self.require(teacher, "POST", stage + "moments/", 201, {
            "kind": "whiteboard", "whiteboard_id": board["id"],
        })
        memory = self.require(teacher, "POST", stage + "end/", 201, {"title": "Proof"})
        fresh = self.new_page(390)
        fresh.context.add_cookies(learner.context.cookies())
        link = f"/student/classes/{room['id']}/memory/{memory['id']}?moment=0"
        fresh.goto(BASE + link)
        expect(fresh.get_by_role("main", name="Class Memory reader")).to_be_visible(timeout=20000)
        self.assertIn(link, fresh.url)
        guest = self.new_page(390)
        guest.goto(BASE + link)
        guest.wait_for_url(re.compile(r"/auth/login(?:$|[?#])"), timeout=12000)

    def test_teacher_student_keyboard_navigation_preserves_memory(self):
        teacher = self.new_page(1440)
        learner = self.new_page(390)
        self.login(teacher, "ci-teacher@example.test")
        self.login(learner, "ci-learner@example.test")
        cls = self.require(teacher, "POST", "/api/classes/", 201, {
            "name": "Keyboard chronology", "subject": "Geography",
        })
        class_id = cls["id"]
        room = f"/api/classes/{class_id}/"
        self.require(teacher, "POST", room + "memberships/", 201, {
            "email": "ci-learner@example.test", "role": "student",
        })
        links = []
        for name in ("Atlas chapter one", "Atlas chapter two"):
            link = self.require(teacher, "POST", room + "resources/", 201, {
                "name": name, "kind": "link",
                "source_url": "https://example.com/" + name.lower().replace(" ", "-"),
                "visibility": "class-visible",
            })
            links.append(link)
        session = self.require(teacher, "POST", room + "teaching-sessions/", 201, {
            "mode": "classroom",
        })
        stage = f"/api/teaching-sessions/{session['id']}/"
        for index, link in enumerate(links):
            self.require(teacher, "POST", stage + "moments/", 201, {
                "kind": "resource", "resource_id": link["id"],
                "resource_position": 1, "client_key": f"keyboard-{index}",
            })
        memory = self.require(teacher, "POST", stage + "end/", 201, {
            "title": "Keyboard lesson memory",
        })
        before = self.require(teacher, "GET", f"/api/memories/{memory['id']}/", 200)
        self.check_moment_keyboard(teacher, f"/classes/{class_id}/memory/{memory['id']}")
        # Both roles use the same reader; verify its viewport-level keys.
        learner.goto(BASE + f"/student/classes/{class_id}/memory/{memory['id']}?view=history")
        reader = learner.get_by_role("main", name="Class Memory reader")
        expect(reader).to_be_visible(timeout=20000)
        reader.focus()
        reader.press("End")
        learner.wait_for_url(re.compile(r"[?]moment=1(?:$|&)"), timeout=12000)
        # Route search-param updates can change focus after End. Send each
        # navigation key to the reader itself, not an unrelated browser
        # control that legitimately owns Home/arrow keyboard behavior.
        reader.press("Home")
        learner.wait_for_url(re.compile(r"[?]moment=0(?:$|&)"), timeout=12000)
        reader.press("ArrowRight")
        learner.wait_for_url(re.compile(r"[?]moment=1(?:$|&)"), timeout=12000)
        reader.press("ArrowLeft")
        learner.wait_for_url(re.compile(r"[?]moment=0(?:$|&)"), timeout=12000)
        after = self.require(teacher, "GET", f"/api/memories/{memory['id']}/", 200)
        self.assertEqual(before["snapshot"], after["snapshot"])


    def test_revisited_moments_preserve_order_and_private_class_boundary(self):
        teacher = self.new_page(1440)
        learner = self.new_page(390)
        outsider = self.new_page(768)
        self.login(teacher, "ci-teacher@example.test")
        self.login(learner, "ci-learner@example.test")
        self.login(outsider, "ci-outsider@example.test")
        cls = self.require(teacher, "POST", "/api/classes/", 201, {
            "name": "Revisit chronology", "subject": "Physics",
        })
        class_id = cls["id"]
        room = f"/api/classes/{class_id}/"
        self.require(teacher, "POST", room + "memberships/", 201, {
            "email": "ci-learner@example.test", "role": "student",
        })
        link = self.require(teacher, "POST", room + "resources/", 201, {
            "name": "Wave reference", "kind": "link",
            "source_url": "https://example.com/waves",
            "visibility": "class-visible",
        })
        session = self.require(teacher, "POST", room + "teaching-sessions/", 201, {
            "mode": "classroom",
        })
        stage = f"/api/teaching-sessions/{session['id']}/"
        board = self.require(teacher, "POST", stage + "whiteboards/", 201, {
            "name": "Wave sketch", "client_key": "wave-board",
        })
        moments = [
            {"kind": "resource", "resource_id": link["id"], "resource_position": 1},
            {"kind": "whiteboard", "whiteboard_id": board["id"]},
            {"kind": "resource", "resource_id": link["id"], "resource_position": 1},
            {"kind": "whiteboard", "whiteboard_id": board["id"]},
        ]
        for index, moment in enumerate(moments):
            self.require(teacher, "POST", stage + "moments/", 201, {
                **moment, "client_key": f"revisit-{index}",
            })
        ink = [{"id": "revisit-stroke", "points": [
            {"x": 100, "y": 200}, {"x": 250, "y": 350},
        ]}]
        self.require(teacher, "PUT", stage + "annotations/", 200, {
            "target_kind": "whiteboard", "whiteboard_id": board["id"],
            "expected_revision": 0, "strokes": ink,
        })
        memory = self.require(teacher, "POST", stage + "end/", 201, {
            "title": "Four-moment wave lesson",
        })
        key = f"/api/memories/{memory['id']}/"
        stored = self.require(teacher, "GET", key, 200)["snapshot"]
        self.assertEqual(len(stored["trace"]), 4)
        self.assertEqual([item["kind"] for item in stored["trace"]],
                         ["resource", "whiteboard", "resource", "whiteboard"])
        self.assertEqual(stored["annotations"][0]["strokes"], ink)
        self.assertEqual(self.api(outsider, "GET", key)["status"], 403)

        # Repeated visits now share one section while old links still resolve.
        teacher.goto(BASE + f"/classes/{class_id}/memory/{memory['id']}?moment=2&view=history")
        group = teacher.get_by_role("group", name="Lesson notes")
        expect(group.get_by_role("button")).to_have_count(2, timeout=20000)
        teacher.wait_for_url(re.compile(r"[?]moment=2$"), timeout=12000)
        expect(group.get_by_role("button").first).to_have_attribute("aria-current", "location")
        teacher.reload()
        expect(group.get_by_role("button").first).to_have_attribute("aria-current", "location")

        learner.goto(BASE + f"/student/classes/{class_id}/memory/{memory['id']}")
        reader = learner.get_by_role("main", name="Class Memory reader")
        expect(reader).to_be_visible(timeout=20000)
        reader.focus()
        reader.press("End")
        learner.wait_for_url(re.compile(r"[?]moment=3(?:$|&)"), timeout=12000)
        reader.press("Home")
        learner.wait_for_url(re.compile(r"[?]moment=2(?:$|&)"), timeout=12000)
        self.assertEqual(self.require(teacher, "GET", key, 200)["snapshot"], stored)

    def test_notes_group_repeated_visits_and_keep_erased_writing(self):
        teacher = self.new_page(1440)
        learner = self.new_page(1440)
        self.login(teacher, "ci-teacher@example.test")
        self.login(learner, "ci-learner@example.test")
        cls = self.require(teacher, "POST", "/api/classes/", 201, {
            "name": "Grouped reading notes", "subject": "Physics",
        })
        cid = cls["id"]
        room = f"/api/classes/{cid}/"
        self.require(teacher, "POST", room + "memberships/", 201, {
            "email": "ci-learner@example.test", "role": "student",
        })
        session = self.require(teacher, "POST", room + "teaching-sessions/", 201, {"mode": "classroom"})
        stage = f"/api/teaching-sessions/{session['id']}/"
        board = self.require(teacher, "POST", stage + "whiteboards/", 201, {
            "name": "Worked example", "client_key": "notes-board",
        })
        link = self.require(teacher, "POST", room + "resources/", 201, {
            "name": "Reference material", "kind": "link", "source_url": "https://example.com",
            "visibility": "class-visible",
        })
        ink = [{"id": "earlier-writing", "points": [{"x":100,"y":100},{"x":500,"y":500}]}]
        for i in range(10):
            self.require(teacher, "POST", stage + "moments/", 201, {
                "kind":"whiteboard", "whiteboard_id":board["id"], "client_key":f"board-{i}",
            })
            if i < 2:
                self.require(teacher, "PUT", stage + "annotations/", 200, {
                    "target_kind":"whiteboard", "whiteboard_id":board["id"], "expected_revision":i,
                    "strokes":ink if i == 0 else [],
                })
            self.require(teacher, "POST", stage + "moments/", 201, {
                "kind":"resource", "resource_id":link["id"], "resource_position":1, "client_key":f"link-{i}",
            })
        memory = self.require(teacher, "POST", stage + "end/", 201, {"title":"Grouped notes example"})
        path = f"/api/memories/{memory['id']}/"
        before = self.require(teacher, "GET", path, 200)["snapshot"]
        self.assertEqual(len(before["trace"]),20)
        learner.goto(BASE + f"/student/classes/{cid}/memory/{memory['id']}")
        notes = learner.get_by_role("group", name="Lesson notes")
        expect(notes.get_by_role("button")).to_have_count(2, timeout=20000)
        board_canvas = learner.get_by_label("Saved full-screen classroom whiteboard")
        expect(board_canvas.locator("path")).to_have_count(1)
        learner.get_by_role("button",name="Saved views",exact=False).click()
        saved = learner.get_by_role("dialog", name="Saved views of this section")
        expect(saved.get_by_role("button",name="Saved view ·",exact=False)).to_have_count(10)
        saved.get_by_role("button",name="Saved view ·",exact=False).last.click()
        expect(board_canvas.locator("path")).to_have_count(0)
        learner.get_by_role("checkbox",name="With teacher writing only").check()
        expect(notes.get_by_role("button")).to_have_count(1)
        learner.get_by_role("checkbox",name="With teacher writing only").uncheck()
        expect(learner.get_by_role("button",name="History",exact=True)).to_have_count(0)
        expect(learner.locator("button[data-moment-index]")).to_have_count(0)
        expect(learner.get_by_role("slider",name="Jump to a teaching moment")).to_have_count(0)
        learner.goto(BASE + f"/student/classes/{cid}/memory/{memory['id']}?moment=18&checkpoint=final&view=history")
        learner.wait_for_url(re.compile(r"[?]moment=18&checkpoint=final$"), timeout=12000)
        expect(notes.get_by_role("button")).to_have_count(2)
        expect(board_canvas.locator("path")).to_have_count(0)
        notes.get_by_role("button",name="Worked example",exact=False).click()
        expect(board_canvas.locator("path")).to_have_count(1)
        for width in (1280,768,390,320):
            learner.set_viewport_size({"width":width,"height":720})
            self.assertTrue(learner.locator(".memory-playback").evaluate("e=>e.scrollWidth<=e.clientWidth+1"))
            self.assertTrue(learner.evaluate("document.documentElement.scrollWidth<=innerWidth"))
        self.assertEqual(self.require(teacher,"GET",path,200)["snapshot"],before)


if __name__ == "__main__":
    unittest.main(verbosity=2)
