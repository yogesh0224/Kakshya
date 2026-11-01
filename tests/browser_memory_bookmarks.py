"""Teacher-only moment bookmarks are durable without modifying lesson history."""
import os
import re
import unittest

from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get("KAKSHYA_BASE_URL", "http://127.0.0.1:5173")
PASSWORD = os.environ.get("KAKSHYA_BROWSER_TEST_PASSWORD", "Correct-Horse-71!")


class TeacherBookmarksBrowserAcceptance(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch(headless=True)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()

    def page(self, width):
        context=self.browser.new_context(viewport={"width":width,"height":850})
        self.addCleanup(context.close)
        return context.new_page()

    def sign_in(self, page, identity):
        page.goto(BASE+"/auth/login")
        page.locator('input[autocomplete="username"]').fill(identity)
        page.locator('input[autocomplete="current-password"]').fill(PASSWORD)
        page.locator('button[type="submit"]').click()
        page.wait_for_url(re.compile(r"/app(?:$|[?#])"),timeout=20000)

    def api(self, page, method, path, payload=None):
        return page.evaluate(
            """async ({method,path,payload}) => {
              const headers={Accept:'application/json'};
              if(method!=='GET') {
                const csrf=await fetch('/api/auth/csrf/',{credentials:'include'});
                if(!csrf.ok) throw Error('CSRF missing');
                headers['X-CSRFToken']=(await csrf.json()).csrfToken;
              }
              if(payload!==null) headers['Content-Type']='application/json';
              const res=await fetch(path,{method,credentials:'include',headers,
                 ...(payload===null?{}:{body:JSON.stringify(payload)})});
              let data=null;try{data=await res.json()}catch{}
              return {status:res.status,data};
            }""",{"method":method,"path":path,"payload":payload})

    def require(self, page, method, path, status, payload=None):
        result=self.api(page,method,path,payload)
        self.assertEqual(result["status"],status,f"{method} {path}: {result}")
        return result["data"]

    def test_01_saved_teacher_topic_marker_persists_and_is_private(self):
        teacher=self.page(1440)
        learner=self.page(390)
        self.sign_in(teacher,"ci-teacher@example.test")
        self.sign_in(learner,"ci-learner@example.test")
        cls=self.require(teacher,"POST","/api/classes/",201,{
            "name":"Teacher authored topic markers","subject":"Arithmetic",
        })
        cid=cls["id"]
        room=f"/api/classes/{cid}/"
        self.require(teacher,"POST",room+"memberships/",201,{
            "email":"ci-learner@example.test","role":"student",
        })
        first=self.require(teacher,"POST",room+"resources/",201,{
            "name":"Number line","kind":"link","source_url":"https://example.com/one",
            "visibility":"class-visible",
        })
        second=self.require(teacher,"POST",room+"resources/",201,{
            "name":"Fractions","kind":"link","source_url":"https://example.com/two",
            "visibility":"class-visible",
        })
        session=self.require(teacher,"POST",room+"teaching-sessions/",201,{
            "mode":"classroom",
        })
        stage=f"/api/teaching-sessions/{session['id']}/"
        for index, item in enumerate((first,second)):
            self.require(teacher,"POST",stage+"moments/",201,{
                "kind":"resource","resource_id":item["id"],"resource_position":1,
                "client_key":f"bookmark-{index}",
            })
        memory=self.require(teacher,"POST",stage+"end/",201,{
            "title":"Teaching fractions",
        })
        mid=memory["id"]
        original=self.require(teacher,"GET",f"/api/memories/{mid}/",200)["snapshot"]
        teacher.goto(BASE+f"/classes/{cid}/memory/{mid}")
        region=teacher.get_by_role("region",name="Teacher moment bookmarks")
        expect(region).to_be_visible(timeout=20000)
        # Timeline needs teacher actions before a potentially lengthy list,
        # while Showcase keeps the saved content ahead of optional controls.
        teacher.get_by_role("button",name="Timeline").click()
        expect(teacher.locator('[data-memory-index="0"]')).to_be_visible()
        self.assertTrue(teacher.evaluate("""() => {
            const actions=document.querySelector('[aria-label="Optional lesson actions"]');
            const moment=document.querySelector('[data-memory-index="0"]');
            return Boolean(actions && moment &&
                (actions.compareDocumentPosition(moment) & Node.DOCUMENT_POSITION_FOLLOWING));
        }"""))
        teacher.get_by_role("button",name="Showcase").click()
        expect(teacher.get_by_role("region",name="Saved teaching content")).to_be_visible()
        self.assertTrue(teacher.evaluate("""() => {
            const actions=document.querySelector('[aria-label="Optional lesson actions"]');
            const content=document.querySelector('[aria-label="Saved teaching content"]');
            return Boolean(actions && content &&
                (content.compareDocumentPosition(actions) & Node.DOCUMENT_POSITION_FOLLOWING));
        }"""))
        region.locator("summary").click()
        chips=teacher.get_by_role("group",name="Teaching moments in chronological order")
        chips.locator('button[data-moment-index="1"]').click()
        region.get_by_role("textbox",name="Bookmark topic").fill("Fractions need a second look")
        region.get_by_role("button",name="Save bookmark for moment 2").click()
        saved=region.get_by_role("button",name="Fractions need a second look · moment 2")
        expect(saved).to_be_visible(timeout=20000)
        self.assertEqual(self.api(learner,"GET",
            f"/api/memories/{mid}/bookmarks/")["status"],403)
        teacher.reload()
        region.locator("summary").click()
        expect(saved).to_be_visible(timeout=20000)
        chips.locator('button[data-moment-index="0"]').click()
        saved.click()
        self.assertEqual(chips.locator('button[data-moment-index="1"]')
                         .get_attribute("aria-current"),"step")
        self.assertEqual(self.require(teacher,"GET",f"/api/memories/{mid}/",200)
                         ["snapshot"],original)
        region.get_by_role("button",name="Remove bookmark Fractions need a second look").click()
        expect(saved).to_have_count(0,timeout=20000)
        self.assertEqual(self.require(teacher,"GET",
            f"/api/memories/{mid}/bookmarks/",200),[])


    def test_02_pending_bookmark_save_does_not_cross_memory_navigation(self):
        """A delayed write for lesson A must never alter lesson B's rendered bookmarks."""
        teacher=self.page(1440)
        self.sign_in(teacher,"ci-teacher@example.test")
        cls=self.require(teacher,"POST","/api/classes/",201,{
            "name":"Bookmark navigation race","subject":"Geography",
        })
        cid=cls["id"]
        room=f"/api/classes/{cid}/"
        resource=self.require(teacher,"POST",room+"resources/",201,{
            "name":"Classroom map","kind":"link","source_url":"https://example.com/map",
            "visibility":"class-visible",
        })
        memories=[]
        for number in (1,2):
            session=self.require(teacher,"POST",room+"teaching-sessions/",201,{
                "mode":"classroom",
            })
            stage=f"/api/teaching-sessions/{session['id']}/"
            self.require(teacher,"POST",stage+"moments/",201,{
                "kind":"resource","resource_id":resource["id"],"resource_position":1,
                "client_key":f"navigation-moment-{number}",
            })
            memory=self.require(teacher,"POST",stage+"end/",201,{
                "title":f"Navigation lesson {number}",
            })
            memories.append(memory["id"])
        first,second=memories

        teacher.goto(BASE+f"/classes/{cid}/memory/{first}")
        region=teacher.get_by_role("region",name="Teacher moment bookmarks")
        expect(region).to_be_visible(timeout=20000)
        region.locator("summary").click()

        # Intercept only the first lesson's POST in the real page, delaying its
        # network response while preserving the underlying authenticated fetch.
        teacher.evaluate("""(path) => {
          const actualFetch=window.fetch.bind(window);
          window.__releaseDelayedBookmark=null;
          window.__bookmarkSaveReleased=false;
          window.fetch=(url,options) => {
            if(String(url).includes(path) && options?.method==='POST') {
              return new Promise((resolve,reject) => {
                window.__releaseDelayedBookmark=() => {
                  actualFetch(url,options).then((response) => {
                    window.__bookmarkSaveReleased=true;
                    resolve(response);
                  },reject);
                };
              });
            }
            return actualFetch(url,options);
          };
        }""",f"/api/memories/{first}/bookmarks/")

        region.get_by_role("textbox",name="Bookmark topic").fill("Delayed first topic")
        region.get_by_role("button",name="Save bookmark for moment 1").click()
        teacher.wait_for_function("typeof window.__releaseDelayedBookmark === 'function'")

        # Navigate via React Router without a browser reload so component
        # state survives; a full page.goto would incorrectly hide this bug.
        teacher.evaluate("""(url) => {
          history.pushState({},'',url);
          window.dispatchEvent(new PopStateEvent('popstate'));
        }""",f"/classes/{cid}/memory/{second}")
        expect(teacher.get_by_text("Navigation lesson 2").first).to_be_visible(timeout=20000)
        expect(region).to_be_visible(timeout=20000)
        # Optional bookmark editor is collapsed on the new memory route.
        # Explicitly expand it; the draft must still be empty for B.
        region.locator("summary").click()
        box=region.get_by_role("textbox",name="Bookmark topic")
        expect(box).to_have_value("")
        box.fill("Second lesson topic")
        region.get_by_role("button",name="Save bookmark for moment 1").click()
        expect(region.get_by_role("button",name="Second lesson topic · moment 1")
               ).to_be_visible(timeout=20000)

        # A's late success must not append its bookmark or reset B's state.
        teacher.evaluate("window.__releaseDelayedBookmark()")
        teacher.wait_for_function("window.__bookmarkSaveReleased === true")
        self.assertEqual(
            self.require(teacher,"GET",f"/api/memories/{first}/bookmarks/",200)[0]["label"],
            "Delayed first topic",
        )
        expect(region.get_by_role("button",name="Delayed first topic · moment 1")
               ).to_have_count(0,timeout=5000)
        self.assertEqual(
            [x["label"] for x in self.require(
                teacher,"GET",f"/api/memories/{second}/bookmarks/",200)],
            ["Second lesson topic"],
        )
