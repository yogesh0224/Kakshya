from django.core.exceptions import ValidationError
from django.test import SimpleTestCase
from .viewport_history import (
    MAX_VIEWPORT_EVENTS, merged_viewport_snapshots, validate_viewport_snapshots,
)


class ViewportHistoryTests(SimpleTestCase):
    def setUp(self):
        geometry = {"version": 1, "stageAspect": 16/9, "pageAspect": 0.75,
                    "pageWidthFraction": 0.4219, "frameLeft": 0, "frameTop": 0,
                    "frameWidth": 1, "frameHeight": 1, "zoom": 2.5,
                    "panX": -0.12, "panY": 0.085}
        self.first = {"geometry": geometry, "strokes": [], "atSeconds": 3}
        self.second = {"geometry": {**geometry, "zoom": 1}, "strokes": [], "atSeconds": 8}

    def test_append_only_and_retry(self):
        self.assertEqual(merged_viewport_snapshots(None, [self.first]), [self.first])
        self.assertEqual(merged_viewport_snapshots([self.first], [self.first, self.second]),
                         [self.first, self.second])
        self.assertEqual(merged_viewport_snapshots([self.first, self.second], [self.first]),
                         [self.first, self.second])
        with self.assertRaises(ValidationError):
            merged_viewport_snapshots([self.first], [{**self.first, "atSeconds": 4}])

    def test_invalid_checkpoints_rejected(self):
        for value in ([self.second, self.first], [{**self.first, "atSeconds": True}],
                      [{**self.first, "geometry": {}}], [self.first] * (MAX_VIEWPORT_EVENTS + 1)):
            with self.subTest(value=len(value)):
                with self.assertRaises(ValidationError):
                    validate_viewport_snapshots(value)
        with self.assertRaises(ValidationError):
            validate_viewport_snapshots([self.first], material=False)
