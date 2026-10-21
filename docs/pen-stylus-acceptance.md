# Pen and stylus reliability — Vision #74 / #80

## This slice: no ghost marks from cancelled pen/touch input
The teaching annotation layer now rejects non-primary contacts (e.g., a second finger alongside the active pen) and stylus barrel/right-click pointerdown for both drawing and erasing. A browser `pointercancel` or unexpected loss of pointer capture discards the unfinished preview instead of committing it into Django autosave and the next Class Memory snapshot. A genuine primary `pointerup` still commits completed pen/highlighter strokes, including short taps and existing curved/replayed geometry.

Existing ink samples, rendering and saved lessons have **not** been migrated or reformatted. The accepted shared quadratic path between teaching and Class Memory stays unchanged.

## Automated regression
`npm run check` tests pen/mouse/touch primary input, non-primary palm, barrel/right-click input, cancel/lost capture and successful pointerup handling. Existing frontend and full Django/Chromium tests also run in CI.

## Mandatory real-device checks before closing the Vision issues
- On a Windows touch display, move one finger while touching with a second; the second must not erase or create a stroke.
- On an active-pen/stylus, write slowly and quickly; test barrel button and palm resting. A cancelled partial preview must disappear rather than become a permanent mark.
- Write several paragraphs, erase/undo/redo, change page or board, refresh while online and while temporarily disconnected, end the session and compare saved Class Memory with the teaching desk.
- Check laptop at 100%/200% zoom and projector/extended display. Test drawing-point alignment, performance after dozens of strokes, highlighter size/color and PDF/PPTX overlays.
- Test accidental window focus loss or pointer capture loss while writing; successful pointerup must still persist.
- Measure perceived latency on a budget classroom laptop; browser/unit tests are not proof of pen hardware performance.

Do **not** close #80 or #74 until the owner performs the required physical device and full classroom session checks.
