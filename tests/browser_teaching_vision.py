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

    def test_00_fresh_teacher_memory_deep_link_recovers_stale_directory(self):
        """An authorized class detail must repair a stale classroom directory.

        This deliberately returns an obsolete empty GET /api/classes/ after
        creating an actual teacher class. Only the exact authorized Django
        detail endpoint may restore access to the Class Memory route.
        """
        teacher = self.page()
        self.login(teacher, "ci-teacher@example.test")
        classroom = self.require(teacher, "POST", "/api/classes/", 201, {
            "name": "Stale directory memory route", "subject": "Routing",
        })
        cid = classroom["id"]
        base = f"/api/classes/{cid}/"
        resource = self.require(teacher, "POST", base + "resources/", 201, {
            "name": "Stale directory source", "kind": "link",
            "source_url": "https://example.com/stale-class",
            "visibility": "class-visible",
        })
        session = self.require(teacher, "POST", base + "teaching-sessions/", 201, {
            "mode": "classroom",
        })
        stage = f"/api/teaching-sessions/{session['id']}/"
        self.require(teacher, "POST", stage + "moments/", 201, {
            "kind": "resource", "resource_id": resource["id"],
            "resource_position": 1, "client_key": "stale-list-route-1",
        })
        memory = self.require(teacher, "POST", stage + "end/", 201, {
            "title": "Stale directory should recover",
        })
        mid = memory["id"]
        self.require(teacher, "GET", base, 200)
        self.require(teacher, "GET", f"/api/memories/{mid}/", 200)

        teacher.evaluate("""() => {
          localStorage.setItem('kakshya:server-classes:v1', '[]');
          localStorage.setItem('kakshya:server-class-memberships:v1', '[]');
        }""")
        stale_lists = []
        detail_statuses = []
        memory_requests = []

        def stale_directory(route):
            stale_lists.append(route.request.url)
            route.fulfill(status=200, content_type="application/json", body="[]")

        def capture_detail(response):
            if response.url.split("?")[0].endswith(base):
                detail_statuses.append(response.status)

        teacher.route("**/api/classes/", stale_directory)
        teacher.on("response", capture_detail)
        teacher.on("request", lambda request: memory_requests.append(request.url)
                   if request.url.split("?")[0].endswith((
                       f"/api/classes/{cid}/memories/",
                       f"/api/memories/{mid}/",
                   )) else None)
        teacher.goto(BASE + f"/classes/{cid}/memory/{mid}")
        try:
            expect(teacher.get_by_role("region", name="Saved teaching content")).to_be_visible(timeout=15000)
        except AssertionError:
            self.fail(
                f"Teacher memory deep link not hydrated: url={teacher.url}, "
                f"stale_list_requests={len(stale_lists)}, "
                f"detail_statuses={detail_statuses}, "
                f"visible_page={teacher.locator('body').inner_text()[:350]!r}"
            )
        self.assertTrue(stale_lists, "Test must force an obsolete class listing")
        self.assertIn(200, detail_statuses, "Only an authorized detail may repair the class cache")
        self.assertTrue(
            any(url.split("?")[0].endswith(f"/api/memories/{mid}/")
                for url in memory_requests),
            f"Deep link must request the exact authorized memory: {memory_requests}",
        )
        self.assertFalse(
            any(url.split("?")[0].endswith(f"/api/classes/{cid}/memories/")
                for url in memory_requests),
            f"Deep link must not download all saved ink snapshots: {memory_requests}",
        )
        expect(teacher.get_by_text("Stale directory should recover").first).to_be_visible()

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

        # A teacher's class overview is a short history index, not a download
        # of every immutable stroke just to render the latest lesson card.
        overview_history_calls = []
        teacher.on("request", lambda request: overview_history_calls.append(request.url)
                   if request.url.split("?")[0].endswith(
                       f"/api/classes/{source_id}/memories/") else None)
        teacher.goto(BASE + f"/classes/{source_id}")
        expect(teacher.get_by_text("Chemical reactions saved lesson").first).to_be_visible(timeout=20000)
        expect(teacher.get_by_role("link", name="Review", exact=True)).to_have_attribute(
            "href", f"/classes/{source_id}/memory/{memory_id}", timeout=10000)
        self.assertTrue(any("view=summary&page=1&limit=3" in url
                            for url in overview_history_calls),
                        f"Teacher overview must use lightweight summaries: {overview_history_calls}")
        self.assertFalse(any("view=summary" not in url for url in overview_history_calls),
                         f"Teacher overview downloaded raw history: {overview_history_calls}")

        teacher.goto(BASE + f"/classes/{source_id}/memories")
        expect(teacher.get_by_role("heading", name="Past lessons")).to_be_visible(timeout=20000)
        expect(teacher.get_by_text("Chemical reactions saved lesson").first).to_be_visible()
        # The server-backed index is intentionally summary-only.
        lesson_link = teacher.locator(f'a[href="/classes/{source_id}/memory/{memory_id}"]')
        expect(lesson_link).to_contain_text("Review this lesson")
        expect(lesson_link).to_contain_text("Chemical reactions saved lesson")
        self.assertFalse(any("view=summary" not in url for url in overview_history_calls),
                         f"History index downloaded raw snapshots: {overview_history_calls}")
        teacher.screenshot(path=str(ARTIFACTS / "vision-past-lessons-1440.png"),
                           full_page=True, animations="disabled")
        teacher.reload()
        expect(teacher.get_by_text("Chemical reactions saved lesson").first).to_be_visible(timeout=20000)
        teacher.goto(BASE + f"/classes/{source_id}/memory/{memory_id}?moment=1")
        # The actual teaching moment is now the first content on the page.
        expect(teacher.get_by_role("region", name="Saved teaching content")).to_be_visible(timeout=20000)
        moments = teacher.get_by_role("group", name="Lesson notes")
        final = moments.locator('button[aria-current="location"]')
        expect(final).to_be_visible()
        expect(final).to_have_attribute("aria-current", "location")
        teacher.wait_for_url(re.compile(r"[?]moment=1(?:$|&)"), timeout=12000)
        teacher.screenshot(path=str(ARTIFACTS / "vision-memory-review-1440.png"),
                           full_page=True, animations="disabled")
        teacher.get_by_role("button", name="Teacher tools", exact=True).click()
        tools = teacher.get_by_role("dialog", name="Teacher tools")
        tools.get_by_text("Reuse lesson materials", exact=True).click()
        reuse = tools.get_by_role("link", name="Teach again with these materials")
        expect(reuse).to_be_visible(timeout=20000)
        reuse.click()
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

        # Only the preflight records a valid local live-session binding.
        # Opening /live directly after an API start intentionally cannot
        # bypass normal in-person lesson setup.
        teacher.goto(BASE + f"/classes/{destination_id}/start")
        start = teacher.get_by_role("button", name="Start teaching")
        try:
            expect(start).to_be_enabled(timeout=20000)
        except AssertionError as error:
            # Distinguish an authorization/route/cache error from a genuinely
            # disabled preflight button. Never bypass the normal access guard.
            teacher.screenshot(
                path=str(ARTIFACTS / "failed-managed-teaching-preflight.png"),
                full_page=True,
            )
            detail = self.api(teacher, "GET",
                              f"/api/classes/{destination_id}/")
            self.fail(
                f"Preflight was unavailable after an authorized API session: "
                f"url={teacher.url!r}; class_detail_http={detail['status']}; "
                f"body={teacher.locator('body').inner_text()[:550]!r}; "
                f"original={error}"
            )
        start.click()
        teacher.wait_for_url(re.compile(rf"/classes/{destination_id}/live"), timeout=20000)
        # A new lesson begins on the whiteboard; present the material
        # before checking its presentation geometry.
        picker = teacher.get_by_role("button", name="Choose teaching material")
        expect(picker).to_be_enabled(timeout=20000)
        picker.click()
        material = teacher.get_by_role("group", name="Lesson materials").get_by_role("button", name=copied[0]["name"], exact=True)
        expect(material).to_be_enabled(timeout=20000)
        material.click()
        expect(teacher.get_by_role("button", name="Whiteboard", exact=True)).to_have_attribute("aria-pressed", "false")
        enter = teacher.get_by_role("button", name="Enter presentation focus")
        expect(enter).to_be_visible(timeout=20000)
        enter.click()
        exit_button = teacher.get_by_role("button", name="Exit presentation focus")
        expect(exit_button).to_be_visible(timeout=20000)
        expect(exit_button).to_be_focused()
        # Distinguish the full writable workspace from its centred slide:
        # the slide is 16:9, but teachers can write into the side gutters.
        stage = teacher.locator('[aria-label$="presentation workspace"]').first
        expect(stage).to_be_visible(timeout=15000)
        teacher.wait_for_function("""() => {
            const el=document.querySelector('[aria-label$="presentation workspace"]');
            const slide=el?.querySelector('[data-presentation-slide-frame]');
            if (!slide || !el.parentElement) return false;
            const a=el.getBoundingClientRect();
            const p=el.parentElement.getBoundingClientRect();
            return p.width > 100 && p.height > 100 &&
                Math.abs(a.width-p.width) < 4 && Math.abs(a.height-p.height) < 4;
        }""", timeout=12000)
        geometry = stage.evaluate("""el => {
            const box = el.getBoundingClientRect();
            const parent = el.parentElement.getBoundingClientRect();
            const slide = el.querySelector('[data-presentation-slide-frame]').getBoundingClientRect();
            const ink = el.querySelector('svg[aria-label="Presentation annotation layer"]')?.getBoundingClientRect();
            return {
                width: box.width, height: box.height,
                areaWidth: parent.width, areaHeight: parent.height,
                slideWidth: slide.width, slideHeight: slide.height,
                inkWidth: ink?.width, inkHeight: ink?.height,
            };
        }""")
        self.assertAlmostEqual(geometry["width"], geometry["areaWidth"], delta=4)
        self.assertAlmostEqual(geometry["height"], geometry["areaHeight"], delta=4)
        self.assertAlmostEqual(geometry["slideWidth"] / geometry["slideHeight"], 16 / 9, delta=0.04)
        self.assertAlmostEqual(geometry["inkWidth"], geometry["areaWidth"], delta=4)
        self.assertAlmostEqual(geometry["inkHeight"], geometry["areaHeight"], delta=4)
        teacher.screenshot(path=str(ARTIFACTS / "vision-presentation-focus-1440.png"),
                           full_page=True, animations="disabled")

        # Shortcut help is a modal: focus stays inside it and returns to
        # the opening button on Escape, without ending presentation focus.
        help_trigger = teacher.get_by_role("button", name="More board tools", exact=True)
        help_trigger.click()
        teacher.get_by_role("dialog", name="Board tools and view").get_by_role("button", name="Shortcuts", exact=True).click()
        dialog = teacher.get_by_role("dialog", name="Classroom shortcuts")
        expect(dialog).to_be_visible()
        close_help = dialog.get_by_role("button", name="Close keyboard shortcuts")
        expect(close_help).to_be_focused()
        teacher.keyboard.press("Tab")
        expect(close_help).to_be_focused()
        teacher.keyboard.press("Shift+Tab")
        expect(close_help).to_be_focused()
        teacher.keyboard.press("Escape")
        expect(dialog).to_have_count(0)
        expect(help_trigger).to_be_focused()
        expect(exit_button).to_be_visible()

        teacher.keyboard.press("Escape")
        expect(enter).to_be_visible(timeout=12000)
        expect(enter).to_be_focused()
        teacher.set_viewport_size({"width": 390, "height": 850})
        expect(enter).to_be_visible()
        teacher.screenshot(path=str(ARTIFACTS / "vision-teaching-desk-390.png"),
                           full_page=True, animations="disabled")

        learner.goto(BASE + f"/classes/{source_id}/memories")
        # React route guards deliberately render their denied state without
        # requiring a URL redirect. Check data isolation, not the address bar.
        expect(learner.get_by_role("heading", name="Past lessons")).to_have_count(0, timeout=12000)
        expect(learner.get_by_text("Chemical reactions saved lesson")).to_have_count(0)

    def test_02_selected_material_order_can_be_changed_before_new_lesson(self):
        teacher = self.page(768)
        self.login(teacher, "ci-teacher@example.test")
        classroom = self.require(teacher, "POST", "/api/classes/", 201, {
            "name": "Prepared lesson sequence", "subject": "Biology",
        })
        class_id = classroom["id"]
        route = f"/api/classes/{class_id}/"
        first = self.require(teacher, "POST", route + "resources/", 201, {
            "name": "First reference", "kind": "link",
            "source_url": "https://example.com/first", "visibility": "teacher-private",
        })
        second = self.require(teacher, "POST", route + "resources/", 201, {
            "name": "Second reference", "kind": "link",
            "source_url": "https://example.com/second", "visibility": "teacher-private",
        })
        session = self.require(teacher, "POST", route + "teaching-sessions/", 201, {
            "mode": "classroom",
        })
        for index, material in enumerate((second, first)):
            self.require(teacher, "POST",
                f"/api/teaching-sessions/{session['id']}/moments/", 201, {
                    "kind": "resource", "resource_id": material["id"],
                    "resource_position": 1, "client_key": f"order-{index}",
                })
        memory = self.require(teacher, "POST",
            f"/api/teaching-sessions/{session['id']}/end/", 201, {
                "title": "Ordered Biology teaching",
            })
        teacher.goto(BASE + f"/classes/{class_id}/memory/{memory['id']}")
        teacher.get_by_role("button", name="Teacher tools", exact=True).click()
        tools = teacher.get_by_role("dialog", name="Teacher tools")
        tools.get_by_text("Reuse lesson materials", exact=True).click()
        tools.get_by_role("link", name="Teach again with these materials").click()
        teacher.wait_for_url(re.compile(f"/classes/{class_id}/start"), timeout=20000)
        expect(teacher.get_by_text(
            "Teaching order: Second reference → First reference")).to_be_visible(timeout=20000)
        # Reordering is optional and now starts collapsed to keep lesson
        # preparation focused. Open it before validating the controls.
        teacher.get_by_text("Teaching material order", exact=True).click()
        order = teacher.get_by_role("list", name="Selected material teaching order")
        try:
            expect(order).to_be_visible(timeout=20000)
        except AssertionError:
            raise AssertionError(
                "Ordered preflight missing. URL: " + teacher.url +
                " Screen: " + teacher.locator("body").inner_text()[:4500]
            )
        rows = order.locator("li")
        expect(rows).to_have_count(2)
        self.assertIn("Second reference", rows.nth(0).inner_text())
        rows.nth(1).get_by_role("button", name="Move First reference earlier").click()
        self.assertIn("First reference", rows.nth(0).inner_text())
        self.assertIn("Second reference", rows.nth(1).inner_text())
        expect(teacher.get_by_text(
            "Teaching order: First reference → Second reference")).to_be_visible()
        teacher.screenshot(path=str(ARTIFACTS / "vision-reordered-preflight-768.png"),
            full_page=True, animations="disabled")
        # Reordering a new lesson plan never writes into the saved trace.
        saved = self.require(teacher, "GET", f"/api/memories/{memory['id']}/", 200)
        self.assertEqual(saved["snapshot"]["trace"][0]["resource"]["id"], second["id"])
        self.assertEqual(saved["snapshot"]["trace"][1]["resource"]["id"], first["id"])


    def test_03_pan_cancellation_and_tool_change_discard_ghost_offsets(self):
        teacher = self.page()
        self.login(teacher, "ci-teacher@example.test")
        classroom = self.require(teacher, "POST", "/api/classes/", 201, {
            "name": "Pan cancellation QA", "subject": "Physics",
        })
        class_id = classroom["id"]
        route = f"/api/classes/{class_id}/"
        resource = self.require(teacher, "POST", route + "resources/", 201, {
            "name": "Pan reliability reference", "kind": "link",
            "source_url": "https://example.com/reference",
            "visibility": "teacher-private",
        })
        # Server session plus real preflight: direct /live navigation must
        # not bypass the normal in-person teaching access guard.
        session = self.require(teacher, "POST", route + "teaching-sessions/", 201, {
            "mode": "classroom",
        })
        teacher.goto(BASE + f"/classes/{class_id}/start")
        # Selecting a resource is a deliberate lesson-preparation choice.
        # Clicking Present alone must never reattach a material omitted from
        # the teaching plan. Verify the actual server-backed resource first.
        choice = teacher.get_by_role("button", name=re.compile("Pan reliability reference"))
        expect(choice).to_be_visible(timeout=20000)
        if choice.get_attribute("aria-pressed") != "true":
            choice.click()
        expect(choice).to_have_attribute("aria-pressed", "true")
        expect(teacher.get_by_text("Start with: Pan reliability reference")).to_be_visible(timeout=20000)
        start = teacher.get_by_role("button", name="Start teaching")
        expect(start).to_be_enabled(timeout=20000)
        start.click()
        teacher.wait_for_url(re.compile(rf"/classes/{class_id}/live"), timeout=20000)

        # Panning a resource needs explicit Present after the board-first start.
        picker = teacher.get_by_role("button", name="Choose teaching material")
        expect(picker).to_be_enabled(timeout=20000)
        picker.click()
        material = teacher.get_by_role("group", name="Lesson materials").get_by_role("button", name="Pan reliability reference", exact=True)
        expect(material).to_be_enabled(timeout=20000)
        material.click()
        expect(teacher.get_by_role("button", name="Whiteboard", exact=True)).to_have_attribute("aria-pressed", "false")
        move = teacher.get_by_role("button", name="Move canvas")
        expect(move).to_be_visible(timeout=20000)
        move.click()
        expect(move).to_have_attribute("aria-pressed", "true")
        workspace = teacher.locator(
            '[aria-label="Pan reliability reference presentation workspace"]'
        )
        try:
            expect(workspace).to_be_visible(timeout=20000)
        except AssertionError:
            teacher.screenshot(path=str(ARTIFACTS / "vision-pan-stage-failure.png"), full_page=True)
            raise AssertionError(
                "Expected the explicitly presented resource workspace; URL: " + teacher.url +
                "; visible page: " + teacher.locator("body").inner_text()[:3200]
            )
        pan = workspace.locator('[aria-label="Pan presentation canvas"]')
        expect(pan).to_be_visible(timeout=10000)
        transform = workspace.locator("div.origin-center").first
        original = transform.evaluate("(el) => el.style.transform")
        self.assertTrue(original)

        def wait_offset(previous, different):
            teacher.wait_for_function("""({previous,different}) => {
                const stage=document.querySelector(
                    '[aria-label="Pan reliability reference presentation workspace"] .origin-center'
                );
                return stage && ((stage.style.transform !== previous) === different);
            }""", arg={"previous": previous, "different": different}, timeout=6000)

        def begin_drag():
            rect = pan.bounding_box()
            self.assertTrue(rect and rect["width"] > 100 and rect["height"] > 100)
            x = rect["x"] + rect["width"] * 0.36
            y = rect["y"] + rect["height"] * 0.45
            teacher.mouse.move(x, y)
            teacher.mouse.down()
            teacher.mouse.move(x + 95, y + 55, steps=8)

        # An interrupted OS/digitizer pointer does not create a persistent
        # stage update even if its intermediate preview was visible.
        teacher.evaluate("""() => {
            window.__panTestPointerId = null;
            const el=document.querySelector('[aria-label="Pan presentation canvas"]');
            el.addEventListener('pointerdown',
                e => { window.__panTestPointerId = e.pointerId; },
                {once:true});
        }""")
        begin_drag()
        wait_offset(original, True)
        pointer_id = teacher.evaluate("window.__panTestPointerId")
        self.assertIsNotNone(pointer_id, "The real pointerdown was not captured")
        pan.evaluate("""(el, id) => {
            el.dispatchEvent(new PointerEvent('pointercancel', {
                bubbles:true, cancelable:true, pointerId:id,
                pointerType:'mouse', isPrimary:true
            }));
        }""", pointer_id)
        teacher.mouse.up()
        wait_offset(original, False)

        # Shortcut selection can unmount the pan overlay before pointercancel
        # is delivered. The live preview must still be cleared.
        begin_drag()
        wait_offset(original, True)
        teacher.keyboard.press("3")
        expect(teacher.get_by_role("button", name="Pen", exact=True)).to_have_attribute(
            "aria-pressed", "true"
        )
        teacher.mouse.up()
        wait_offset(original, False)

        # The ordinary pointer-up path still commits intentional movement.
        teacher.keyboard.press("2")
        expect(move).to_have_attribute("aria-pressed", "true")
        expect(pan).to_be_visible()
        begin_drag()
        wait_offset(original, True)
        teacher.mouse.up()
        wait_offset(original, True)
        committed = transform.evaluate("(el) => el.style.transform")
        self.assertNotEqual(committed, original)
        teacher.keyboard.press("3")
        teacher.keyboard.press("2")
        expect(pan).to_be_visible()
        wait_offset(committed, False)

        # Draw outside the slide, in a margin that used to be dead space.
        teacher.keyboard.press("3")
        expect(teacher.get_by_role("button", name="Pen", exact=True)).to_have_attribute(
            "aria-pressed", "true")
        ink = workspace.locator('svg[aria-label="Presentation annotation layer"]')
        expect(ink).to_be_visible()
        frame = workspace.locator("[data-presentation-slide-frame]")
        outer = workspace.bounding_box()
        page_rect = frame.bounding_box()
        self.assertTrue(outer and page_rect)
        self.assertGreater(page_rect["x"] - outer["x"], 30,
            "This viewport must have a visible writable left gutter")
        rect = ink.bounding_box()
        self.assertAlmostEqual(rect["width"], outer["width"], delta=4)
        self.assertAlmostEqual(rect["height"], outer["height"], delta=4)
        # A committed pan translates the annotation SVG itself. Draw in
        # the overlap of the visible gutter AND the transformed ink surface;
        # an x derived only from outer.x can fall outside the SVG entirely.
        gutter_left = max(outer["x"], rect["x"])
        gutter_right = min(page_rect["x"], outer["x"] + outer["width"],
                           rect["x"] + rect["width"])
        self.assertGreater(gutter_right - gutter_left, 14,
                           "The transformed ink surface must expose a writable gutter")
        x = gutter_left + (gutter_right - gutter_left) * 0.45
        overlap_top = max(outer["y"], rect["y"])
        overlap_bottom = min(outer["y"] + outer["height"], rect["y"] + rect["height"])
        self.assertGreater(overlap_bottom - overlap_top, 50)
        y = overlap_top + (overlap_bottom - overlap_top) * 0.42
        # Capture the browser's true hit target and event dispatch without
        # preventing or changing input. This distinguishes a dead gutter from
        # an annotation API persistence issue.
        hit = teacher.evaluate("""({x,y}) => {
            window.__gutterPointerTrace = [];
            document.addEventListener('pointerdown', e => {
                window.__gutterPointerTrace.push({
                    target: e.target.tagName,
                    label: e.target.getAttribute('aria-label'),
                    classes: e.target.getAttribute('class')?.slice(0,120),
                });
            }, {capture:true, once:true});
            const el = document.elementFromPoint(x,y);
            return {tag: el?.tagName, label: el?.getAttribute('aria-label'),
                pointerEvents: el ? getComputedStyle(el).pointerEvents : null,
                classes: el?.getAttribute('class')?.slice(0,150)};
        }""", {"x":x,"y":y})
        teacher.mouse.move(x, y)
        teacher.mouse.down()
        teacher.mouse.move(x + 28, y + 30, steps=8)
        teacher.mouse.up()
        pointer_trace = teacher.evaluate("window.__gutterPointerTrace")
        local_path_count = ink.locator("path").count()

        # This is a real Django save, not a style-only or SVG-only assertion.
        strokes = []
        for _ in range(30):
            docs = self.require(teacher, "GET",
                f"/api/teaching-sessions/{session['id']}/annotations/", 200)
            matching = [d for d in docs
                        if str(d.get("resource_id")) == str(resource["id"])]
            strokes = matching[0].get("strokes", []) if matching else []
            if any(stroke.get("space") == "workspace-v2" and
                   any(point.get("x", 0) < 0 for point in stroke.get("points", []))
                   for stroke in strokes):
                break
            teacher.wait_for_timeout(350)
        self.assertTrue(any(
            stroke.get("space") == "workspace-v2" and
            any(point.get("x", 0) < 0 for point in stroke.get("points", []))
            for stroke in strokes),
            "A pen stroke in the left gutter must persist in Django; "
            "hit element: " + repr(hit) +
            "; pointerdown: " + repr(pointer_trace) +
            "; local SVG paths: " + str(local_path_count) +
            "; returned annotations: " + repr(strokes)[:1500] +
            "; current UI: " + teacher.locator("body").inner_text()[:1000])


if __name__ == "__main__":
    unittest.main(verbosity=2)
