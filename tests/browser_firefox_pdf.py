"""Regression: Firefox renders protected PDFs without the native browser toolbar.

The teaching desk uses PDF.js canvas, never Firefox's embedded PDF viewer.
Verify the actual PDF bytes, authenticated Django response, and in-app page
rendering rather than trusting the browser's toolbar=0 fragment hint.
"""
import base64
import io
import os
import re
import unittest
from pathlib import Path

from pypdf import PdfReader, PdfWriter
from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get("KAKSHYA_BASE_URL", "http://127.0.0.1:5173")
PASSWORD = os.environ.get("KAKSHYA_BROWSER_TEST_PASSWORD", "Correct-Horse-71!")
ARTIFACTS = Path(os.environ.get("KAKSHYA_BROWSER_ARTIFACTS", "artifacts/browser"))
ARTIFACTS.mkdir(parents=True, exist_ok=True)


class FirefoxInlineTeachingPdf(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.firefox.launch(headless=True)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()

    def test_teacher_can_render_authenticated_pdf_without_native_browser_chrome(self):
        context = self.browser.new_context(viewport={"width": 1280, "height": 850})
        self.addCleanup(context.close)
        page = context.new_page()
        page.goto(BASE + "/auth/login")
        page.locator('input[autocomplete="username"]').fill("ci-teacher@example.test")
        page.locator('input[autocomplete="current-password"]').fill(PASSWORD)
        page.locator('button[type="submit"]').click()
        page.wait_for_url(re.compile(r"/app(?:$|[?#])"), timeout=25000)

        def api(method, path, payload=None):
            return page.evaluate("""async ({method,path,payload}) => {
              const headers={Accept:'application/json'};
              if(method!=='GET'){
                const csrf=await fetch('/api/auth/csrf/',{credentials:'include'});
                if(!csrf.ok)throw Error('No CSRF');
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

        room=api("POST","/api/classes/",{"name":"Firefox PDF teaching","subject":"Science"})
        self.assertEqual(room["status"],201,room)
        cid=room["data"]["id"]

        pdf=io.BytesIO()
        writer=PdfWriter()
        writer.add_blank_page(width=612,height=792)
        writer.add_blank_page(width=612,height=792)
        writer.write(pdf)
        encoded=base64.b64encode(pdf.getvalue()).decode("ascii")
        uploaded=page.evaluate("""async (encoded) => {
          const token=(await (await fetch('/api/auth/csrf/',{
            credentials:'include'})).json()).csrfToken;
          const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
          const form=new FormData();
          form.append('file',new Blob([bytes],{type:'application/pdf'}),'firefox-class.pdf');
          const response=await fetch('/api/library/assets/',{
            method:'POST',credentials:'include',headers:{'X-CSRFToken':token},body:form
          });
          return {status:response.status,data:await response.json()};
        }""",encoded)
        self.assertEqual(uploaded["status"],201,uploaded)
        resource=api("POST",f"/api/classes/{cid}/resources/",{
            "name":"Firefox classroom PDF", "kind":"pdf",
            "asset_id":uploaded["data"]["id"], "visibility":"teacher-private",
        })
        self.assertEqual(resource["status"],201,resource)
        rid=resource["data"]["id"]

        # The PDF source remains served via the same-origin Django proxy
        # with authenticated, private/no-store response.
        inline_url=BASE+f"/api/resources/{rid}/file/"
        response=page.request.get(inline_url)
        self.assertEqual(response.status,200)
        self.assertEqual(response.headers.get("x-frame-options"),"SAMEORIGIN")
        self.assertEqual(response.headers.get("content-type"),"application/pdf")
        self.assertIn("inline",response.headers.get("content-disposition",""))
        self.assertEqual(response.headers.get("cache-control"),"private, no-store")
        self.assertEqual(len(PdfReader(io.BytesIO(response.body())).pages),2)

        page.goto(BASE+f"/classes/{cid}/start")
        material=page.get_by_role("button",name=re.compile(r"Firefox classroom PDF"))
        expect(material).to_be_visible(timeout=20000)
        if material.get_attribute("aria-pressed") != "true":
            material.click()
        start=page.get_by_role("button",name="Start teaching")
        expect(start).to_be_enabled(timeout=20000)
        start.click()
        page.wait_for_url(re.compile(rf"/classes/{cid}/live"),timeout=25000)
        pdf=page.locator('[data-pdf-page="1"][data-pdf-state="ready"]')
        expect(pdf).to_be_visible(timeout=30000)
        canvas=pdf.get_by_role("img",name="Firefox classroom PDF page 1")
        expect(canvas).to_be_visible()
        backing=canvas.evaluate("(canvas)=>({width:canvas.width,height:canvas.height})")
        self.assertGreater(backing["width"],300,backing)
        self.assertGreater(backing["height"],300,backing)
        self.assertEqual(pdf.locator("iframe").count(),0,
                         "The browser PDF toolbar must never be embedded")
        # Navigation remains in Kakshya rather than using a new-tab download.
        page.get_by_role("button", name="Choose teaching material").click()
        selected = page.get_by_role("group", name="Lesson materials").get_by_role("button", name="Firefox classroom PDF", exact=True)
        expect(selected).to_have_attribute("aria-pressed", "true")
        page.keyboard.press("Escape")
        expect(canvas).to_be_visible()
        expect(page.get_by_text("Document preview unavailable")).to_have_count(0)
        page.screenshot(path=str(ARTIFACTS/"firefox-inline-classroom-pdf.png"),
                        full_page=True,animations="disabled")
        self.assertFalse(any("about:neterror" in frame.url for frame in page.frames),
                         "An unexpected blocked browser frame appeared")


if __name__ == "__main__":
    unittest.main(verbosity=2)
