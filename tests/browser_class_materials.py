"""Real classroom Resources: teacher preview, class-only rename, and mobile controls."""
import os
import re
import unittest

from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get("KAKSHYA_BASE_URL", "http://127.0.0.1:5173")
PASSWORD = os.environ.get("KAKSHYA_BROWSER_TEST_PASSWORD", "Correct-Horse-71!")


class ClassMaterialsBrowserAcceptance(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch(headless=True)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()

    def test_teacher_previews_uploaded_image_and_renames_only_class_label(self):
        context = self.browser.new_context(viewport={"width":390,"height":844})
        self.addCleanup(context.close)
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
                if(!csrf.ok) throw Error('Missing CSRF');
                headers['X-CSRFToken']=(await csrf.json()).csrfToken;
              }
              if(payload!==null) headers['Content-Type']='application/json';
              const response=await fetch(path,{method,credentials:'include',headers,
                ...(payload===null?{}:{body:JSON.stringify(payload)})});
              let data=null;try{data=await response.json()}catch{}
              return {status:response.status,data};
            }""",{"method":method,"path":path,"payload":payload})

        def require(method,path,code,payload=None):
            r=api(method,path,payload)
            self.assertEqual(r["status"],code,f"{method} {path}: {r}")
            return r["data"]

        room=require("POST","/api/classes/",201,{
            "name":"Class resources preview QA", "subject":"Geometry",
        })
        cid=room["id"]
        asset=page.evaluate("""async () => {
          const csrf=(await (await fetch('/api/auth/csrf/', {
             credentials:'include'})).json()).csrfToken;
          const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7+KkMAAAAASUVORK5CYII=';
          const bytes=Uint8Array.from(atob(png), char=>char.charCodeAt(0));
          const form=new FormData();
          form.append('file',new Blob([bytes],{type:'image/png'}),'geometry-preview.png');
          const res=await fetch('/api/library/assets/',{
            method:'POST',credentials:'include',headers:{'X-CSRFToken':csrf},body:form,
          });
          return {status:res.status,data:await res.json()};
        }""")
        self.assertEqual(asset["status"],201,asset)
        resource=require("POST",f"/api/classes/{cid}/resources/",201,{
            "name":"Geometry classroom sketch",
            "kind":"image","asset_id":asset["data"]["id"],
            "visibility":"teacher-private",
        })
        rid=resource["id"]

        # Join the same class as a real learner. Membership alone must not
        # authorize the preview of an explicitly teacher-private upload.
        learner_context=self.browser.new_context(viewport={"width":390,"height":844})
        self.addCleanup(learner_context.close)
        learner=learner_context.new_page()
        learner.goto(BASE + "/auth/login")
        learner.locator('input[autocomplete="username"]').fill("ci-learner@example.test")
        learner.locator('input[autocomplete="current-password"]').fill(PASSWORD)
        learner.locator('button[type="submit"]').click()
        learner.wait_for_url(re.compile(r"/app(?:$|[?#])"),timeout=20000)
        joined=learner.evaluate("""async cid => {
          const csrf=(await (await fetch('/api/auth/csrf/',{
            credentials:'include'})).json()).csrfToken;
          const res=await fetch('/api/classes/'+cid+'/join-requests/',{
            method:'POST',credentials:'include',
            headers:{'Content-Type':'application/json','X-CSRFToken':csrf},
            body:JSON.stringify({method:'Class code'}),
          });
          return {status:res.status,data:await res.json()};
        }""",cid)
        self.assertEqual(joined["status"],201,joined)
        require("POST",f"/api/classes/{cid}/join-requests/{joined['data']['id']}/approve/",200,{})
        private_preview=learner.request.get(BASE+f"/api/resources/{rid}/preview/")
        self.assertIn(private_preview.status,(403,404),
            "Enrolled learners must not preview teacher-private resources")
        private_details=learner.request.get(BASE+f"/api/resources/{rid}/")
        self.assertIn(private_details.status,(403,404),
            "Enrolled learners must not fetch teacher-private resource metadata")

        page.goto(BASE+f"/classes/{cid}/resources")
        row=page.locator("div.app-row-interactive").filter(has_text="Geometry classroom sketch")
        expect(row).to_be_visible(timeout=20000)
        row.get_by_role("button",name="Preview").click()
        dialog=page.get_by_role("dialog",name="Preview Geometry classroom sketch")
        expect(dialog).to_be_visible(timeout=20000)
        expect(dialog.get_by_role("img",name="Geometry classroom sketch")).to_be_visible(timeout=20000)
        self.assertEqual(
            dialog.get_by_role("button",name="Next preview page").is_disabled(),True,
        )
        dialog.get_by_role("button",name="Close class material preview").click()
        expect(dialog).to_have_count(0)

        manage=row.get_by_role("button",name="Manage Geometry classroom sketch")
        expect(manage).to_have_attribute("aria-expanded","false")
        expect(row.get_by_role("button",name="Rename")).to_have_count(0)
        manage.click()
        expect(manage).to_have_attribute("aria-expanded","true")
        options=row.get_by_role("group",name="Management options for Geometry classroom sketch")
        expect(options).to_be_visible()
        visibility=options.get_by_role("combobox",name="Student visibility for Geometry classroom sketch")
        expect(visibility).to_have_value("teacher-private")
        # Cancelling the confirmation must not widen a learner's access.
        page.once("dialog", lambda dialog: dialog.dismiss())
        visibility.select_option("class-visible")
        expect(visibility).to_have_value("teacher-private")
        self.assertEqual(require("GET",f"/api/resources/{rid}/",200)["visibility"],"teacher-private")

        options.get_by_role("button",name="Rename").click()
        rename=page.get_by_role("dialog",name="Rename class material")
        expect(rename).to_be_visible()
        rename.get_by_role("textbox",name="Material name").fill("Revised geometry sketch")
        rename.get_by_role("button",name="Save name").click()
        expect(rename).to_have_count(0,timeout=20000)
        expect(page.get_by_text("Revised geometry sketch").first).to_be_visible()
        persisted=require("GET",f"/api/resources/{rid}/",200)
        self.assertEqual(persisted["name"],"Revised geometry sketch")
        self.assertEqual(persisted["asset_id"],asset["data"]["id"])
        self.assertEqual(persisted["visibility"],"teacher-private")
        self.assertLessEqual(
            page.evaluate("document.documentElement.scrollWidth - window.innerWidth"),2,
            "Mobile class materials controls should not create horizontal overflow",
        )

        # Exercise the actual My Library picker: class selection is required,
        # access defaults private, and confirmation controls the API write.
        destination=require("POST","/api/classes/",201,{
            "name":"Library attachment destination", "subject":"Physics",
        })
        dest_id=destination["id"]
        page.goto(BASE + "/classes")
        expect(page.get_by_text("Library attachment destination").first).to_be_visible(timeout=20000)
        page.goto(BASE + "/library")
        add=page.get_by_role("button",name="Manage geometry-preview.png")
        expect(page.locator('[aria-label="Library storage used"]')).to_be_visible(timeout=20000)
        expect(add).to_be_visible(timeout=20000)
        add.click()
        destination_select=page.get_by_role("combobox",name="Class",exact=True)
        expect(destination_select).to_have_value("")
        submit=page.get_by_role("button",name="Add to selected class")
        expect(submit).to_be_disabled()
        access=page.get_by_role("combobox",name="Student access in this class")
        expect(access).to_have_value("teacher-private")
        destination_select.select_option(str(dest_id))
        expect(submit).to_be_enabled()

        page.once("dialog",lambda dialog: dialog.dismiss())
        submit.click()
        self.assertEqual(require("GET",f"/api/classes/{dest_id}/resources/",200),[])

        page.once("dialog",lambda dialog: dialog.accept())
        submit.click()
        expect(page.get_by_text("geometry-preview.png attached to Library attachment destination",exact=False)).to_be_visible(timeout=20000)
        attached=require("GET",f"/api/classes/{dest_id}/resources/",200)
        self.assertEqual(len(attached),1)
        self.assertEqual(attached[0]["name"],"geometry-preview.png")
        self.assertEqual(attached[0]["visibility"],"teacher-private")
        # Attaching a copy cannot rename or re-share the original class entry.
        original=require("GET",f"/api/resources/{rid}/",200)
        self.assertEqual(original["name"],"Revised geometry sketch")
        self.assertEqual(original["visibility"],"teacher-private")


        # Resource actions live in the compact manager, not a full-width
        # form that pushes the rest of the Library out of sight. Removing a
        # class reference must never silently remove the Library original.
        expect(add).to_be_visible()
        add.click()
        manager=page.get_by_role("dialog",name="geometry-preview.png")
        expect(manager).to_be_visible()
        expect(manager.get_by_role("button",name="Delete from Library")).to_be_disabled()
        page.once("dialog",lambda dialog: dialog.accept())
        manager.get_by_role("button",name="Remove from class").last.click()
        expect(page.get_by_text("geometry-preview.png removed from Library attachment destination",exact=False)).to_be_visible(timeout=20000)
        self.assertEqual(require("GET",f"/api/classes/{dest_id}/resources/",200),[])
        self.assertEqual(require("GET",f"/api/resources/{rid}/",200)["name"],"Revised geometry sketch")

        page.once("dialog",lambda dialog: dialog.accept())
        manager.get_by_role("button",name="Remove from class").first.click()
        expect(manager.get_by_role("button",name="Remove from class")).to_have_count(0,timeout=20000)
        expect(page.get_by_text("geometry-preview.png removed from Class resources preview QA",exact=False)).to_be_visible(timeout=20000)
        self.assertEqual(require("GET",f"/api/classes/{cid}/resources/",200),[])
        delete=manager.get_by_role("button",name="Delete from Library")
        expect(delete).to_be_enabled()
        page.once("dialog",lambda dialog: dialog.accept())
        delete.click()
        expect(page.get_by_text("geometry-preview.png removed from My Library.",exact=False)).to_be_visible(timeout=20000)
        self.assertFalse(any(row["id"] == asset["data"]["id"]
                             for row in require("GET","/api/library/assets/",200)))
        self.assertLessEqual(
            page.evaluate("document.documentElement.scrollWidth - window.innerWidth"),2,
            "Library management must not create mobile horizontal overflow",
        )


if __name__ == "__main__":
    unittest.main(verbosity=2)
