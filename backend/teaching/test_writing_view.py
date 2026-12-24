from django.core.exceptions import ValidationError
from django.test import SimpleTestCase
from .writing_view import valid_writing_view, validate_writing_views


class WritingViewValidationTests(SimpleTestCase):
    def setUp(self):
        self.geometry = {"version": 1, "stageAspect": 16/9, "pageAspect": 0.75,
                         "pageWidthFraction": 0.4219, "frameLeft": 0, "frameTop": 0,
                         "frameWidth": 1, "frameHeight": 1, "zoom": 2.5,
                         "panX": -0.12, "panY": 0.085}

    def test_valid_metadata_and_legacy_ink(self):
        self.assertTrue(valid_writing_view(self.geometry))
        validate_writing_views([{"space": "workspace-v2", "captureGeometry": self.geometry},
                                {"space": "workspace-v2"}], material=True)

    def test_board_width_geometry_supports_deeper_zoom_and_pan(self):
        self.assertTrue(valid_writing_view({**self.geometry, "zoom": 3.2, "panY": 1.1}))

    def test_invalid_metadata_and_whiteboards(self):
        for value in (float("nan"), True, "2.5", 4, -1, 10**1000):
            with self.subTest(value=str(value)[:20]):
                with self.assertRaises(ValidationError):
                    validate_writing_views([{"space": "workspace-v2", "captureGeometry": {
                        **self.geometry, "zoom": value}}], material=True)
        with self.assertRaises(ValidationError):
            validate_writing_views([{"space": "workspace-v2", "captureGeometry": self.geometry}], material=False)
        with self.assertRaises(ValidationError):
            validate_writing_views([{"space": "workspace-v1", "captureGeometry": self.geometry}], material=True)
        self.assertFalse(valid_writing_view({**self.geometry, "url": "not allowed"}))
