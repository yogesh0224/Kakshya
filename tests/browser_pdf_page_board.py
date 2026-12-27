"""Actual in-person PDF page/whiteboard switching preserves per-visit pen ink.

A Django-backed, two-page PDF is annotated in the live React desk, then the
teacher switches PDF pages and opens a whiteboard, revisits the PDF and adds
another mark. This checks distinct annotation targets and immutable saved
teaching moment snapshots using actual Chromium, not mocked document content.
"""
import base64
import io
import os
import re
import unittest

from pypdf import PdfWriter
from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get("KAKSHYA_BASE_URL", "http://127.0.0.1:5173")
PASSWORD = os.environ.get("KAKSHYA_BROWSER_TEST_PASSWORD", "Correct-Horse-71!")


class PdfAndWhiteboardVisitAcceptance(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch(headless=True)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()

    def test_pdf_page_revisit_and_board_ink_survive_full_memory(self):
        context=self.browser.new_context(viewport={"width":1440,"height":900})
        self.addCleanup(context.close)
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
                if(!csrf.ok)throw Error('Missing CSRF');
                headers['X-CSRFToken']=(await csrf.json()).csrfToken;
              }
              if(payload!==null)headers['Content-Type']='application/json';
              const res=await fetch(path,{
                method,credentials:'include',headers,
                ...(payload===null?{}:{body:JSON.stringify(payload)})
              });
              let data=null;try{data=await res.json()}catch{}
              return {status:res.status,data};
            }""",{"method":method,"path":path,"payload":payload})

        def require(method,path,status,payload=None):
            result=api(method,path,payload)
            self.assertEqual(result["status"],status,f"{method} {path}: {result}")
            return result["data"]

        classroom=require("POST","/api/classes/",201,{
            "name":"PDF board revisit regression","subject":"Geometry",
        })
        cid=classroom["id"]
        buffer=io.BytesIO()
        pdf=PdfWriter()
        pdf.add_blank_page(width=612,height=792)
        pdf.add_blank_page(width=612,height=792)
        pdf.write(buffer)
        b64=base64.b64encode(buffer.getvalue()).decode("ascii")
        upload=page.evaluate("""async encoded => {
          const csrf=(await (await fetch('/api/auth/csrf/',{
            credentials:'include'})).json()).csrfToken;
          const bytes=Uint8Array.from(atob(encoded),x=>x.charCodeAt(0));
          const data=new FormData();
          data.append('file',new Blob([bytes],{type:'application/pdf'}),'two-page-class.pdf');
          const response=await fetch('/api/library/assets/',{
            method:'POST',credentials:'include',
            headers:{'X-CSRFToken':csrf},body:data
          });
          return {status:response.status,data:await response.json()};
        }""",b64)
        self.assertEqual(upload["status"],201,upload)
        resource=require("POST",f"/api/classes/{cid}/resources/",201,{
            "name":"Two-page class PDF","kind":"pdf",
            "asset_id":upload["data"]["id"],
            "visibility":"teacher-private",
        })
        rid=resource["id"]
        # Start from the real teaching preparation screen. A manually
        # created session has no selected-material plan, so opening /live
        # directly is legitimately a whiteboard-only desk.
        page.goto(BASE+f"/classes/{cid}/start")
        material=page.get_by_role("button",name=re.compile(r"Two-page class PDF"))
        expect(material).to_be_visible(timeout=20000)
        if material.get_attribute("aria-pressed") != "true":
            material.click()
        self.assertEqual(material.get_attribute("aria-pressed"),"true")
        start=page.get_by_role("button",name="Start teaching")
        expect(start).to_be_enabled(timeout=20000)
        start.click()
        page.wait_for_url(re.compile(rf"/classes/{cid}/live"),timeout=25000)
        page_one=page.locator('[data-pdf-page="1"][data-pdf-state="ready"]')
        try:
            expect(page_one).to_be_visible(timeout=30000)
            expect(page_one.get_by_role("img",name="Two-page class PDF page 1")).to_be_visible()
            self.assertEqual(page_one.locator("iframe").count(),0)
        except AssertionError as exc:
            self.fail(f"Prepared PDF canvas did not render after starting the lesson: "
                      f"url={page.url}, body={page.locator('body').inner_text()[:1800]}; {exc}")

        session=require("GET",f"/api/classes/{cid}/teaching-sessions/active/",200)
        sid=session["id"]
        endpoint=f"/api/teaching-sessions/{sid}/"
        boards=require("GET",endpoint+"whiteboards/",200)
        self.assertGreaterEqual(len(boards),1,"Server lesson should have a first whiteboard")
        board_id=boards[0]["id"]
        next_page=page.get_by_role("button",name="Next page")
        try:
            expect(next_page).to_be_enabled(timeout=20000)
        except AssertionError as exc:
            self.fail("Rendered two-page PDF has no next-page control: "
                      f"url={page.url}, body={page.locator('body').inner_text()[:1800]}; {exc}")

        pen=page.get_by_role("button",name="Pen",exact=True)
        pen.click()
        expect(pen).to_have_attribute("aria-pressed","true")
        surface=page.locator('svg[aria-label="Presentation annotation layer"]')
        def draw(x1,y1,x2,y2,count):
            expect(surface).to_be_visible(timeout=20000)
            rect=surface.bounding_box()
            self.assertTrue(rect and rect["width"]>100 and rect["height"]>100)
            x,y,w,h=rect["x"],rect["y"],rect["width"],rect["height"]
            page.mouse.move(x+w*x1,y+h*y1)
            page.mouse.down()
            page.mouse.move(x+w*x2,y+h*y2,steps=12)
            page.mouse.up()
            expect(surface.locator("path")).to_have_count(count,timeout=15000)

        draw(.17,.22,.50,.33,1)
        next_page.click()
        expect(page.locator('[data-pdf-page="2"][data-pdf-state="ready"]')).to_be_visible(timeout=30000)
        expect(surface.locator("path")).to_have_count(0,timeout=20000)
        draw(.21,.58,.62,.68,1)
        page.get_by_role("button",name="Whiteboard",exact=True).click()
        expect(surface.locator("path")).to_have_count(0,timeout=20000)
        draw(.11,.15,.55,.72,1)
        page.get_by_role("button",name="Choose teaching material").click()
        page.get_by_role("group",name="Lesson materials").get_by_role("button",name="Two-page class PDF",exact=True).click()
        expect(surface.locator("path")).to_have_count(1,timeout=20000)
        page.get_by_role("button",name="Previous page").click()
        expect(surface.locator("path")).to_have_count(1,timeout=20000)
        draw(.15,.70,.53,.82,2)
        next_page=page.get_by_role("button",name="Next page")
        next_page.click()
        expect(surface.locator("path")).to_have_count(1,timeout=20000)
        expect(page.locator('[aria-label="Current lesson changes saved."]').first).to_be_visible(
            timeout=35000)

        docs=require("GET",endpoint+"annotations/",200)
        by_key={doc["target_key"]:doc["strokes"] for doc in docs}
        self.assertEqual(len(by_key[f"resource:{rid}:1"]),2)
        self.assertEqual(len(by_key[f"resource:{rid}:2"]),1)
        self.assertEqual(len(by_key[f"whiteboard:{board_id}"]),1)
        moments=require("GET",endpoint+"moments/",200)
        pages=[(int(m["resource_position"]),len(m.get("strokes_snapshot",[])))
               for m in moments if m.get("kind")=="resource" and str(m.get("resource_id"))==str(rid)]
        first_visits=[n for p,n in pages if p==1]
        self.assertGreaterEqual(len(first_visits),2,pages)
        self.assertEqual(first_visits[0],1,pages)
        self.assertEqual(first_visits[-1],2,pages)
        self.assertIn((2,1),pages)

        # Full refresh must replay the last selected PDF page without loss.
        page.reload()
        expect(surface.locator("path")).to_have_count(1,timeout=30000)
        memory=require("POST",endpoint+"end/",201,{"title":"PDF page revisit saved"})
        saved=require("GET",f"/api/memories/{memory['id']}/",200)
        snapshot=saved["snapshot"]
        targets={d["target_key"]:len(d["strokes"]) for d in snapshot["annotations"]}
        self.assertEqual(targets[f"resource:{rid}:1"],2)
        self.assertEqual(targets[f"resource:{rid}:2"],1)
        self.assertEqual(targets[f"whiteboard:{board_id}"],1)
        trace=[(m.get("resource",{}).get("position"),len(m.get("strokes_snapshot",[])))
               for m in snapshot["trace"] if m.get("kind")=="resource" and
               str(m.get("resource",{}).get("id"))==str(rid)]
        self.assertEqual([count for p,count in trace if p==1],[1,2],trace)


if __name__=="__main__":
    unittest.main(verbosity=2)
