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

        # Saving must be confirmed from Django, with useful next actions
        # visible immediately rather than pushed below stacked status cards.
        teacher.goto(BASE + f"/classes/{source_id}/live/summary")
        expect(teacher.get_by_text("Saved to Class Memory")).to_be_visible(timeout=20000)
        expect(teacher.get_by_role("heading", name="Lesson saved")).to_be_visible()
        expect(teacher.get_by_text("Vision chemistry source", exact=True).first).to_be_visible()
        review = teacher.get_by_role("button", name="Review Class Memory")
        expect(review).to_be_visible()
        expect(teacher.get_by_role("button", name="Go to class")).to_be_visible()
        self.assertEqual(
            review.evaluate("(el) => getComputedStyle(el).backgroundColor"),
            "rgb(21, 94, 239)",
            "Review must be visibly primary, not a white outlined action",
        )
        self.assertEqual(
            review.evaluate("(el) => getComputedStyle(el).color"),
            "rgb(255, 255, 255)",
        )
        recap = teacher.get_by_role("heading", name="Saved lesson at a glance")
        expect(recap).to_be_visible()
        button_box = review.bounding_box()
        recap_box = recap.bounding_box()
        self.assertTrue(button_box and recap_box)
        self.assertLess(button_box["y"] + button_box["height"], 850,
                        "Review action should be visible without scrolling")
        self.assertLess(button_box["y"], recap_box["y"],
                        "Review action should appear before recap cards")

        # The same actions must remain reachable in a narrow class sidebar layout.
        teacher.set_viewport_size({"width": 390, "height": 800})
        expect(review).to_be_visible()
        expect(teacher.get_by_role("button", name="Go to class")).to_be_visible()
        self.assertLessEqual(
            teacher.evaluate("document.documentElement.scrollWidth - window.innerWidth"), 2,
            "Compact summary actions should not create horizontal overflow")
        teacher.set_viewport_size({"width": 1440, "height": 850})
        expect(teacher.get_by_text("Lesson ID:", exact=False)).to_be_hidden()
        teacher.get_by_text("Lesson details").click()
        expect(teacher.get_by_text(f"Lesson ID: {memory_id}")).to_be_visible()
        teacher.screenshot(path=str(ARTIFACTS / "vision-class-memory-confirmed-1440.png"),
                           full_page=True, animations="disabled")
        review.click()
        teacher.wait_for_url(re.compile(rf"/classes/{source_id}/memory/{memory_id}"), timeout=20000)
        expect(teacher.get_by_role("region", name="Saved teaching content")).to_be_visible(timeout=20000)

        # An unrelated class with no saved memory must not present a
        # fabricated confirmation or enable the review action.
        teacher.goto(BASE + f"/classes/{dest_id}/live/summary")
        expect(teacher.get_by_text("Lesson save not confirmed")).to_be_visible(timeout=20000)
        self.assertEqual(teacher.get_by_role("button", name="Review Class Memory").count(), 0)
        expect(teacher.get_by_role("button", name="Retry checking the save")).to_be_visible()

        teacher.goto(BASE + f"/classes/{source_id}/memories")
        expect(teacher.get_by_role("heading", name="Past lessons")).to_be_visible(timeout=20000)
        expect(teacher.get_by_text("Chemical reactions saved lesson").first).to_be_visible()
        expect(teacher.get_by_text("Last taught:", exact=False).first).to_be_visible()
        teacher.screenshot(path=str(ARTIFACTS / "vision-past-lessons-1440.png"),
                           full_page=True, animations="disabled")
        teacher.reload()
        expect(teacher.get_by_text("Chemical reactions saved lesson").first).to_be_visible(timeout=20000)
        teacher.goto(BASE + f"/classes/{source_id}/memory/{memory_id}")
        # The actual teaching moment is now the first content on the page.
        expect(teacher.get_by_role("region", name="Saved teaching content")).to_be_visible(timeout=20000)
        teacher.get_by_text("Reuse lesson materials").click()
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

        # Only the preflight records a valid local live-session binding.
        # Opening /live directly after an API start intentionally cannot
        # bypass normal in-person lesson setup.
        teacher.goto(BASE + f"/classes/{destination_id}/start")
        start = teacher.get_by_role("button", name="Start teaching")
        expect(start).to_be_enabled(timeout=20000)
        start.click()
        teacher.wait_for_url(re.compile(rf"/classes/{destination_id}/live"), timeout=20000)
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
        help_trigger = teacher.get_by_role("button", name="Show keyboard shortcuts")
        help_trigger.click()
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

        # A phone-sized in-person desk must expose the real annotation tools.
        # Previously the entire ink toolbar was hidden below the md breakpoint.
        teacher.set_viewport_size({"width": 360, "height": 760})
        ink_controls = teacher.locator("[data-mobile-ink-tools]")
        expect(ink_controls).to_be_visible()
        pen = ink_controls.get_by_role("button", name="Pen", exact=True)
        eraser = ink_controls.get_by_role("button", name="Eraser", exact=True)
        expect(pen).to_be_visible()
        expect(eraser).to_be_visible()
        pen.click()
        expect(pen).to_have_attribute("aria-pressed", "true")
        eraser.click()
        expect(eraser).to_have_attribute("aria-pressed", "true")
        # The toolbar itself scrolls; it must not make the entire teaching
        # page exceed the device width or hide the End class safety action.
        self.assertTrue(teacher.evaluate("""() => {
            const tools=document.querySelector('[data-mobile-ink-tools]');
            return tools.scrollWidth > tools.clientWidth &&
                tools.getBoundingClientRect().width <= window.innerWidth + 1 &&
                document.documentElement.scrollWidth <= window.innerWidth + 1;
        }"""))
        expect(teacher.get_by_role("button", name="End class", exact=True)).to_be_visible()
        # In portrait mode the slide is close to the toolbar, not stranded
        # below an entire screen of empty writable gutter. Layout measurement
        # still owns the SVG annotation coordinate frame.
        teacher.wait_for_function("""() => {
            const stage = document.querySelector('[aria-label$="presentation workspace"]');
            const slide = stage?.querySelector('[data-presentation-slide-frame]');
            if (!slide || !stage) return false;
            const outer = stage.getBoundingClientRect();
            const inner = slide.getBoundingClientRect();
            return inner.width > 100 &&
              inner.top >= outer.top - 2 && inner.top - outer.top <= 12;
        }""", timeout=12000)
        teacher.screenshot(path=str(ARTIFACTS / "vision-teaching-desk-360.png"),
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
        teacher.get_by_text("Reuse lesson materials").click()
        teacher.get_by_text("Teach again with these materials").click()
        teacher.wait_for_url(re.compile(f"/classes/{class_id}/start"), timeout=20000)
        expect(teacher.get_by_text(
            "Teaching order: Second reference → First reference")).to_be_visible(timeout=20000)
        # Reordering is optional and now starts collapsed to keep lesson
        # preparation focused. Open it before validating the controls.
        teacher.get_by_text("Teaching material order").click()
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
        start = teacher.get_by_role("button", name="Start teaching")
        expect(start).to_be_enabled(timeout=20000)
        start.click()
        teacher.wait_for_url(re.compile(rf"/classes/{class_id}/live"), timeout=20000)

        move = teacher.get_by_role("button", name="Move canvas")
        expect(move).to_be_visible(timeout=20000)
        move.click()
        expect(move).to_have_attribute("aria-pressed", "true")
        workspace = teacher.locator(
            '[aria-label="Pan reliability reference presentation workspace"]'
        )
        expect(workspace).to_be_visible(timeout=20000)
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
        x = outer["x"] + (page_rect["x"] - outer["x"]) / 2
        y = outer["y"] + outer["height"] * 0.42
        teacher.mouse.move(x, y)
        teacher.mouse.down()
        teacher.mouse.move(x + 100, y + 32, steps=16)
        teacher.mouse.up()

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
            "A pen stroke in the left gutter must persist in Django")

        # The full-width writer must remain fully undoable; the initial v2
        # implementation showed the correct button but only acted on v1 ink.
        annotations_url = f"/api/teaching-sessions/{session['id']}/annotations/"

        def wait_saved(count):
            for _ in range(30):
                documents = self.require(teacher, "GET", annotations_url, 200)
                selected = [d for d in documents
                    if str(d.get("resource_id")) == str(resource["id"])]
                actual = selected[0].get("strokes", []) if selected else []
                if len(actual) == count:
                    return actual
                teacher.wait_for_timeout(350)
            self.fail(f"Expected {count} saved annotation strokes; last: {actual}")

        original_marks = wait_saved(1)
        expect(teacher.get_by_role("button", name="Undo annotation")).to_be_enabled()
        teacher.get_by_role("button", name="Undo annotation").click()
        expect(ink.locator("path")).to_have_count(0, timeout=15000)
        wait_saved(0)

        teacher.get_by_role("button", name="Redo annotation").click()
        expect(ink.locator("path")).to_have_count(1, timeout=15000)
        self.assertEqual(wait_saved(1), original_marks)

        # Erase through the middle of one long gutter stroke. The eraser
        # must split it, not destroy both of its untouched ends.
        teacher.get_by_role("button", name="Eraser", exact=True).click()
        teacher.mouse.move(x + 49, y + 16)
        teacher.mouse.down()
        teacher.mouse.move(x + 52, y + 19, steps=5)
        teacher.mouse.up()
        fragments = wait_saved(2)
        self.assertTrue(all(stroke.get("space") == "workspace-v2" for stroke in fragments))
        self.assertNotEqual(fragments[0]["id"], fragments[1]["id"])
        expect(ink.locator("path")).to_have_count(2, timeout=15000)

        # One Undo reverses the entire eraser gesture, preserving the exact
        # original saved stroke. Redo re-applies the same partial deletion.
        teacher.get_by_role("button", name="Undo annotation").click()
        self.assertEqual(wait_saved(1), original_marks)
        teacher.get_by_role("button", name="Redo annotation").click()
        self.assertEqual(wait_saved(2), fragments)

        teacher.get_by_role("button", name="Clear annotations").click()
        expect(ink.locator("path")).to_have_count(0, timeout=15000)
        wait_saved(0)
        teacher.get_by_role("button", name="Undo annotation").click()
        self.assertEqual(wait_saved(2), fragments)
        teacher.get_by_role("button", name="Redo annotation").click()
        wait_saved(0)

        # A cancelled eraser gesture must not persist the preview. Simulate
        # the digitizer losing the pointer mid-swipe and confirm Django still
        # contains the exact original mark.
        teacher.keyboard.press("3")
        teacher.mouse.move(x, y)
        teacher.mouse.down()
        teacher.mouse.move(x + 100, y + 32, steps=16)
        teacher.mouse.up()
        before_cancel = wait_saved(1)
        teacher.get_by_role("button", name="Eraser", exact=True).click()
        teacher.evaluate("""() => {
            window.__eraserPointerId = null;
            const el = document.querySelector('svg[aria-label="Presentation annotation layer"]');
            el.addEventListener('pointerdown', e => {
                window.__eraserPointerId = e.pointerId;
            }, {once:true});
        }""")
        teacher.mouse.move(x + 48, y + 16)
        teacher.mouse.down()
        teacher.mouse.move(x + 60, y + 20, steps=6)
        pointer_id = teacher.evaluate("window.__eraserPointerId")
        self.assertIsNotNone(pointer_id)
        ink.evaluate("""(el, id) => {
            el.dispatchEvent(new PointerEvent('pointercancel', {
                bubbles: true, cancelable: true, pointerId: id,
                pointerType: 'mouse', isPrimary: true
            }));
        }""", pointer_id)
        teacher.mouse.up()
        expect(ink.locator("path")).to_have_count(1, timeout=15000)
        teacher.wait_for_timeout(700)
        self.assertEqual(wait_saved(1), before_cancel,
            "A cancelled eraser swipe must not replace Django handwriting")

        # A keyboard tool change mid-pen gesture must not leave a ghost
        # stroke that appears again when changing pages or saving.
        teacher.keyboard.press("3")
        teacher.mouse.move(x, y)
        teacher.mouse.down()
        teacher.mouse.move(x + 25, y + 35, steps=5)
        teacher.keyboard.press("2")
        teacher.mouse.up()
        teacher.wait_for_timeout(500)
        wait_saved(0)


    def test_04_ink_positions_stay_slide_relative_across_focus_resizes(self):
        teacher = self.page()
        self.login(teacher, "ci-teacher@example.test")
        classroom = self.require(teacher, "POST", "/api/classes/", 201, {
            "name": "Ink alignment across Focus", "subject": "Geometry",
        })
        class_id = classroom["id"]
        route = f"/api/classes/{class_id}/"
        resource = self.require(teacher, "POST", route + "resources/", 201, {
            "name": "Alignment reference", "kind": "link",
            "source_url": "https://example.com/reference", "visibility": "teacher-private",
        })
        session = self.require(teacher, "POST", route + "teaching-sessions/", 201, {
            "mode": "classroom",
        })
        teacher.goto(BASE + f"/classes/{class_id}/start")
        teacher.get_by_role("button", name="Start teaching").click()
        teacher.wait_for_url(re.compile(rf"/classes/{class_id}/live"), timeout=20000)
        teacher.get_by_role("button", name="Pen", exact=True).click()
        workspace = teacher.locator(
            '[aria-label="Alignment reference presentation workspace"]'
        )
        expect(workspace).to_be_visible(timeout=15000)
        ink = workspace.locator('svg[aria-label="Presentation annotation layer"]')
        slide = workspace.locator('[data-presentation-slide-frame]')
        expect(ink).to_be_visible()

        # Draw one stroke on the document and one in its left writable gutter.
        page = slide.bounding_box()
        area = ink.bounding_box()
        self.assertTrue(page and area)
        self.assertGreater(page["x"] - area["x"], 30)

        def draw(x1, y1, x2, y2):
            teacher.mouse.move(x1, y1)
            teacher.mouse.down()
            teacher.mouse.move(x2, y2, steps=12)
            teacher.mouse.up()

        draw(page["x"] + page["width"] * 0.30,
             page["y"] + page["height"] * 0.35,
             page["x"] + page["width"] * 0.63,
             page["y"] + page["height"] * 0.48)
        draw(page["x"] - 35, page["y"] + page["height"] * 0.55,
             page["x"] - 15, page["y"] + page["height"] * 0.69)
        expect(ink.locator("path")).to_have_count(2, timeout=15000)

        def wait_aligned():
            # Wait for actual SVG/slide alignment, not an arbitrary fullscreen
            # animation delay. This catches stale frame measurements.
            teacher.wait_for_function("""() => {
                const root=document.querySelector(
                    '[aria-label="Alignment reference presentation workspace"]');
                const slide=root?.querySelector('[data-presentation-slide-frame]');
                const svg=root?.querySelector('svg[aria-label="Presentation annotation layer"]');
                if (!slide || !svg) return false;
                const a=svg.getBoundingClientRect();
                const b=slide.getBoundingClientRect();
                const v=svg.viewBox.baseVal;
                if (!a.width || !a.height || !v.width || !v.height) return false;
                const x=a.left-v.x*a.width/v.width;
                const y=a.top-v.y*a.height/v.height;
                const w=1000*a.width/v.width;
                const h=1000*a.height/v.height;
                return Math.abs(x-b.left)<2 &&
                    Math.abs(y-b.top)<2 &&
                    Math.abs(w-b.width)<2 &&
                    Math.abs(h-b.height)<2;
            }""", timeout=12000)

        wait_aligned()

        def normalized_geometry():
            return workspace.evaluate("""el => {
                const frame = el.querySelector('[data-presentation-slide-frame]');
                const svg = el.querySelector('svg[aria-label="Presentation annotation layer"]');
                const slide = frame.getBoundingClientRect();
                return [...svg.querySelectorAll('path')].flatMap(path => {
                    const length = path.getTotalLength();
                    const matrix = path.getScreenCTM();
                    const samples = [0, length / 2, length];
                    return samples.map(where => {
                        const pt = path.getPointAtLength(where).matrixTransform(matrix);
                        return {
                            x: (pt.x - slide.left) / slide.width,
                            y: (pt.y - slide.top) / slide.height,
                        };
                    });
                });
            }""")

        normal = normalized_geometry()
        self.assertEqual(len(normal), 6)

        def assert_ink_anchored(reference):
            actual = normalized_geometry()
            self.assertEqual(len(actual), len(reference))
            for before, after in zip(reference, actual):
                self.assertAlmostEqual(before["x"], after["x"], delta=0.012,
                    msg="Focus changed an ink position relative to its slide")
                self.assertAlmostEqual(before["y"], after["y"], delta=0.012,
                    msg="Focus changed the spacing/height of handwritten ink")

        teacher.get_by_role("button", name="Enter presentation focus").click()
        expect(teacher.get_by_role("button", name="Exit presentation focus")).to_be_visible()
        wait_aligned()
        assert_ink_anchored(normal)

        # A third stroke created in Focus must also stay anchored after exit.
        page = slide.bounding_box()
        draw(page["x"] + page["width"] * 0.42,
             page["y"] + page["height"] * 0.65,
             page["x"] + page["width"] * 0.74,
             page["y"] + page["height"] * 0.78)
        expect(ink.locator("path")).to_have_count(3, timeout=15000)
        in_focus = normalized_geometry()
        teacher.get_by_role("button", name="Exit presentation focus").click()
        expect(teacher.get_by_role("button", name="Enter presentation focus")).to_be_visible()
        wait_aligned()
        assert_ink_anchored(in_focus)

        # Geometry changes must never rewrite or drop a saved annotation.
        docs = []
        for _ in range(30):
            response = self.require(teacher, "GET",
                f"/api/teaching-sessions/{session['id']}/annotations/", 200)
            matches = [item for item in response
                if str(item.get("resource_id")) == str(resource["id"])]
            docs = matches[0].get("strokes", []) if matches else []
            if len(docs) == 3:
                break
            teacher.wait_for_timeout(300)
        self.assertEqual(len(docs), 3)
        self.assertTrue(all(stroke.get("space") == "workspace-v2" for stroke in docs))


if __name__ == "__main__":
    unittest.main(verbosity=2)
