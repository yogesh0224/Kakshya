"""Validate the optional numeric writing-view metadata; legacy ink is unchanged."""
import math
from django.core.exceptions import ValidationError

KEYS = {"version", "stageAspect", "pageAspect", "pageWidthFraction", "frameLeft",
        "frameTop", "frameWidth", "frameHeight", "zoom", "panX", "panY"}


def number(value, low, high):
    return type(value) in (int, float) and low <= value <= high and math.isfinite(value)


def valid_writing_view(g):
    if not isinstance(g, dict) or set(g) != KEYS or type(g["version"]) is not int or g["version"] != 1:
        return False
    ranges = {"stageAspect": (0.1, 10), "pageAspect": (0.05, 20),
              "pageWidthFraction": (0.01, 1), "frameLeft": (0, 0.5),
              "frameTop": (0, 0.5), "frameWidth": (0.05, 1),
              "frameHeight": (0.05, 1), "zoom": (0.74, 2.51),
              "panX": (-0.33, 0.33), "panY": (-0.33, 0.33)}
    if not all(number(g[key], *bounds) for key, bounds in ranges.items()):
        return False
    return (abs(g["frameLeft"] * 2 + g["frameWidth"] - 1) < 0.005
            and abs(g["frameTop"] * 2 + g["frameHeight"] - 1) < 0.005
            and abs(g["stageAspect"] * g["frameWidth"] / g["frameHeight"] - 16 / 9) < 0.03)


def validate_writing_views(strokes, *, material):
    for stroke in strokes:
        if isinstance(stroke, dict) and "captureGeometry" in stroke:
            if not material or stroke.get("space") != "workspace-v2" or not valid_writing_view(stroke["captureGeometry"]):
                raise ValidationError("Invalid recorded writing viewport.")
