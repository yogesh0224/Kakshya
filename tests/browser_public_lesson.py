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
        hero = page.locator("#lesson")
        canvas = hero.locator(".board-canvas")
        expect(canvas).to_be_visible(timeout=20000)
        box = canvas.bounding_box()
        page.mouse.move(box["x"] + 240, box["y"] + 140)
        page.mouse.down()
        page.mouse.move(box["x"] + 310, box["y"] + 180, steps=8)
        page.mouse.up()
        path = canvas.locator(".marks path")
        expect(path).to_have_count(1)
        ink = path.get_attribute("d")
        hero.get_by_role("button", name="Undo", exact=True).click()
        expect(path).to_have_count(0)
        hero.get_by_role("button", name="Redo", exact=True).click()
        hero.get_by_role("button", name="Finish", exact=True).click()
        expect(hero.locator(".notes .marks path")).to_have_attribute("d", ink)
        notebook = page.locator("#notebook")
        notebook.get_by_role("searchbox").fill("binary")
        expect(notebook.locator(".notebook-lesson")).to_have_count(1)
        notebook.locator(".notebook-lesson").click()
        notebook.get_by_role("button", name="Expand lesson").click()
        reader = page.get_by_role("dialog", name="Binary search")
        expect(reader.locator(".marks path")).to_have_attribute("d", ink)
        page.keyboard.press("Escape")
        expect(reader).not_to_be_visible()
        page.reload()
        expect(canvas).to_be_visible()
        expect(path).to_have_count(0)


    def test_mobile_sections_and_board_controls(self):
        page = self.new_page(320)
        page.emulate_media(reduced_motion="reduce")
        page.goto(BASE, wait_until="domcontentloaded")
        hero = page.locator("#lesson")
        expect(hero.locator(".board-canvas")).to_be_visible(timeout=20000)
        choices = hero.locator(".choices")
        for label in ["Whiteboard", "Class Notebook", "Slides"]:
            choices.get_by_role("button", name=label, exact=True).click()
            expect(choices.locator('[aria-pressed="true"]')).to_have_count(1)
            expect(choices.locator('button:not(.selected) i[style*="scaleX"]')).to_have_count(0)
        for name, anchor in [("For students", "notebook"), ("Institutions", "schools")]:
            page.locator("#top .menu").click()
            page.locator("#top").get_by_role("link", name=name, exact=True).click()
            expect(page.locator("#" + anchor)).to_be_in_viewport()
        board = page.locator("#schools")
        board.get_by_role("button", name="Anita Rai").click()
        board.get_by_role("button", name="Start teaching").click()
        board.get_by_role("button", name="Enter presentation focus").click()
        page.keyboard.press("Escape")
        expect(board.get_by_role("button", name="Enter presentation focus")).to_be_focused()
        self.assertEqual(page.evaluate("document.documentElement.scrollWidth"), 320)
        footer = page.locator(".landing-footer")
        footer.get_by_role("button", name="Back to top").click()
        expect(page.locator("#top .brand")).to_be_focused()
        footer.get_by_role("textbox", name="Class code").fill("ab-123")
        footer.get_by_role("button", name="Join class").click()
        page.wait_for_url("**/join/AB123")


if __name__ == "__main__":
    unittest.main()
