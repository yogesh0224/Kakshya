"""Projector focus must retain the teaching canvas at narrow widths and 200% zoom.

Run a genuine Django-backed whiteboard with authenticated teacher ink, not a
static layout mock. Deliberately reject Fullscreen API requests to exercise
the documented in-app focus fallback. Physical multi-monitor tests remain
a separate teacher acceptance gate.
"""
import os
import re
import unittest
from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get("KAKSHYA_BASE_URL", "http://127.0.0.1:5173")
PASSWORD = os.environ.get("KAKSHYA_BROWSER_TEST_PASSWORD", "Correct-Horse-71!")


class ProjectorFocusScalingRegression(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch(headless=True)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()

    def test_focus_exit_and_save_survive_small_high_zoom_stage_and_strokes(self):
        context = self.browser.new_context(
            viewport={"width": 1440, "height": 900}, device_scale_factor=2,
        )
        self.addCleanup(context.close)
        # Firefox, locked-down school laptops and permission-denied windows
        # can refuse native fullscreen. Focus must still be fully usable.
        context.add_init_script("""
          Element.prototype.requestFullscreen = function () {
            return Promise.reject(new DOMException(
              'Fullscreen disabled by classroom policy', 'NotAllowedError'));
          };
        """)
        page=context.new_page()
        page.goto(BASE+"/auth/login")
        page.locator('input[autocomplete="username"]').fill("ci-teacher@example.test")
        page.locator('input[autocomplete="current-password"]').fill(PASSWORD)
        page.locator('button[type="submit"]').click()
        page.wait_for_url(re.compile(r"/app(?:$|[?#])"),timeout=20000)

        def api(method,path,payload=None):
            return page.evaluate("""async ({method,path,payload}) => {
              const headers={Accept:'application/json'};
              if(method!=='GET') {
                const csrf=await fetch('/api/auth/csrf/',{credentials:'include'});
                if(!csrf.ok)throw Error('CSRF fetch failed');
                headers['X-CSRFToken']=(await csrf.json()).csrfToken;
              }
              if(payload!==null)headers['Content-Type']='application/json';
              const response=await fetch(path,{
                method,credentials:'include',headers,
                ...(payload===null?{}:{body:JSON.stringify(payload)})
              });
              let data=null;try{data=await response.json()}catch{}
              return {status:response.status,data};
            }""",{"method":method,"path":path,"payload":payload})

        room=api("POST","/api/classes/",{"name":"Projector responsive focus","subject":"Math"})
        self.assertEqual(room["status"],201,room)
        cid=room["data"]["id"]
        page.goto(BASE+f"/classes/{cid}/start")
        start=page.get_by_role("button",name="Start teaching")
        expect(start).to_be_enabled(timeout=20000)
        start.click()
        page.wait_for_url(re.compile(rf"/classes/{cid}/live"),timeout=25000)
        surface=page.locator('svg[aria-label="Presentation annotation layer"]')
        expect(surface).to_be_visible(timeout=25000)
        normal_rect=surface.bounding_box()
        self.assertIsNotNone(normal_rect)
        pen=page.get_by_role("button",name="Pen",exact=True)
        pen.click()
        expect(pen).to_have_attribute("aria-pressed","true")
        page.get_by_role("button",name="Enter presentation focus").click()
        exit_button=page.get_by_role("button",name="Exit presentation focus")
        expect(exit_button).to_be_focused(timeout=15000)
        expect(page.get_by_role("group",name="Focus teaching controls")).to_be_visible()
        # Focus must use a single 52px bar. The removed duplicate header
        # gives space back to the same annotation/slide canvas.
        focus_toolbar=page.locator('[data-presentation-focus-toolbar]')
        expect(focus_toolbar).to_have_count(1)
        self.assertEqual(page.locator('.live-room-enter header').count(),0)
        focus_rect=focus_toolbar.bounding_box()
        self.assertLessEqual(focus_rect["height"],54,focus_rect)
        focus_stage=surface.bounding_box()
        self.assertGreaterEqual(focus_stage["height"],normal_rect["height"]+35,
            f"Presentation focus did not recover vertical space: before={normal_rect}, after={focus_stage}")
        self.assertFalse(page.evaluate("Boolean(document.fullscreenElement)"),
                         "Denied native fullscreen should use the in-app focus layout")

        for index,(width,zoom) in enumerate([
            (1440,1), (768,1), (390,1), (195,2),
        ]):
            # At 200% browser zoom a 390px-wide screen has ~195 CSS px of
            # layout viewport. Scaling the HTML root via style.zoom instead
            # retains a 390px layout and doubles its width offscreen, which
            # is *not* how native browser zoom behaves. Use the equivalent
            # narrow CSS viewport with DPR 2; physical OS zoom is manual.
            page.set_viewport_size({"width":width,"height":900})
            expect(exit_button).to_be_visible(timeout=10000)
            expect(page.get_by_role("group",name="Focus teaching controls")).to_be_visible()
            self.assertLessEqual(focus_toolbar.bounding_box()["height"],54,
                f"Compact focus toolbar wrapped at {width}px")
            save=page.locator('[aria-label="Current lesson changes saved."],'
                              '[aria-label="Saving lesson changes…"]').first
            expect(save).to_be_visible(timeout=20000)
            bounds=exit_button.bounding_box()
            saved_bounds=save.bounding_box()
            self.assertIsNotNone(bounds)
            self.assertIsNotNone(saved_bounds)
            layout=page.evaluate("""() => {
              const root=document.querySelector('.live-room-enter');
              const focus=document.querySelector('[aria-label="Focus teaching controls"]');
              const rect=(element)=>element && ({
                x:Math.round(element.getBoundingClientRect().x),
                right:Math.round(element.getBoundingClientRect().right),
                width:Math.round(element.getBoundingClientRect().width),
                scrollWidth:element.scrollWidth,
              });
              return {
                innerWidth:window.innerWidth,clientWidth:document.documentElement.clientWidth,
                root:rect(root),controls:rect(focus),
                header:rect(root?.firstElementChild?.firstElementChild),
              };
            }""")
            self.assertGreaterEqual(bounds["x"],-1,layout)
            self.assertLessEqual(bounds["x"]+bounds["width"],width+2,
                f"Exit focus clipped at {width}px, zoom {zoom}; {layout}")
            self.assertGreaterEqual(saved_bounds["x"],-1,layout)
            self.assertLessEqual(saved_bounds["x"]+saved_bounds["width"],width+2,
                f"Save status clipped at {width}px, zoom {zoom}; {layout}")
            expect(surface).to_be_visible(timeout=15000)
            rect=surface.bounding_box()
            self.assertGreater(rect["height"],100,
                f"Focus chrome squeezed whiteboard out of view at {width}px/{zoom}x")
            self.assertGreater(rect["width"],100)
            if index in (0,2,3):
                start_x=rect["x"]+rect["width"]*.24
                start_y=rect["y"]+rect["height"]*.33
                end_x=rect["x"]+rect["width"]*.66
                end_y=rect["y"]+rect["height"]*.63
                page.mouse.move(start_x,start_y)
                page.mouse.down()
                page.mouse.move(end_x,end_y,steps=12)
                page.mouse.up()
                expect(surface.locator("path")).to_have_count(
                    (1 if index==0 else 2 if index==2 else 3),timeout=15000)

        expect(page.locator('[aria-label="Current lesson changes saved."]').first).to_be_visible(
            timeout=30000)
        active=api("GET",f"/api/classes/{cid}/teaching-sessions/active/")
        self.assertEqual(active["status"],200,active)
        sid=active["data"]["id"]
        documents=api("GET",f"/api/teaching-sessions/{sid}/annotations/")
        self.assertEqual(documents["status"],200,documents)
        board_ink=[d for d in documents["data"] if d["target_kind"]=="whiteboard"]
        self.assertEqual(len(board_ink),1,board_ink)
        strokes=board_ink[0]["strokes"]
        self.assertEqual(len(strokes),3)
        for stroke in strokes:
            self.assertGreater(len(stroke["points"]),4)
            self.assertAlmostEqual(stroke["points"][0]["x"],240,delta=8)
            self.assertAlmostEqual(stroke["points"][0]["y"],330,delta=8)
            self.assertAlmostEqual(stroke["points"][-1]["x"],660,delta=8)
            self.assertAlmostEqual(stroke["points"][-1]["y"],630,delta=8)

        page.keyboard.press("Escape")
        enter=page.get_by_role("button",name="Enter presentation focus")
        expect(enter).to_be_visible(timeout=12000)
        expect(enter).to_be_focused()
        page.reload()
        expect(surface.locator("path")).to_have_count(3,timeout=30000)
        ended=api("POST",f"/api/teaching-sessions/{sid}/end/",{
            "title":"Projector scaling pen fidelity",
        })
        self.assertEqual(ended["status"],201,ended)
        memory=api("GET",f"/api/memories/{ended['data']['id']}/")
        self.assertEqual(memory["status"],200,memory)
        saved=[d for d in memory["data"]["snapshot"]["annotations"]
               if d["target_kind"]=="whiteboard"]
        self.assertEqual(len(saved),1)
        self.assertEqual(saved[0]["strokes"],strokes)


if __name__=="__main__":
    unittest.main(verbosity=2)
