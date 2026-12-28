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

    def test_public_sample_lesson_reopens_ink_in_class_notebook(self):
        page = self.new_page(1280)
        page.emulate_media(reduced_motion="reduce")
        page.goto(BASE, wait_until="domcontentloaded")
        canvas = page.locator(".public-landing .board-canvas")
        expect(canvas).to_be_visible(timeout=20000)
        box = canvas.bounding_box()
        page.mouse.move(box["x"] + 240, box["y"] + 140)
        page.mouse.down()
        page.mouse.move(box["x"] + 310, box["y"] + 180, steps=8)
        page.mouse.up()
        path = canvas.locator(".marks path")
        expect(path).to_have_count(1)
        ink = path.get_attribute("d")
        page.get_by_role("button", name="Undo", exact=True).click()
        expect(path).to_have_count(0)
        page.get_by_role("button", name="Redo", exact=True).click()
        page.get_by_role("button", name="Finish example").click()
        reader = page.get_by_role("dialog", name="Heights and distances")
        expect(reader.locator(".marks path")).to_have_attribute("d", ink)
        reader.get_by_role("button", name="All lessons").click()
        page.get_by_role("searchbox").fill("heights")
        expect(page.locator(".notebook-lesson")).to_have_count(1)
        page.get_by_role("button", name="Heights and distances").click()
        expect(reader.locator(".marks path")).to_have_attribute("d", ink)
        page.keyboard.press("Escape")
        expect(reader).not_to_be_visible()
        page.reload()
        expect(canvas).to_be_visible()
        expect(path).to_have_count(0)


if __name__ == "__main__":
    unittest.main()
