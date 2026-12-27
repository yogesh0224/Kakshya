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

        # Calendar dates come from authorized Django memories, not a public
        # timetable. The calendar must not take space until the student asks.
        self.assertEqual(self.api(outsider, "GET", room + "memories/")["status"], 403)
        learner.goto(BASE + f"/student/classes/{class_id}/notebook")
        results = learner.get_by_role("region", name="Saved lesson results")
        expect(learner.get_by_role("heading", name="Saved lessons")).to_be_visible(timeout=20000)
        expect(results.get_by_role("link")).to_have_count(2)
        date_button = learner.get_by_role("button", name="Find class notes by date")
        picker = learner.get_by_role("dialog", name="Choose class note date")
        expect(picker).to_have_count(0)
        self.assertTrue(date_button.get_attribute("aria-expanded") == "false")
        expect(learner.get_by_text("Calendar chemistry lesson 1")).to_be_visible()
        expect(learner.get_by_text("Calendar chemistry lesson 2")).to_be_visible()

        # A flight-style date picker appears only when opened; days without
        # saved sessions are disabled.
        date_button.click()
        expect(picker).to_be_visible()
        expect(date_button).to_have_attribute("aria-expanded", "true")
        calendar = picker.get_by_role("group", name=re.compile("Saved class lessons for"))
        recorded_day = calendar.get_by_role("button", name=re.compile("2 saved lessons"))
        expect(recorded_day).to_have_count(1)
        self.assertGreater(calendar.locator("button[disabled]").count(), 0)

        recorded_day.click()
        expect(picker).to_have_count(0)
        expect(date_button).to_have_attribute("aria-expanded", "false")
        expect(results.get_by_role("link")).to_have_count(2)
        expect(learner.get_by_role("button", name="Clear date")).to_be_visible()
        self.assertRegex(learner.url, r"[?&]day=\d{4}-\d{2}-\d{2}")

        # Date selection survives reading a note and browser Back.
        results.get_by_role("link").filter(has_text="Calendar chemistry lesson 2").click()
        expect(learner.get_by_role("main", name="Class Memory reader")
               ).to_be_visible(timeout=20000)
        learner.go_back()
        results = learner.get_by_role("region", name="Saved lesson results")
        expect(results.get_by_role("link")).to_have_count(2)
        expect(learner.get_by_role("button", name="Clear date")).to_be_visible()
        expect(learner.get_by_role("dialog", name="Choose class note date")).to_have_count(0)

        search = learner.locator("#student-lesson-search")
        search.fill("lesson 2")
        expect(results.get_by_role("link")).to_have_count(1)
        expect(learner.get_by_text("Calendar chemistry lesson 1")).to_have_count(0)
        expect(learner.get_by_text("Calendar chemistry lesson 2")).to_be_visible()

        search.fill("unmatched calendar query")
        expect(learner.get_by_text("No lessons found for this selection.")).to_be_visible()
        learner.get_by_role("button", name="Clear search and date", exact=True).click()
        expect(results.get_by_role("link")).to_have_count(2)
        expect(learner.get_by_role("button", name="Clear date")).to_have_count(0)

        # Keyboard dismissal restores focus; outside click also dismisses.
        date_button.click()
        expect(picker).to_be_visible()
        learner.keyboard.press("Escape")
        expect(picker).to_have_count(0)
        expect(date_button).to_be_focused()
        date_button.click()
        expect(picker).to_be_visible()
        learner.get_by_role("heading", name="Class Notebook").click()
        expect(picker).to_have_count(0)

        date_button.click()
        expect(picker).to_be_visible()
        picker.get_by_role("button", name="Next month").click()
        other_month = picker.get_by_role("group", name=re.compile("Saved class lessons for"))
        expect(other_month.get_by_role("button", name=re.compile(r", [1-9]\d* saved lessons?"))).to_have_count(0)
        picker.get_by_role("button", name="Previous month").click()
        calendar = picker.get_by_role("group", name=re.compile("Saved class lessons for"))
        expect(calendar.get_by_role("button", name=re.compile("2 saved lessons"))).to_have_count(1)

        # The optional popup must not introduce horizontal mobile overflow.
        self.assertLessEqual(
            learner.evaluate("document.documentElement.scrollWidth - window.innerWidth"),
            12,
        )

        # Access is protected at the router as well as the Django API.
        outsider.goto(BASE + f"/student/classes/{class_id}/notebook")
        expect(outsider.get_by_role("button", name="Find class notes by date")
               ).to_have_count(0, timeout=10000)


if __name__ == "__main__":
    unittest.main(verbosity=2)
