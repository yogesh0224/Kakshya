"""Isolated real-browser check of timetable card CSS, independent of a database.

Uses CSS from the repository rather than duplicating rules in the test.
This verifies container-query geometry only: it does not test the signed-in
coordinator flow, actual Save action, or backend data.
"""
import os
import unittest
from pathlib import Path

from playwright.sync_api import sync_playwright


STYLE_FILE = Path(__file__).resolve().parents[1] / "src" / "index.css"


def test_document():
    stylesheet = STYLE_FILE.read_text(encoding="utf-8")
    marker = "/* Timetable fields respond to the card"
    if marker not in stylesheet:
        raise AssertionError("Timetable container-query CSS is missing")
    relevant_css = stylesheet[stylesheet.index(marker):]
    fields = "".join(
        '<label>{name}<input value="{value}" aria-label="{name}"></label>'.format(
            name=name, value=value,
        )
        for name, value in (
            ("From", "08:00 AM"), ("To", "08:45 AM"),
            ("Subject", "Management"), ("Teacher", "Raygon Bista"),
        )
    )
    cards = "".join(
        '<article class="timetable-lesson-card">'
        '<div class="timetable-lesson-fields">' + fields + "</div></article>"
        for _ in range(8)
    )
    # A minimal static layout fixture, not a substitute for real app rendering.
    return """<!doctype html><html><head><style>
    * { box-sizing: border-box; }
    body { margin: 0; padding: 24px; }
    .timetable-lesson-card { width: var(--card-width); padding: 12px;
      border: 1px solid #e4ebf4; margin-bottom: 12px; }
    .timetable-lesson-fields { display: grid; gap: 12px; }
    label { display: block; min-width: 0; font-size: 12px; }
    input { display: block; width: 100%; min-width: 0; height: 40px;
      padding: 8px; border: 1px solid #d9e3f0; }
    footer { width: var(--card-width); min-height: 60px; border: 1px solid #e4ebf4;
      padding: 12px; background: white; }
    """ + relevant_css + "</style></head><body><main>" + cards + (
        '</main><footer role="contentinfo">Save timetable</footer></body></html>'
    )


class TimetableLayoutBrowserRegression(unittest.TestCase):
    def test_card_queries_and_footer_geometry(self):
        # Browser CI installs Chromium and Firefox. On a workstation select
        # a single engine with KAKSHYA_LAYOUT_BROWSERS=chromium.
        engines = [name.strip() for name in os.environ.get(
            "KAKSHYA_LAYOUT_BROWSERS", "chromium,firefox"
        ).split(",") if name.strip()]
        with sync_playwright() as pw:
            for engine in engines:
                with self.subTest(browser=engine):
                    browser_type = getattr(pw, engine)
                    launch_options = {}
                    if engine == "chromium" and os.environ.get("KAKSHYA_CHROMIUM_PATH"):
                        launch_options["executable_path"] = os.environ["KAKSHYA_CHROMIUM_PATH"]
                        launch_options["args"] = ["--no-sandbox"]
                    browser = browser_type.launch(headless=True, **launch_options)
                    try:
                        page = browser.new_page(viewport={"width": 1400, "height": 900},
                                                device_scale_factor=1)
                        page.set_content(test_document())
                        for width, columns in ((480, 1), (700, 2), (940, 4)):
                            with self.subTest(browser=engine, card_width=width):
                                page.locator("main").evaluate(
                                    '(el, w) => el.style.setProperty("--card-width", w+"px")',
                                    width,
                                )
                                page.locator("footer").evaluate(
                                    '(el, w) => el.style.setProperty("--card-width", w+"px")',
                                    width,
                                )
                                geometry = page.evaluate("""() => {
                                  const card = document.querySelector('article');
                                  const grid = card.querySelector('.timetable-lesson-fields');
                                  const inputs = [...grid.querySelectorAll('input')];
                                  const renderedColumns = getComputedStyle(grid).gridTemplateColumns;
                                  const cardRect = card.getBoundingClientRect();
                                  const boxes = inputs.map(input => input.getBoundingClientRect());
                                  const lastCard = [...document.querySelectorAll('article')].at(-1)
                                      .getBoundingClientRect();
                                  const footer = document.querySelector('footer')
                                      .getBoundingClientRect();
                                  return {
                                    columnCount: renderedColumns.split(/\\s+/).length,
                                    minimumInputWidth: Math.min(...boxes.map(box => box.width)),
                                    clipped: boxes.some(box => box.left < cardRect.left - 1 ||
                                      box.right > cardRect.right + 1),
                                    saveOverlaps: footer.top < lastCard.bottom - 1,
                                  };
                                }""")
                                self.assertEqual(geometry["columnCount"], columns, geometry)
                                self.assertGreaterEqual(geometry["minimumInputWidth"], 180, geometry)
                                self.assertFalse(geometry["clipped"], geometry)
                                self.assertFalse(geometry["saveOverlaps"], geometry)
                    finally:
                        browser.close()
