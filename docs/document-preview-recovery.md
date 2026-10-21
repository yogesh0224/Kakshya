# Live teaching document-preview recovery (#74)

## What changed
When Django's per-resource preview request fails for a PDF, PowerPoint, image or reference link, the in-person teaching document area shows an explicit error and a **Retry document preview** control. Retrying makes a new authorized Django request, bypassing the in-memory cached preview. If recovery succeeds, the resource appears in the same teaching desk without discarding the teacher's current lesson, Class Memory or unsaved annotation queue.

This is a failure-state improvement. It does not infer that an embedded PDF frame actually rendered, does not switch to offline fallback automatically, and does not change access controls or the saved resource file.

## Automated real browser check
A real Django teacher creates a classroom and shares a reference resource, then starts an in-person teaching session. Chromium intercepts only the first authenticated document-preview response with HTTP 503, verifies that the server's error is displayed and the retry control is visible, clicks it and verifies that a second fetch recovers the real server-backed document reference. The broader teaching, memory, admin and performance regressions run as before.

## Manual acceptance
- Try a real 50–100-page PDF and a complex PPTX. Test interruption/recovery during page switching, Wi-Fi loss, slow re-connect and class duration.
- Verify both PDF frames and PPTX slides at 390, 768 and 1440px, browser zoom 200%, projector/fullscreen and writing overlay alignment.
- Confirm no private resource becomes accessible to unauthorized students during retry; removed assets produce a truthful error until access is restored.
- Check the lesson's real server autosave, undo/redo and Class Memory after a transient preview failure and recovery.

The broad Vision #74 issue remains open pending actual classroom hardware/performance acceptance.
