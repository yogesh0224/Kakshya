"""Public board-to-notebook interaction, without an account or any class records."""
import os
import unittest

from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get("KAKSHYA_BASE_URL", "http://127.0.0.1:5173")


class PublicLessonBrowserTest(unittest.TestCase):
    def new_page(self, width):
        playwright = sync_playwright().start()
        self.addCleanup(playwright.stop)
        browser = playwright.chromium.launch(headless=True)
        self.addCleanup(browser.close)
        return browser.new_page(viewport={"width": width, "height": 850})

    def test_header_aligns_and_class_code_opens_on_demand(self):
        page = self.new_page(1280)
        page.emulate_media(reduced_motion="reduce")
        page.goto(BASE, wait_until="domcontentloaded")
        items = page.locator("#top .desktop-links > *")
        centers = []
        for index in range(items.count()):
            rect = items.nth(index).bounding_box()
            centers.append(rect["y"] + rect["height"] / 2)
        self.assertLessEqual(max(centers) - min(centers), 1)
        join = page.get_by_role("button", name="Join class", exact=True)
        expect(page.locator("#landing-join-panel")).to_have_count(0)
        join.click()
        code = page.get_by_label("Class code")
        expect(code).to_be_visible()
        expect(code).to_be_focused()
        code.fill("bad#code")
        page.get_by_role("button", name="Join", exact=True).click()
        expect(page.get_by_role("alert").filter(has_text="Check the class code")).to_be_visible()
        page.keyboard.press("Escape")
        expect(page.locator("#landing-join-panel")).to_have_count(0)
        expect(join).to_be_focused()
        page.set_viewport_size({"width": 320, "height": 720})
        self.assertTrue(page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"))
        expect(join).to_be_visible()
        join.click()
        expect(code).to_be_visible()

    def test_desktop_first_view_contains_complete_lesson_demo(self):
        page = self.new_page(1440)
        page.emulate_media(reduced_motion="reduce")
        for width, height in ((1920, 900), (1440, 720), (1280, 600)):
            with self.subTest(width=width, height=height):
                page.set_viewport_size({"width": width, "height": height})
                page.goto(BASE, wait_until="domcontentloaded")
                expect(page.locator(".teaching-hero .board-canvas")).to_be_visible(timeout=20000)
                for stage in ("Present slides", "Use a whiteboard", "Review class notes"):
                    page.get_by_role("button", name=stage, exact=True).click()
                    page.evaluate("window.scrollTo(0,0)")
                    for selector in (".hero-content h1", ".demo .monitor", ".demo .phone", ".demo .start"):
                        box = page.locator(selector).bounding_box()
                        self.assertGreaterEqual(box["y"], -1, selector)
                        self.assertLessEqual(box["y"] + box["height"], height + 2, selector)
                    self.assertTrue(page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"))

    def test_public_sample_lesson_reopens_ink_in_class_notebook(self):
        page = self.new_page(1280)
        page.emulate_media(reduced_motion="reduce")
        page.goto(BASE, wait_until="domcontentloaded")
        canvas = page.locator(".teaching-hero .board-canvas")
        expect(canvas).to_be_visible(timeout=20000)
        box = canvas.bounding_box()
        page.mouse.move(box["x"] + box["width"] * .35, box["y"] + box["height"] * .35)
        page.mouse.down()
        page.mouse.move(box["x"] + box["width"] * .46, box["y"] + box["height"] * .5, steps=8)
        page.mouse.up()
        path = canvas.locator(".marks path")
        expect(path).to_have_count(1)
        ink = path.get_attribute("d")
        page.get_by_role("button", name="Undo", exact=True).click()
        expect(path).to_have_count(0)
        page.get_by_role("button", name="Redo", exact=True).click()
        page.get_by_role("button", name="Finish", exact=True).click()
        expect(page.locator(".teaching-hero .notes .marks path")).to_have_attribute("d", ink)
        page.locator("#notebook").get_by_role("button", name="Binary search").click()
        reader = page.get_by_role("dialog", name="Binary search")
        expect(reader.locator(".marks path")).to_have_attribute("d", ink)
        reader.get_by_role("button", name="All lessons").click()
        page.get_by_role("searchbox").fill("binary")
        expect(page.locator(".notebook-lesson")).to_have_count(1)
        page.get_by_role("button", name="Binary search").click()
        expect(reader.locator(".marks path")).to_have_attribute("d", ink)
        page.keyboard.press("Escape")
        expect(reader).not_to_be_visible()
        page.reload()
        expect(canvas).to_be_visible()
        expect(path).to_have_count(0)


if __name__ == "__main__":
    unittest.main()
