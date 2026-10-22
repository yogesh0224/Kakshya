"""Browser regression for concurrent active-pen and primary touch contacts.

The OS can mark a resting palm as the primary TOUCH pointer even while a
separate PEN pointer is primary. Dispatch the distinct PointerEvent streams
into the actual React drawing surface; verify Django only receives intentional
pen and finger marks. Actual Windows pen hardware remains a manual gate.
"""
import os
import re
import unittest
from playwright.sync_api import expect, sync_playwright

BASE=os.environ.get("KAKSHYA_BASE_URL","http://127.0.0.1:5173")
PASSWORD=os.environ.get("KAKSHYA_BROWSER_TEST_PASSWORD","Correct-Horse-71!")


class ActivePenPalmRejection(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.playwright=sync_playwright().start()
        cls.browser=cls.playwright.chromium.launch(headless=True)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()

    def test_palm_is_ignored_but_pen_and_later_finger_persist(self):
        ctx=self.browser.new_context(viewport={"width":1440,"height":900})
        self.addCleanup(ctx.close)
        page=ctx.new_page()
        page.goto(BASE+"/auth/login")
        page.locator('input[autocomplete="username"]').fill("ci-teacher@example.test")
        page.locator('input[autocomplete="current-password"]').fill(PASSWORD)
        page.locator('button[type="submit"]').click()
        page.wait_for_url(re.compile(r"/app(?:$|[?#])"),timeout=20000)
        room=page.evaluate("""async () => {
          const csrf=(await (await fetch('/api/auth/csrf/',{
            credentials:'include'})).json()).csrfToken;
          const res=await fetch('/api/classes/',{
            method:'POST',credentials:'include',
            headers:{'X-CSRFToken':csrf,'Content-Type':'application/json'},
            body:JSON.stringify({name:'Primary palm contact pen regression',subject:'Art'})
          });
          return {status:res.status,data:await res.json()};
        }""")
        self.assertEqual(room["status"],201,room)
        cid=room["data"]["id"]
        page.goto(BASE+f"/classes/{cid}/start")
        # Depending on restored teaching state, preflight can redirect to
        # the already-open live desk. A missing start button is acceptable
        # only if the real URL actually reached this class's live route.
        if not re.search(rf"/classes/{cid}/live(?:$|[?#])",page.url):
            start=page.get_by_role("button",name="Start teaching")
            try:
                expect(start).to_be_enabled(timeout=20000)
                start.click()
            except AssertionError as exc:
                if not re.search(rf"/classes/{cid}/live(?:$|[?#])",page.url):
                    self.fail(f"Teacher preflight neither started nor resumed the lesson: "
                              f"url={page.url}, body={page.locator('body').inner_text()[:1700]}; {exc}")
        page.wait_for_url(re.compile(rf"/classes/{cid}/live(?:$|[?#])"),timeout=25000)
        pen=page.get_by_role("button",name="Pen",exact=True)
        expect(pen).to_be_visible(timeout=20000)
        pen.click()
        expect(pen).to_have_attribute("aria-pressed","true")
        svg=page.locator('svg[aria-label="Presentation annotation layer"]')
        expect(svg).to_be_visible(timeout=25000)
        # Synthetic PointerEvents cannot claim a native pointer capture; stub
        # *only* the capture methods in the test. The production pointer
        # handlers, React stroke creation and Django autosave remain real.
        page.evaluate("""() => {
          const svg=document.querySelector('svg[aria-label="Presentation annotation layer"]');
          svg.setPointerCapture=()=>{};
          svg.hasPointerCapture=()=>false;
          svg.releasePointerCapture=()=>{};
          window.__testPointer=(type,id,kind,x,y,buttons=1) => {
            const rect=svg.getBoundingClientRect();
            const ev=new PointerEvent(type,{
              bubbles:true,cancelable:true,pointerType:kind,pointerId:id,
              isPrimary:true,button:0,buttons,
              clientX:rect.left+rect.width*x,
              clientY:rect.top+rect.height*y,
            });
            svg.dispatchEvent(ev);
          };
        }""")
        # Both pen hover and palm are "primary" within their respective
        # pointer streams. The touch must not draw even after release.
        page.evaluate("""() => {
          const p=window.__testPointer;
          p('pointermove',51,'pen',.2,.2,0);
          p('pointerdown',61,'touch',.3,.3);
          p('pointermove',61,'touch',.48,.51);
          p('pointerup',61,'touch',.55,.55,0);
        }""")
        expect(svg.locator("path")).to_have_count(0)

        # The reverse ordering matters too: the palm touches first and
        # starts a preview, then pen HOVER arrives before pen down. The
        # touch preview must be discarded rather than saved on pointerup.
        page.wait_for_timeout(1050)
        page.evaluate("""() => {
          const p=window.__testPointer;
          p('pointerdown',64,'touch',.3,.2);
          p('pointermove',64,'touch',.4,.4);
        }""")
        expect(svg.locator("path")).to_have_count(1,timeout=10000)
        page.evaluate("""() => {
          const p=window.__testPointer;
          p('pointermove',51,'pen',.18,.27,0);
          p('pointerup',64,'touch',.5,.5,0);
        }""")
        expect(svg.locator("path")).to_have_count(0,timeout=10000)

        # Actual primary pen gesture is still accepted and persistable.
        page.evaluate("""() => {
          const p=window.__testPointer;
          p('pointerdown',51,'pen',.15,.35);
          p('pointermove',51,'pen',.30,.46);
          p('pointermove',51,'pen',.44,.52);
          p('pointerup',51,'pen',.55,.60,0);
        }""")
        expect(svg.locator("path")).to_have_count(1,timeout=15000)
        # A palm contacting right after lifting the pen must still be ignored.
        page.evaluate("""() => {
          const p=window.__testPointer;
          p('pointerdown',62,'touch',.6,.3);
          p('pointermove',62,'touch',.7,.5);
          p('pointerup',62,'touch',.8,.8,0);
        }""")
        expect(svg.locator("path")).to_have_count(1)
        # Touch-only whiteboarding must remain usable shortly afterward.
        page.wait_for_timeout(1050)
        page.evaluate("""() => {
          const p=window.__testPointer;
          p('pointerdown',63,'touch',.2,.7);
          p('pointermove',63,'touch',.4,.75);
          p('pointerup',63,'touch',.6,.8,0);
        }""")
        expect(svg.locator("path")).to_have_count(2,timeout=15000)
        expect(page.locator('[aria-label="Current lesson changes saved."]').first).to_be_visible(
            timeout=30000)
        state=page.evaluate("""async cid => {
          const active=await (await fetch('/api/classes/'+cid+
            '/teaching-sessions/active/',{credentials:'include'})).json();
          const annotations=await (await fetch('/api/teaching-sessions/'+active.id+
            '/annotations/',{credentials:'include'})).json();
          return {active,annotations};
        }""",cid)
        docs=[d for d in state["annotations"] if d["target_kind"]=="whiteboard"]
        self.assertEqual(len(docs),1,docs)
        self.assertEqual(len(docs[0]["strokes"]),2,docs)
        self.assertGreaterEqual(len(docs[0]["strokes"][0]["points"]),3)
        self.assertGreaterEqual(len(docs[0]["strokes"][1]["points"]),2)
        page.reload()
        expect(svg.locator("path")).to_have_count(2,timeout=30000)


if __name__=="__main__":
    unittest.main(verbosity=2)
