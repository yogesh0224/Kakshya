from unittest import TestCase
from xml.etree import ElementTree as ET
from classrooms.previews import _text_element

class PptxRichTextTests(TestCase):
    def test_mixed_rich_runs_breaks_and_paragraphs(self):
        shape = ET.fromstring(
            '<p:sp xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" '
            'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">'
            '<p:txBody><a:p><a:pPr algn="ctr"/>'
            '<a:r><a:rPr sz="2800" b="1"><a:solidFill><a:srgbClr val="AABBCC"/></a:solidFill></a:rPr><a:t>Bold</a:t></a:r>'
            '<a:r><a:rPr sz="1200" i="1"/><a:t> smaller</a:t></a:r>'
            '<a:br/><a:r><a:t>new line</a:t></a:r></a:p>'
            '<a:p><a:pPr algn="r"/><a:r><a:rPr b="0"/><a:t>Second</a:t></a:r></a:p>'
            '</p:txBody></p:sp>'
        )
        item = _text_element(shape, {"x": 0, "y": 0, "width": 200, "height": 100})
        one, two = item["paragraphs"]
        self.assertEqual(one["align"], "center")
        self.assertEqual(two["align"], "right")
        self.assertEqual(one["runs"][0], {"text": "Bold", "fontSize": 28.0, "bold": True, "color": "#AABBCC"})
        self.assertEqual(one["runs"][1], {"text": " smaller", "fontSize": 12.0, "italic": True})
        self.assertEqual(one["runs"][2], {"text": chr(10)})
        self.assertEqual(two["runs"][0]["bold"], False)
        self.assertIn("Second", item["text"])

    def test_legacy_fallback_with_no_run_styles(self):
        shape = ET.fromstring(
            '<p:sp xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" '
            'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">'
            '<p:txBody><a:p><a:r><a:t>Unstyled</a:t></a:r></a:p></p:txBody></p:sp>'
        )
        item = _text_element(shape, {"x": 0, "y": 0, "width": 1, "height": 1})
        self.assertEqual(item["text"], "Unstyled")
        self.assertEqual(item["paragraphs"], [{"align": "left", "runs": [{"text": "Unstyled"}]}])
