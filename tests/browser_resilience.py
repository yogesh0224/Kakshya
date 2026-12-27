"""End-to-end classroom resilience: offline handwriting and real two-tab stale writes.

Real migrated Django/PostgreSQL, two independent Chromium sessions, no fake
save success. The live React pen must recover after network loss; competing
teacher tabs must never overwrite acknowledged revisions.
"""
import os
import re
import unittest
from csp_safe_wait import wait_for_condition

from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get("KAKSHYA_BASE_URL", "http://127.0.0.1:5173")
PASSWORD = os.environ.get("KAKSHYA_BROWSER_TEST_PASSWORD", "Correct-Horse-71!")


class OfflineAndTwoTabResilience(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch(headless=True)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()

    def page(self, width=1440):
        ctx = self.browser.new_context(viewport={"width":width,"height":850})
        self.addCleanup(ctx.close)
        return ctx.new_page()

    def login(self, page):
        page.goto(BASE + "/auth/login")
        page.locator('input[autocomplete="username"]').fill("ci-teacher@example.test")
        page.locator('input[autocomplete="current-password"]').fill(PASSWORD)
        page.locator('button[type="submit"]').click()
        page.wait_for_url(re.compile(r"/app(?:$|[?#])"), timeout=20000)

    def api(self, page, method, path, payload=None):
        return page.evaluate(
            """async ({method,path,payload}) => {
              const headers={Accept:'application/json'};
              if(method!=='GET'){
                const csrf=await fetch('/api/auth/csrf/',{credentials:'include'});
                if(!csrf.ok) throw Error('CSRF request failed');
                headers['X-CSRFToken']=(await csrf.json()).csrfToken;
              }
              if(payload!==null) headers['Content-Type']='application/json';
              const response=await fetch(path,{method,credentials:'include',headers,
                ...(payload===null?{}:{body:JSON.stringify(payload)})});
              let data=null;try{data=await response.json()}catch{}
              return {status:response.status,data};
            }""",{"method":method,"path":path,"payload":payload})

    def require(self,page,method,path,status,payload=None):
        r=self.api(page,method,path,payload)
        self.assertEqual(r["status"],status,f"{method} {path}: {r}")
        return r["data"]

    def new_lesson(self,page,title):
        cls=self.require(page,"POST","/api/classes/",201,{"name":title,"subject":"Resilience"})
        room=f"/api/classes/{cls['id']}/"
        sess=self.require(page,"POST",room+"teaching-sessions/",201,{"mode":"classroom"})
        sid=sess["id"]
        board=self.require(page,"POST",f"/api/teaching-sessions/{sid}/whiteboards/",201,
                           {"name":"Resilience board","client_key":title.replace(" ","-")})
        self.require(page,"POST",f"/api/teaching-sessions/{sid}/moments/",201,
                     {"kind":"whiteboard","whiteboard_id":board["id"],
                      "client_key":title.replace(" ","-")+"-moment"})
        return cls["id"],sid,board["id"]

    def test_01_two_authenticated_tabs_refuse_stale_ink_and_stage(self):
        first=self.page()
        second=self.page(768)
        self.login(first)
        self.login(second)
        cid,sid,bid=self.new_lesson(first,"Two tab ink baseline")
        api=f"/api/teaching-sessions/{sid}/"
        stage_first=self.require(first,"GET",api+"state/",200)
        stage_second=self.require(second,"GET",api+"state/",200)
        self.assertEqual(stage_first["revision"],stage_second["revision"])
        original=stage_first["revision"]
        win=self.require(first,"PATCH",api+"state/",200,{
            "expected_revision":original,
            "current_stage":{"mode":"whiteboard","board":{"id":bid,"name":"Resilience board"}},
        })
        self.assertEqual(win["revision"],original+1)
        lost=self.require(second,"PATCH",api+"state/",409,{
            "expected_revision":original,
            "current_stage":{"mode":"whiteboard","board":{"id":bid,"name":"Stale overwrite"}},
        })
        self.assertEqual(lost["code"],"stale_stage_revision")
        refreshed=self.require(second,"GET",api+"state/",200)
        self.assertEqual(refreshed["revision"],win["revision"])
        self.assertEqual(refreshed["current_stage"],win["current_stage"])

        ink_a=[{"id":"teacher-tab-a","points":[{"x":15,"y":20},{"x":40,"y":70}]}]
        ink_b=[{"id":"teacher-tab-b","points":[{"x":200,"y":210},{"x":240,"y":260}]}]
        self.assertEqual(self.require(second,"GET",api+"annotations/",200),[])
        self.require(first,"PUT",api+"annotations/",200,{
            "target_kind":"whiteboard","whiteboard_id":bid,
            "expected_revision":0,"strokes":ink_a,
        })
        race=self.require(second,"PUT",api+"annotations/",409,{
            "target_kind":"whiteboard","whiteboard_id":bid,
            "expected_revision":0,"strokes":ink_b,
        })
        self.assertEqual(race["code"],"stale_annotation_revision")
        self.assertEqual(race["current_revision"],1)
        docs=self.require(second,"GET",api+"annotations/",200)
        self.assertEqual(len(docs),1)
        self.assertEqual(docs[0]["strokes"],ink_a)
        saved=self.require(first,"POST",api+"end/",201,{"title":"Two tab lesson"})
        memory=self.require(second,"GET",f"/api/memories/{saved['id']}/",200)
        self.assertEqual(memory["snapshot"]["annotations"][0]["strokes"],ink_a)

    def test_02_actual_live_ink_retries_after_temporary_offline(self):
        teacher=self.page()
        self.login(teacher)
        cid,sid,bid=self.new_lesson(teacher,"Offline pen recovery")
        teacher.goto(BASE+f"/classes/{cid}/start")
        start=teacher.get_by_role("button",name="Start teaching")
        # Opening a class with an already started Django teaching session can
        # redirect straight to the existing desk. Otherwise use real preflight.
        if not re.search(rf"/classes/{cid}/live", teacher.url):
            try:
                expect(start).to_be_enabled(timeout=15000)
            except AssertionError:
                # Do not hide an inaccessible preflight: retry a fresh route
                # verification once, then fail with the rendered page details.
                teacher.goto(BASE+f"/classes/{cid}/start")
                if not re.search(rf"/classes/{cid}/live", teacher.url):
                    try:
                        expect(start).to_be_enabled(timeout=15000)
                    except AssertionError as exc:
                        self.fail(f"Preflight inaccessible: {teacher.url}, "
                                  f"{teacher.locator('body').inner_text()[:700]}: {exc}")
            if not re.search(rf"/classes/{cid}/live", teacher.url):
                start.click()
        teacher.wait_for_url(re.compile(rf"/classes/{cid}/live"),timeout=20000)
        pen=teacher.get_by_role("button",name="Pen",exact=True)
        expect(pen).to_be_visible(timeout=20000)
        pen.click()
        surface=teacher.locator('svg[aria-label="Presentation annotation layer"]')
        expect(surface).to_be_visible(timeout=20000)
        teacher.context.set_offline(True)
        rect=surface.bounding_box()
        self.assertTrue(rect and rect["width"]>100)
        teacher.mouse.move(rect["x"]+rect["width"]*0.2,rect["y"]+rect["height"]*0.25)
        teacher.mouse.down()
        teacher.mouse.move(rect["x"]+rect["width"]*0.55,rect["y"]+rect["height"]*0.5,steps=12)
        teacher.mouse.up()
        expect(surface.locator("path")).to_have_count(1,timeout=15000)
        expect(teacher.get_by_text("Some lesson changes may be unsaved.")).to_be_visible(
            timeout=18000)
        teacher.context.set_offline(False)
        teacher.get_by_role("button",name="Retry saves").click()
        api=f"/api/teaching-sessions/{sid}/"
        strokes=None
        for _ in range(32):
            docs=self.require(teacher,"GET",api+"annotations/",200)
            targets=[d for d in docs if d.get("whiteboard_id")==bid]
            strokes=targets[0]["strokes"] if targets else []
            if len(strokes)==1:break
            teacher.wait_for_timeout(300)
        self.assertEqual(len(strokes),1)
        self.assertGreater(len(strokes[0]["points"]),4)
        # Annotations reaching Django is not the same as the entire stage
        # being acknowledged. Only assert the post-refresh saved contract
        # after the UI truthfully reports that *both* saves completed.
        expect(teacher.locator('[aria-label="Current lesson changes saved."]').first).to_be_visible(
            timeout=22000)
        teacher.reload()
        try:
            expect(teacher.locator('svg[aria-label="Presentation annotation layer"] path')).to_have_count(
                1,timeout=22000)
        except AssertionError as exc:
            # Preserve backend/UI evidence for genuine restored-stage failures.
            # Never silently retry drawing or pass with an empty canvas.
            state=self.api(teacher,"GET",api+"state/")
            documents=self.api(teacher,"GET",api+"annotations/")
            alerts=teacher.get_by_role("alert").all_inner_texts()
            statuses=teacher.get_by_role("status").all_inner_texts()
            self.fail(
                f"UI reported Saved but reload lost displayed ink; "
                f"state={state}, annotations={documents}, "
                f"alerts={alerts}, statuses={statuses}, url={teacher.url}; {exc}")
        mem=self.require(teacher,"POST",api+"end/",201,{"title":"Offline recovery verified"})
        saved=self.require(teacher,"GET",f"/api/memories/{mem['id']}/",200)
        self.assertEqual(saved["snapshot"]["annotations"][0]["strokes"],strokes)


    def test_03_live_canvas_blocks_ink_until_existing_server_marks_are_restored(self):
        """The real React teaching canvas must not expose a writable SVG before hydration."""
        teacher=self.page()
        self.login(teacher)
        cid,sid,bid=self.new_lesson(teacher,"Delayed annotation hydration")
        api=f"/api/teaching-sessions/{sid}/"
        prior=[{"id":"persisted-before-page-open","tool":"pen","color":"#111827",
                "width":3,"opacity":0.95,
                "points":[{"x":120,"y":160},{"x":310,"y":390}]}]
        self.require(teacher,"PUT",api+"annotations/",200,{
            "target_kind":"whiteboard","whiteboard_id":bid,
            "expected_revision":0,"strokes":prior,
        })

        # Delay exactly the first browser-side annotations GET. Browser routes
        # use the real backend once released; never mock stored pen data.
        # This executes before React loads, including when preflight redirects.
        target=f"/api/teaching-sessions/{sid}/annotations/"
        teacher.add_init_script(script="""
          (() => {
            const target = TARGET_PLACEHOLDER;
            const nativeFetch = window.fetch.bind(window);
            let held = false;
            window.__inkHydrationPending = false;
            window.__releaseInkHydration = null;
            window.fetch = (input, options) => {
              const url = typeof input === 'string' ? input : input?.url || '';
              const method = String(options?.method || 'GET').toUpperCase();
              if (!held && method === 'GET' && url.includes(target)) {
                held = true;
                window.__inkHydrationPending = true;
                return new Promise((resolve, reject) => {
                  window.__releaseInkHydration = () => {
                    nativeFetch(input, options).then(resolve, reject);
                  };
                });
              }
              return nativeFetch(input, options);
            };
          })();
        """.replace("TARGET_PLACEHOLDER",repr(target).replace("'",'"')))

        teacher.goto(BASE+f"/classes/{cid}/start")
        start=teacher.get_by_role("button",name="Start teaching")
        if not re.search(rf"/classes/{cid}/live", teacher.url):
            expect(start).to_be_enabled(timeout=20000)
            start.click()
        teacher.wait_for_url(re.compile(rf"/classes/{cid}/live"),timeout=20000)
        wait_for_condition(teacher,"window.__inkHydrationPending === true",timeout=20000)
        expect(teacher.get_by_text(
            "Restoring the lesson and saved handwriting from Django."
        )).to_be_visible(timeout=15000)
        surface=teacher.locator('svg[aria-label="Presentation annotation layer"]')
        expect(surface).to_have_count(0,timeout=5000)

        # Release actual Django response and verify prior handwriting appears,
        # with no pre-hydration empty write replacing it.
        teacher.evaluate("window.__releaseInkHydration()")
        expect(surface).to_be_visible(timeout=20000)
        expect(surface.locator("path")).to_have_count(1,timeout=20000)
        docs=self.require(teacher,"GET",api+"annotations/",200)
        matches=[d for d in docs if d.get("whiteboard_id")==bid]
        self.assertEqual(len(matches),1)
        self.assertEqual(matches[0]["strokes"],prior)
