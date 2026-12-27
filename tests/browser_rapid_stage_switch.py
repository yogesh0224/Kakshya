"""Real Django/Chromium acceptance for rapid whiteboard switching and revisit ink.

A teacher writes A, jumps to B before the debounce, writes B, revisits A
and adds another mark. Slow authorized annotation PUTs force the navigation
flush path through the real async write queue. Saved Class Memory must retain
each visit's ink, not just the final content on each sheet.
"""
import os
import re
import time
import unittest

from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get("KAKSHYA_BASE_URL", "http://127.0.0.1:5173")
PASSWORD = os.environ.get("KAKSHYA_BROWSER_TEST_PASSWORD", "Correct-Horse-71!")


class RapidWhiteboardStageAcceptance(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch(headless=True)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()

    def test_rapid_board_switching_keeps_per_visit_ink_and_saved_memory(self):
        ctx = self.browser.new_context(viewport={"width":1440,"height":900})
        self.addCleanup(ctx.close)
        page = ctx.new_page()
        page.goto(BASE + "/auth/login")
        page.locator('input[autocomplete="username"]').fill("ci-teacher@example.test")
        page.locator('input[autocomplete="current-password"]').fill(PASSWORD)
        page.locator('button[type="submit"]').click()
        page.wait_for_url(re.compile(r"/app(?:$|[?#])"),timeout=20000)

        def api(method, path, payload=None):
            return page.evaluate("""async ({method,path,payload}) => {
              const headers={Accept:'application/json'};
              if(method!=='GET') {
                const csrf=await fetch('/api/auth/csrf/',{credentials:'include'});
                if(!csrf.ok)throw Error('CSRF preflight failed');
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

        def require(method,path,status,payload=None):
            result=api(method,path,payload)
            self.assertEqual(result["status"],status,f"{method} {path}: {result}")
            return result["data"]

        classroom=require("POST","/api/classes/",201,{
            "name":"Rapid board revisit classroom","subject":"Geometry",
        })
        cid=classroom["id"]
        session=require("POST",f"/api/classes/{cid}/teaching-sessions/",201,{
            "mode":"classroom",
        })
        sid=session["id"]
        endpoint=f"/api/teaching-sessions/{sid}/"
        first=require("POST",endpoint+"whiteboards/",201,{
            "name":"Algebra board A","client_key":"rapid-board-A",
        })
        second=require("POST",endpoint+"whiteboards/",201,{
            "name":"Proof board B","client_key":"rapid-board-B",
        })
        a,b=first["id"],second["id"]
        require("POST",endpoint+"moments/",201,{
            "kind":"whiteboard","whiteboard_id":a,"client_key":"rapid-initial-A",
        })

        page.goto(BASE+f"/classes/{cid}/start")
        if not re.search(rf"/classes/{cid}/live",page.url):
            start=page.get_by_role("button",name="Start teaching")
            expect(start).to_be_enabled(timeout=20000)
            start.click()
        page.wait_for_url(re.compile(rf"/classes/{cid}/live"),timeout=20000)
        expect(page.locator('svg[aria-label="Presentation annotation layer"]')).to_be_visible(timeout=20000)
        board=page.get_by_role("button",name="Whiteboard",exact=True)
        board.click()
        pen=page.get_by_role("button",name="Pen",exact=True)
        pen.click()
        expect(pen).to_have_attribute("aria-pressed","true")
        surface=page.locator('svg[aria-label="Presentation annotation layer"]')
        expect(surface).to_be_visible(timeout=20000)

        # Delay real Django PUTs, not mocked responses. Switching away must
        # flush the previous sheet BEFORE its next teaching moment is added.
        intercepted=[]
        def delayed_ink(route):
            if route.request.method=="PUT":
                intercepted.append(route.request.url)
                time.sleep(0.40)
            route.continue_()
        page.route(f"**/api/teaching-sessions/{sid}/annotations/",delayed_ink)

        def draw(x1,y1,x2,y2,count):
            expect(surface).to_be_visible(timeout=20000)
            rectangle=surface.bounding_box()
            self.assertTrue(rectangle and rectangle["width"]>100 and rectangle["height"]>100)
            x=rectangle["x"]
            y=rectangle["y"]
            w=rectangle["width"]
            h=rectangle["height"]
            page.mouse.move(x+w*x1,y+h*y1)
            page.mouse.down()
            page.mouse.move(x+w*x2,y+h*y2,steps=12)
            page.mouse.up()
            expect(surface.locator("path")).to_have_count(count,timeout=15000)

        next_board=page.get_by_role("button",name="Next whiteboard sheet")
        prev_board=page.get_by_role("button",name="Previous whiteboard sheet")
        expect(next_board).to_be_enabled(timeout=20000)
        draw(.18,.23,.45,.37,1)
        next_board.click()
        expect(surface.locator("path")).to_have_count(0,timeout=20000)
        draw(.24,.52,.67,.69,1)
        prev_board.click()
        expect(surface.locator("path")).to_have_count(1,timeout=20000)
        draw(.21,.72,.55,.81,2)
        next_board.click()
        expect(surface.locator("path")).to_have_count(1,timeout=20000)

        # The saved badge is only authoritative once the stage and ink PUTs
        # have both been acknowledged by Django.
        expect(page.locator('[aria-label="Current lesson changes saved."]').first).to_be_visible(
            timeout=35000)
        self.assertGreaterEqual(len(intercepted),3,
            "The regression never exercised delayed annotation writes")

        documents=require("GET",endpoint+"annotations/",200)
        by_key={entry["target_key"]:entry["strokes"] for entry in documents}
        self.assertEqual(len(by_key[f"whiteboard:{a}"]),2)
        self.assertEqual(len(by_key[f"whiteboard:{b}"]),1)
        moments=require("GET",endpoint+"moments/",200)
        visits=[(str(m.get("whiteboard_id")),m.get("strokes_snapshot",[]))
                for m in moments if m.get("kind")=="whiteboard"]
        visits_a=[ink for board_id,ink in visits if board_id==str(a)]
        visits_b=[ink for board_id,ink in visits if board_id==str(b)]
        self.assertGreaterEqual(len(visits_a),2,f"Missing whiteboard A revisit: {visits}")
        self.assertGreaterEqual(len(visits_b),1,f"Missing whiteboard B visit: {visits}")
        self.assertEqual(len(visits_a[0]),1,"First visit A must stay immutable")
        self.assertEqual(len(visits_a[-1]),2,"Revisited A must include both pen strokes")
        self.assertEqual(len(visits_b[0]),1)

        # Preserve the reload assertion and capture the authoritative stage
        # before refreshing. A green save badge is not enough evidence that
        # the active sheet has been persisted.
        active_url=f"/api/classes/{cid}/teaching-sessions/active/"
        before_reload=require("GET",active_url,200)
        def stage_summary(session):
            stage=(session or {}).get("current_stage") or {}
            return {"revision":(session or {}).get("revision"),
                    "mode":stage.get("mode"), "board":stage.get("board"),
                    "stage_ink":len(stage.get("annotations") or [])}

        self.assertEqual(((before_reload.get("current_stage") or {}).get("board") or {}).get("id"),
                         b, f"Saved indicator preceded stage acknowledgement: {stage_summary(before_reload)}")

        # Capture request statuses without logging cookies, credentials or
        # entire handwriting documents. The original count/timeout stays.
        restore_responses=[]
        page.on("response",lambda response: restore_responses.append(
            (response.request.method,response.url.split("?")[0],response.status))
            if "/api/" in response.url else None)
        page.reload()
        try:
            expect(surface.locator("path")).to_have_count(1,timeout=25000)
        except AssertionError as error:
            after_stage=api("GET",active_url)
            after_ink=api("GET",endpoint+"annotations/")
            counts=[{"target":entry["target_key"],"revision":entry.get("revision"),
                     "strokes":len(entry.get("strokes") or [])}
                    for entry in (after_ink["data"] or [])
                    if isinstance(entry,dict) and "target_key" in entry] if isinstance(after_ink["data"],list) else []
            raise AssertionError(
                f"{error}\nReload diagnosis: class={cid}; session={sid}; "
                f"expected_board={b}; before_stage={stage_summary(before_reload)}; "
                f"after_stage_http={after_stage['status']}; "
                f"after_stage={stage_summary(after_stage['data'] if isinstance(after_stage['data'],dict) else {})}; "
                f"annotations_http={after_ink['status']}; documents={counts}; "
                f"url={page.url}; body={page.locator('body').inner_text()[:3500]!r}; "
                f"responses={restore_responses[-35:]!r}"
            ) from error
        prev_board=page.get_by_role("button",name="Previous whiteboard sheet")
        prev_board.click()
        expect(surface.locator("path")).to_have_count(2,timeout=20000)
        expect(page.locator('[aria-label="Current lesson changes saved."]').first).to_be_visible(
            timeout=25000)
        finished=require("POST",endpoint+"end/",201,{"title":"Rapid switch memory acceptance"})
        memory=require("GET",f"/api/memories/{finished['id']}/",200)
        trace=[(str(m.get("whiteboard",{}).get("id")),m.get("strokes_snapshot",[]))
               for m in memory["snapshot"]["trace"] if m.get("kind")=="whiteboard"]
        saved_a=[ink for key,ink in trace if key==str(a)]
        saved_b=[ink for key,ink in trace if key==str(b)]
        self.assertGreaterEqual(len(saved_a),2)
        self.assertEqual(len(saved_a[0]),1)
        self.assertEqual(len(saved_a[-1]),2)
        self.assertGreaterEqual(len(saved_b),1)
        self.assertEqual(len(saved_b[0]),1)


if __name__ == "__main__":
    unittest.main(verbosity=2)
