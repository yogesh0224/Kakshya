"""Actual Django + Chromium student calendar navigation and class-boundary regression."""
import os
import re
import unittest

from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get("KAKSHYA_BASE_URL", "http://127.0.0.1:5173")
PASSWORD = os.environ.get("KAKSHYA_BROWSER_TEST_PASSWORD", "Correct-Horse-71!")


class StudentClassMemoryCalendarAcceptance(unittest.TestCase):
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
        return page.evaluate(
            """async ({method,path,payload}) => {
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
            }""",
            {"method": method, "path": path, "payload": payload},
        )

    def require(self, page, method, path, code, payload=None):
        result = self.api(page, method, path, payload)
        self.assertEqual(result["status"], code, f"{method} {path}: {result}")
        return result["data"]

    def test_student_filters_saved_lessons_by_calendar_day_and_keeps_privacy(self):
        teacher, learner, outsider = self.page(), self.page(390), self.page(768)
        self.login(teacher, "ci-teacher@example.test")
        self.login(learner, "ci-learner@example.test")
        self.login(outsider, "ci-outsider@example.test")

        created = self.require(teacher, "POST", "/api/classes/", 201, {
            "name": "Calendar notebook pilot", "subject": "Chemistry",
        })
        class_id = created["id"]
        room = f"/api/classes/{class_id}/"
        self.require(teacher, "POST", room + "memberships/", 201, {
            "email": "ci-learner@example.test", "role": "student",
        })
        resource = self.require(teacher, "POST", room + "resources/", 201, {
            "name": "Periodic table", "kind": "link",
            "source_url": "https://example.com/periodic-table",
            "visibility": "class-visible",
        })

        # Two separate Class Memory records on the same real class day.
        for number in (1, 2):
            session = self.require(teacher, "POST",
                                   room + "teaching-sessions/", 201, {
                                       "mode": "classroom",
                                   })
            stage = f"/api/teaching-sessions/{session['id']}/"
            self.require(teacher, "POST", stage + "moments/", 201, {
                "kind": "resource", "resource_id": resource["id"],
                "resource_position": 1, "client_key": f"calendar-{number}",
            })
            self.require(teacher, "POST", stage + "end/", 201, {
                "title": f"Calendar chemistry lesson {number}",
            })

        # The calendar is generated from actual authorized Django memories,
        # not public schedule data or another account's local cache.
        self.assertEqual(self.api(outsider, "GET", room + "memories/")["status"], 403)
        learner.goto(BASE + f"/student/classes/{class_id}/notebook")
        expect(learner.get_by_role("heading", name="Find class notes by date")
               ).to_be_visible(timeout=20000)
        calendar = learner.get_by_role("group", name=re.compile("Saved class lessons for"))
        recorded_day = calendar.get_by_role("button", name=re.compile("2 saved lessons"))
        expect(recorded_day).to_have_count(1)
        latest = learner.get_by_role("complementary", name="Latest saved lessons")
        expect(latest).to_be_visible()
        expect(latest.get_by_role("link")).to_have_count(2)
        expect(learner.get_by_text("Calendar chemistry lesson 1").first).to_be_visible()
        expect(learner.get_by_text("Calendar chemistry lesson 2").first).to_be_visible()

        recorded_day.click()
        expect(recorded_day).to_have_attribute("aria-pressed", "true")
        expect(learner.get_by_role("complementary", name="Class notes on selected date")
               .get_by_text("2 lessons", exact=True)).to_be_visible()
        selected = learner.get_by_role("complementary", name="Class notes on selected date")
        expect(selected).to_be_visible()
        expect(selected.get_by_role("link")).to_have_count(2)

        # The date stays selected when a student opens a note and goes Back.
        self.assertRegex(learner.url, r"[?&]day=\d{4}-\d{2}-\d{2}")
        learner.get_by_text("Calendar chemistry lesson 2").first.click()
        expect(learner.get_by_role("main", name="Class Memory reader")
               ).to_be_visible(timeout=20000)
        learner.go_back()
        expect(learner.get_by_role("heading", name="Find class notes by date")
               ).to_be_visible(timeout=20000)
        recorded_day = learner.get_by_role("group", name=re.compile("Saved class lessons for")) \
            .get_by_role("button", name=re.compile("2 saved lessons"))
        expect(recorded_day).to_have_attribute("aria-pressed", "true")

        search = learner.locator("#student-lesson-search")
        search.fill("lesson 2")
        expect(learner.get_by_role("complementary", name="Class notes on selected date")
               .get_by_text("1 lesson", exact=True)).to_be_visible()
        expect(learner.get_by_text("Calendar chemistry lesson 1")).to_have_count(0)
        expect(learner.get_by_role("complementary", name="Class notes on selected date")
               .get_by_role("link")).to_have_count(1)
        expect(learner.get_by_text("Calendar chemistry lesson 2").first).to_be_visible()

        search.fill("unmatched calendar query")
        expect(learner.get_by_text("No lessons found for this selection.")).to_be_visible()
        learner.get_by_role("button", name="Clear search and date").click()
        expect(learner.get_by_text("Calendar chemistry lesson 1").first).to_be_visible()
        expect(learner.get_by_text("Calendar chemistry lesson 2").first).to_be_visible()

        learner.get_by_role("button", name="Next month").click()
        other_month = learner.get_by_role("group", name=re.compile("Saved class lessons for"))
        expect(other_month.get_by_role("button", name=re.compile(r", [1-9]\\d* saved lessons?"))).to_have_count(0)
        learner.get_by_role("button", name="Previous month").click()
        calendar = learner.get_by_role("group", name=re.compile("Saved class lessons for"))
        expect(calendar.get_by_role("button", name=re.compile("2 saved lessons"))).to_have_count(1)

        # Access is protected at the router as well as the Django API.
        outsider.goto(BASE + f"/student/classes/{class_id}/notebook")
        expect(outsider.get_by_role("heading", name="Find class notes by date")
               ).to_have_count(0, timeout=10000)


if __name__ == "__main__":
    unittest.main(verbosity=2)
