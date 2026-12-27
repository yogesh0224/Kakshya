"""Projector focus must retain the teaching canvas at narrow widths and 200% zoom.

Run a genuine Django-backed whiteboard with authenticated teacher ink, not a
static layout mock. Deliberately reject Fullscreen API requests to exercise
the documented in-app focus fallback. Physical multi-monitor tests remain
a separate teacher acceptance gate.
"""
import os
import re
import unittest
from io import BytesIO
from zipfile import ZIP_DEFLATED, ZipFile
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
        expect(page.get_by_role("navigation",name="Classroom board controls")).to_be_visible()
        # The same single dock is present in normal and focus modes.
        # Focus must not squeeze the canvas or introduce another toolbar.
        focus_toolbar=page.locator('[data-presentation-focus-toolbar]')
        expect(focus_toolbar).to_have_count(1)
        self.assertEqual(page.locator('.live-room-enter header').count(),0)
        focus_rect=focus_toolbar.bounding_box()
        self.assertLessEqual(focus_rect["height"],64,focus_rect)
        focus_stage=surface.bounding_box()
        self.assertGreaterEqual(focus_stage["height"],normal_rect["height"]-4,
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
            expect(page.get_by_role("navigation",name="Classroom board controls")).to_be_visible()
            dock=page.get_by_role("navigation",name="Classroom board controls")
            expect(dock).to_have_count(1)
            self.assertLessEqual(dock.bounding_box()["height"],112 if width <= 359 else 72,
                f"Classroom dock consumed too much canvas at {width}px")
            save=page.locator('[aria-label="Current lesson changes saved."],'
                              '[aria-label="Saving lesson changes…"]').first
            expect(save).to_be_visible(timeout=20000)
            bounds=exit_button.bounding_box()
            saved_bounds=save.bounding_box()
            self.assertIsNotNone(bounds)
            self.assertIsNotNone(saved_bounds)
            layout=page.evaluate("""() => {
              const root=document.querySelector('.live-room-enter');
              const focus=document.querySelector('[aria-label="Classroom board controls"]');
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
            self.assertLessEqual(layout["controls"]["scrollWidth"],layout["controls"]["width"]+2,layout)
            finish=page.get_by_role("button",name="Finish lesson")
            expect(finish).to_be_visible()
            finish_bounds=finish.bounding_box()
            self.assertGreaterEqual(finish_bounds["x"],-1,layout)
            self.assertLessEqual(finish_bounds["x"]+finish_bounds["width"],width+2,layout)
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
                # Wait only for settled hit geometry after a viewport resize.
                # This does not retry drawing or discard lost strokes.
                selector = 'svg[aria-label="Presentation annotation layer"]'
                page.evaluate("""(selector) => {
                    const surface = document.querySelector(selector);
                    window.__inkProbe = [];
                    if (!window.__inkProbeInstalled) {
                      window.__inkProbeInstalled = true;
                      for (const type of ['pointerdown','pointerup','pointercancel','lostpointercapture']) {
                        document.addEventListener(type, event => {
                          const node = event.target;
                          window.__inkProbe.push({
                            type, x:event.clientX, y:event.clientY,
                            button:event.button, buttons:event.buttons,
                            pointerType:event.pointerType,
                            target:node?.tagName,
                            label:node?.closest?.('[aria-label]')?.getAttribute('aria-label')
                          });
                        }, true);
                      }
                    }
                }""", selector)
                try:
                    page.wait_for_function("""async (selector) => {
                        const surface = document.querySelector(selector);
                        if (!surface) return false;
                        const a = surface.getBoundingClientRect();
                        await new Promise(requestAnimationFrame);
                        await new Promise(requestAnimationFrame);
                        const b = surface.getBoundingClientRect();
                        if (['x','y','width','height'].some(k => Math.abs(a[k]-b[k]) > .5)) return false;
                        return surface.contains(document.elementFromPoint(b.x+b.width*.24,b.y+b.height*.33)) &&
                               surface.contains(document.elementFromPoint(b.x+b.width*.66,b.y+b.height*.63));
                    }""", arg=selector, timeout=5000)
                except Exception as exc:
                    snapshot=page.evaluate("() => ({w:innerWidth, h:innerHeight, body:document.body.innerText.slice(0,500)})")
                    self.fail(f"Drawing surface obstructed at {width}px: {snapshot}; {exc}")
                rect=surface.bounding_box()
                start_x=rect["x"]+rect["width"]*.24
                start_y=rect["y"]+rect["height"]*.33
                end_x=rect["x"]+rect["width"]*.66
                end_y=rect["y"]+rect["height"]*.63
                page.mouse.move(start_x,start_y)
                page.mouse.down()
                page.mouse.move(end_x,end_y,steps=12)
                page.mouse.up()
                expected = 1 if index==0 else 2 if index==2 else 3
                try:
                    expect(surface.locator("path")).to_have_count(expected,timeout=15000)
                except AssertionError as exc:
                    probe=page.evaluate("() => ({events:window.__inkProbe, active:document.activeElement?.outerHTML?.slice(0,200), viewport:{width:innerWidth,height:innerHeight}})")
                    self.fail(f"Lost stroke at {width}px/{zoom}x; rect={rect}; probe={probe}; {exc}")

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


    def test_uploaded_pptx_uses_full_slide_frame_in_live_focus(self):
        """Unlike a wide writing stage, an actual 16:9 slide should not be
        confined to a legacy 780px card. Its DOM width must match the
        annotation slide frame before and after entering fullscreen focus.
        """
        context = self.browser.new_context(viewport={"width": 1440, "height": 900})
        self.addCleanup(context.close)
        # Validate the in-app fallback, which must fit even when the browser
        # or school policy denies native fullscreen.
        context.add_init_script("""
          Element.prototype.requestFullscreen = () =>
            Promise.reject(new DOMException('Disabled', 'NotAllowedError'))
        """)
        page = context.new_page()
        page.goto(BASE + "/auth/login")
        page.locator('input[autocomplete="username"]').fill("ci-teacher@example.test")
        page.locator('input[autocomplete="current-password"]').fill(PASSWORD)
        page.locator('button[type="submit"]').click()
        page.wait_for_url(re.compile(r"/app(?:$|[?#])"), timeout=20000)

        def api(method, path, payload=None):
            return page.evaluate("""async ({method,path,payload}) => {
                const headers={Accept:'application/json'};
                if(method!=='GET') {
                  const csrf=await fetch('/api/auth/csrf/',{credentials:'include'});
                  headers['X-CSRFToken']=(await csrf.json()).csrfToken;
                }
                if(payload!==null)headers['Content-Type']='application/json';
                const response=await fetch(path,{method,credentials:'include',headers,
                  ...(payload===null?{}:{body:JSON.stringify(payload)})});
                const data=await response.json();
                return {status:response.status,data};
            }""", {"method":method,"path":path,"payload":payload})

        created=api("POST","/api/classes/",{
            "name":"Real deck projector sizing","subject":"Presentations"})
        self.assertEqual(created["status"],201,created)
        class_id=created["data"]["id"]
        pptx=BytesIO()
        with ZipFile(pptx,"w",ZIP_DEFLATED) as archive:
            archive.writestr("ppt/presentation.xml",
                '<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">'
                '<p:sldSz cx="12192000" cy="6858000"/></p:presentation>')
            archive.writestr("ppt/slides/slide1.xml",
                '<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" '
                'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">'
                '<p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>'
                'Projector size proof'
                '</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>')
        csrf=api("GET","/api/auth/csrf/")["data"]["csrfToken"]
        upload=context.request.post(BASE+"/api/library/assets/",
            multipart={"file":{"name":"projector-size.pptx",
                "mimeType":"application/vnd.openxmlformats-officedocument.presentationml.presentation",
                "buffer":pptx.getvalue()}},
            headers={"X-CSRFToken":csrf,"Origin":BASE})
        self.assertEqual(upload.status,201,upload.text()[:600])
        asset_id=upload.json()["id"]
        attached=api("POST",f"/api/classes/{class_id}/resources/",{
            "name":"Projector size proof","kind":"pptx",
            "visibility":"class-visible","asset_id":asset_id})
        self.assertEqual(attached["status"],201,attached)

        page.goto(BASE+f"/classes/{class_id}/start")
        start=page.get_by_role("button",name="Start teaching")
        expect(start).to_be_enabled(timeout=20000)
        start.click()
        page.wait_for_url(re.compile(rf"/classes/{class_id}/live"),timeout=25000)
        slide=page.locator("[data-pptx-slide]")
        expect(slide).to_be_visible(timeout=25000)
        frame=page.locator("[data-presentation-slide-frame]")
        expect(frame).to_be_visible()
        stage=page.locator('[aria-label="Projector size proof presentation workspace"]')
        expect(stage).to_be_visible()
        def assert_aligned(label):
            # Read slide and frame rectangles in a single JS task after THREE
            # stable 100ms measurements. Previously wait_for_function could
            # observe a valid frame, then two separate bounding_box() calls
            # could capture a different React/ResizeObserver layout. A .936
            # failure after an earlier >.95 pass is not an atomic measurement.
            # Keep the original >95% minimum; do not soften geometry checks.
            page.evaluate("() => { window.__kakshyaFrameProof = null }")
            try:
                measured = page.wait_for_function("""() => {
                  const slide = document.querySelector('[data-pptx-slide]');
                  const frame = document.querySelector('[data-presentation-slide-frame]');
                  if (!slide || !frame) return false;
                  const deck = slide.getBoundingClientRect();
                  const stage = frame.getBoundingClientRect();
                  const result = {
                    slide: {x: deck.x, y: deck.y, width: deck.width, height: deck.height},
                    frame: {x: stage.x, y: stage.y, width: stage.width, height: stage.height},
                  };
                  if (stage.width <= 100 || stage.height <= 100 ||
                      deck.width / stage.width <= .95 ||
                      deck.height / stage.height <= .95) {
                    window.__kakshyaFrameProof = null;
                    return false;
                  }
                  const geometry = [deck.x, deck.y, deck.width, deck.height,
                    stage.x, stage.y, stage.width, stage.height]
                    .map(v => v.toFixed(1)).join(':');
                  const old = window.__kakshyaFrameProof;
                  const count = old?.geometry === geometry ? old.count + 1 : 1;
                  window.__kakshyaFrameProof = {geometry, count};
                  return count >= 3 ? result : false;
                }""", timeout=12000, polling=100).json_value()
            except Exception as error:
                raise AssertionError(
                    f"{label}: slideshow did not stay >=95% aligned for "
                    f"three consecutive checks; slide={slide.bounding_box()} "
                    f"frame={frame.bounding_box()}"
                ) from error
            rect = measured["slide"]
            bounds = measured["frame"]
            self.assertGreater(rect["width"] / bounds["width"], .95,
                f"{label}: slide narrower than shared frame {rect} / {bounds}")
            self.assertGreater(rect["height"] / bounds["height"], .95,
                f"{label}: slide shorter than shared frame {rect} / {bounds}")
        assert_aligned("normal teaching")
        page.get_by_role("button",name="Enter presentation focus").click()
        expect(page.get_by_role("button",name="Exit presentation focus")).to_be_visible()
        assert_aligned("presentation focus")
        # The in-app fullscreen stage fits to height, and a 16:9 slide should
        # use the available height except for the 52px controls.
        slide_rect=slide.bounding_box()
        self.assertGreater(slide_rect["height"],750,slide_rect)
        self.assertEqual(page.locator("[data-pptx-slide]").count(),1)
        page.keyboard.press("Escape")
        expect(page.get_by_role("button",name="Enter presentation focus")).to_be_visible()
        assert_aligned("exit focus")


if __name__=="__main__":
    unittest.main(verbosity=2)
