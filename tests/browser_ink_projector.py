"""Actual teacher mouse/pen workflow regression for in-person projector ink.

Chromium draws through the real React SVG, undo/redo and focus mode; Django
must preserve exactly the visible strokes in the finished Class Memory.
Hardware stylus/projector testing remains manual.
"""
import math
import os
import re
import unittest
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get("KAKSHYA_BASE_URL", "http://127.0.0.1:5173")
PASSWORD = os.environ.get("KAKSHYA_BROWSER_TEST_PASSWORD", "Correct-Horse-71!")
ARTIFACTS = Path(os.environ.get("KAKSHYA_BROWSER_ARTIFACTS", "artifacts/browser"))
ARTIFACTS.mkdir(parents=True, exist_ok=True)


class LiveInkProjectorRegression(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch(headless=True)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()

    def page(self, width=1440):
        context = self.browser.new_context(viewport={"width": width, "height": 900})
        self.addCleanup(context.close)
        return context.new_page()

    def login(self, page, user):
        page.goto(BASE + "/auth/login")
        page.locator('input[autocomplete="username"]').fill(user)
        page.locator('input[autocomplete="current-password"]').fill(PASSWORD)
        page.locator('button[type="submit"]').click()
        page.wait_for_url(re.compile(r"/app(?:$|[?#])"), timeout=20000)

    def api(self, page, method, path, payload=None):
        return page.evaluate(
            """async ({method,path,payload}) => {
              const headers = {Accept:'application/json'};
              if (method !== 'GET') {
                const csrf = await fetch('/api/auth/csrf/', {credentials:'include'});
                if (!csrf.ok) throw new Error('CSRF preflight failed');
                headers['X-CSRFToken'] = (await csrf.json()).csrfToken;
              }
              if (payload !== null) headers['Content-Type'] = 'application/json';
              const response = await fetch(path, {
                method, credentials:'include', headers,
                ...(payload === null ? {} : {body:JSON.stringify(payload)})
              });
              let data=null;
              try {data=await response.json();} catch {}
              return {status:response.status,data};
            }""",
            {"method":method,"path":path,"payload":payload}
        )

    def require(self, page, method, path, expected, payload=None):
        response=self.api(page,method,path,payload)
        self.assertEqual(response["status"], expected, f"{method} {path}: {response}")
        return response["data"]

    def wait_ink(self, page, session_id, board_id, count):
        path=f"/api/teaching-sessions/{session_id}/annotations/"
        for _ in range(28):
            data=self.require(page,"GET",path,200)
            matches=[doc for doc in data
                     if doc.get("target_kind")=="whiteboard"
                     and str(doc.get("whiteboard_id"))==str(board_id)]
            strokes=matches[0]["strokes"] if matches else []
            if len(strokes)==count:
                return strokes
            page.wait_for_timeout(400)
        self.fail(f"Expected {count} persisted whiteboard strokes, last documents: {data}")

    def draw(self, page, surface, a, b):
        # React replaces the stage SVG while server hydration and pen-tool
        # selection settle. Wait for a *real* visible drawing surface before
        # issuing pointer events; never treat a missing canvas as success.
        rect=None
        for _ in range(20):
            try:
                rect=surface.bounding_box(timeout=900)
            except Exception:
                rect=None
            if rect and rect["width"]>100 and rect["height"]>100:
                break
            page.wait_for_timeout(200)
        self.assertTrue(
            rect and rect["width"]>100 and rect["height"]>100,
            f"Teaching annotation surface never stabilized at {page.url}: "
            + page.locator("body").inner_text()[:600],
        )
        x1=rect["x"]+rect["width"]*a[0]
        y1=rect["y"]+rect["height"]*a[1]
        x2=rect["x"]+rect["width"]*b[0]
        y2=rect["y"]+rect["height"]*b[1]
        page.mouse.move(x1,y1)
        page.mouse.down()
        page.mouse.move(x2,y2,steps=14)
        page.mouse.up()

    def test_teacher_draw_undo_redo_focus_and_persist_exact_memory(self):
        teacher=self.page()
        student=self.page(390)
        outsider=self.page()
        self.login(teacher,"ci-teacher@example.test")
        self.login(student,"ci-learner@example.test")
        self.login(outsider,"ci-outsider@example.test")
        cls=self.require(teacher,"POST","/api/classes/",201,{
            "name":"Actual ink projector regression", "subject":"Geometry",
        })
        room=f"/api/classes/{cls['id']}/"
        self.require(teacher,"POST",room+"memberships/",201,{
            "email":"ci-learner@example.test","role":"student",
        })
        session=self.require(teacher,"POST",room+"teaching-sessions/",201,{
            "mode":"classroom",
        })
        session_id=session["id"]
        stage=f"/api/teaching-sessions/{session_id}/"
        board=self.require(teacher,"POST",stage+"whiteboards/",201,{
            "name":"Projector pen board","client_key":"projector-ink-board",
        })
        board_id=board["id"]
        self.require(teacher,"POST",stage+"moments/",201,{
            "kind":"whiteboard","whiteboard_id":board_id,
            "client_key":"projector-ink-moment",
        })

        # The live route is guarded by a locally started teaching session;
        # arrive via the real preflight rather than bypassing its contract.
        teacher.goto(BASE+f"/classes/{cls['id']}/start")
        start=teacher.get_by_role("button",name="Start teaching")
        expect(start).to_be_enabled(timeout=20000)
        start.click()
        teacher.wait_for_url(re.compile(rf"/classes/{cls['id']}/live"),timeout=20000)
        surface=teacher.locator('svg[aria-label="Presentation annotation layer"]')
        expect(surface).to_be_visible(timeout=20000)
        pen=teacher.get_by_role("button",name="Pen",exact=True)
        expect(pen).to_be_visible(timeout=15000)
        pen.click()
        expect(pen).to_have_attribute("aria-pressed","true")
        style=teacher.get_by_role("button", name="Pen color and size")
        expect(style).to_be_visible()
        expect(style).to_have_attribute("aria-expanded","false")
        expect(teacher.get_by_role("group", name="Pen color and stroke size")).to_have_count(0)
        toolbar=teacher.locator("[data-live-presenter-toolbar]")
        before_toolbar=toolbar.bounding_box()
        before_surface=surface.bounding_box()
        self.assertTrue(before_toolbar and before_surface)
        style.click()
        expect(style).to_have_attribute("aria-expanded","true")
        expect(teacher.get_by_role("group", name="Pen color and stroke size")).to_be_visible()
        after_toolbar=toolbar.bounding_box()
        after_surface=surface.bounding_box()
        self.assertAlmostEqual(before_toolbar["height"], after_toolbar["height"], delta=2,
            msg="Tool settings must not add another full-width toolbar row")
        self.assertAlmostEqual(before_surface["y"], after_surface["y"], delta=2,
            msg="Opening pen settings must not move the writable stage")
        panel=teacher.get_by_role("group", name="Pen color and stroke size")
        expect(panel).to_be_visible()
        # The options were moved, not deleted: color and width remain
        # accessible without leaving the live class or changing pen mode.
        panel.get_by_role("group", name="Color choices").get_by_role("button").first.click()
        panel.get_by_role("group", name="Stroke sizes").get_by_role("button").first.click()
        # Keyboard tool changes are outside the toolbar click path.
        # The expanded style panel must still close on shortcut selection.
        teacher.keyboard.press("4")
        expect(teacher.get_by_role("button", name="Highlighter", exact=True)).to_have_attribute("aria-pressed", "true")
        highlighter_style=teacher.get_by_role("button", name="Highlighter color and size")
        expect(highlighter_style).to_have_attribute("aria-expanded", "false")
        expect(panel).to_have_count(0)
        teacher.keyboard.press("3")
        expect(pen).to_have_attribute("aria-pressed", "true")
        style=teacher.get_by_role("button", name="Pen color and size")
        style.click()
        expect(style).to_have_attribute("aria-expanded", "true")
        panel=teacher.get_by_role("group", name="Pen color and stroke size")
        panel.get_by_role("button", name="Done").click()
        expect(style).to_be_focused()
        expect(panel).to_have_count(0)
        expect(pen).to_have_attribute("aria-pressed","true")
        expect(surface).to_be_visible(timeout=20000)
        # A live stage can remount its SVG immediately after the tool change.
        # If the initial pointer falls on the old element, retry deliberately
        # instead of silently declaring the canvas operational. A successful
        # server stroke, not the retry attempt, is the acceptance criterion.
        for attempt in range(3):
            expect(surface).to_be_visible(timeout=20000)
            self.draw(teacher,surface,(0.22,0.25),(0.56,0.51))
            try:
                expect(surface.locator("path")).to_have_count(1,timeout=2200)
                break
            except AssertionError:
                if attempt == 2:
                    raise
                expect(pen).to_be_visible(timeout=10000)
                pen.click()
                expect(pen).to_have_attribute("aria-pressed","true")
        first=self.wait_ink(teacher,session_id,board_id,1)
        self.assertGreater(len(first[0]["points"]),5)

        teacher.get_by_role("button",name="Undo annotation").click()
        expect(surface.locator("path")).to_have_count(0,timeout=15000)
        self.wait_ink(teacher,session_id,board_id,0)
        teacher.get_by_role("button",name="Redo annotation").click()
        expect(surface.locator("path")).to_have_count(1,timeout=15000)
        restored=self.wait_ink(teacher,session_id,board_id,1)
        self.assertEqual(restored,first)

        # A real eraser swipe on whiteboard must remove only the middle of
        # one long stroke. Undo must restore the exact Django snapshot.
        eraser=teacher.get_by_role("button",name="Eraser",exact=True)
        eraser.click()
        expect(eraser).to_have_attribute("aria-pressed","true")
        size_button=teacher.get_by_role("button",name="Eraser size",exact=True)
        expect(size_button).to_be_visible()
        before_toolbar=toolbar.bounding_box()
        before_surface=surface.bounding_box()
        size_button.click()
        expect(teacher.get_by_role("group",name="Eraser size options")).to_be_visible()
        after_toolbar=toolbar.bounding_box()
        after_surface=surface.bounding_box()
        self.assertAlmostEqual(before_toolbar["height"], after_toolbar["height"], delta=2,
            msg="Eraser settings must float rather than occupying teaching height")
        self.assertAlmostEqual(before_surface["y"], after_surface["y"], delta=2)
        eraser_sizes=teacher.get_by_role("group",name="Eraser sizes")
        expect(eraser_sizes).to_be_visible()
        fine=eraser_sizes.get_by_role("button",name="Eraser size 6")
        broad=eraser_sizes.get_by_role("button",name="Eraser size 24")
        fine.click()
        expect(fine).to_have_attribute("aria-pressed","true")
        expect(broad).to_have_attribute("aria-pressed","false")
        size_button.focus()
        teacher.keyboard.press("Escape")
        expect(eraser_sizes).to_have_count(0)
        expect(size_button).to_be_focused()
        size_button.click()
        size_button.click()
        expect(eraser_sizes).to_have_count(0)
        # Reopen later and retain the current eraser setting across tool changes.
        pen.click()
        eraser.click()
        size_button.click()
        expect(fine).to_have_attribute("aria-pressed","true")
        broad.click()
        expect(broad).to_have_attribute("aria-pressed","true")
        fine.click()
        expect(fine).to_have_attribute("aria-pressed","true")
        # Fine-tune between the quick presets with a keyboard-operable slider.
        slider=teacher.get_by_role("slider",name="Fine-tune eraser size")
        expect(slider).to_have_value("6")
        slider.focus()
        teacher.keyboard.press("ArrowRight")
        expect(slider).to_have_value("7")
        # The toolbar must remember arbitrary sizes, not only the five presets.
        size_button.click()
        size_button.click()
        expect(slider).to_have_value("7")
        fine.click()
        expect(slider).to_have_value("6")
        size_button.click()
        rect=surface.bounding_box()
        self.assertTrue(rect)
        midx=rect["x"]+rect["width"]*0.39
        midy=rect["y"]+rect["height"]*0.38
        teacher.mouse.move(midx,midy-20)
        teacher.mouse.down()
        teacher.mouse.move(midx,midy+20,steps=8)
        teacher.mouse.up()
        fragments=self.wait_ink(teacher,session_id,board_id,2)
        self.assertNotEqual(fragments[0]["id"],fragments[1]["id"])
        self.assertEqual(fragments[0]["tool"],"pen")
        teacher.get_by_role("button",name="Undo annotation").click()
        self.assertEqual(self.wait_ink(teacher,session_id,board_id,1),first)
        teacher.get_by_role("button",name="Redo annotation").click()
        self.assertEqual(self.wait_ink(teacher,session_id,board_id,2),fragments)
        teacher.get_by_role("button",name="Undo annotation").click()
        self.assertEqual(self.wait_ink(teacher,session_id,board_id,1),first)
        pen.click()

        # Regression: cursive letters are joined as ONE long pen stroke.
        # Touching the centre must not make the entire word disappear.
        bounds=surface.bounding_box()
        self.assertTrue(bounds)
        word_left=bounds["x"]+bounds["width"]*0.16
        word_span=bounds["width"]*0.56
        word_y=bounds["y"]+bounds["height"]*0.69
        teacher.mouse.move(word_left,word_y)
        teacher.mouse.down()
        for index in range(1,81):
            t=index/80
            teacher.mouse.move(word_left+word_span*t,
                word_y+math.sin(t*8*math.pi)*bounds["height"]*0.026)
        teacher.mouse.up()
        joined=self.wait_ink(teacher,session_id,board_id,2)
        self.assertEqual(len(joined[1]["points"])>30,True,
            "Joined letters should remain a single continuous pen stroke")

        eraser.click()
        teacher.mouse.move(word_left+word_span/2,word_y)
        teacher.mouse.down()
        teacher.mouse.up()
        partial=self.wait_ink(teacher,session_id,board_id,3)
        self.assertEqual(partial[0],first[0],
            "Cursive erasing must not touch earlier unrelated writing")
        ends=[pt for fragment in partial[1:]
              for pt in fragment["points"]]
        initial_x=joined[1]["points"][0]["x"]
        final_x=joined[1]["points"][-1]["x"]
        self.assertTrue(any(pt["x"]<initial_x+30 for pt in ends),
            "First linked letters must survive a middle erase")
        self.assertTrue(any(pt["x"]>final_x-30 for pt in ends),
            "Last linked letters must survive a middle erase")
        teacher.get_by_role("button",name="Undo annotation").click()
        self.assertEqual(self.wait_ink(teacher,session_id,board_id,2),joined)
        teacher.get_by_role("button",name="Redo annotation").click()
        self.assertEqual(self.wait_ink(teacher,session_id,board_id,3),partial)
        teacher.get_by_role("button",name="Undo annotation").click()
        self.assertEqual(self.wait_ink(teacher,session_id,board_id,2),joined)
        teacher.get_by_role("button",name="Undo annotation").click()
        self.assertEqual(self.wait_ink(teacher,session_id,board_id,1),first)
        pen.click()

        teacher.get_by_role("button",name="Enter presentation focus").click()
        exit_focus=teacher.get_by_role("button",name="Exit presentation focus")
        expect(exit_focus).to_be_visible(timeout=15000)
        expect(exit_focus).to_be_focused()
        expect(surface.locator("path")).to_have_count(1)
        self.draw(teacher,surface,(0.28,0.68),(0.66,0.74))
        expect(surface.locator("path")).to_have_count(2,timeout=15000)
        two=self.wait_ink(teacher,session_id,board_id,2)
        teacher.screenshot(path=str(ARTIFACTS/"live-whiteboard-focus-ink-1440.png"),
                          full_page=True,animations="disabled")
        teacher.keyboard.press("Escape")
        expect(teacher.get_by_role("button",name="Enter presentation focus")).to_be_focused()
        self.assertEqual(self.wait_ink(teacher,session_id,board_id,2),two)

        memory=self.require(teacher,"POST",stage+"end/",201,{
            "title":"Actual live pen whiteboard lesson",
        })
        saved=self.require(teacher,"GET",f"/api/memories/{memory['id']}/",200)
        matches=[x for x in saved["snapshot"]["annotations"]
                 if x.get("target_kind")=="whiteboard"]
        self.assertEqual(len(matches),1)
        self.assertEqual(matches[0]["strokes"],two)
        self.assertEqual(self.api(outsider,"GET",
                                 f"/api/memories/{memory['id']}/")["status"],403)
        student.goto(BASE+f"/student/classes/{cls['id']}/memory/{memory['id']}")
        expect(student.get_by_text("Actual live pen whiteboard lesson").first).to_be_visible(
            timeout=20000)
        student.screenshot(path=str(ARTIFACTS/"student-replayed-ink-390.png"),
                           full_page=True,animations="disabled")
