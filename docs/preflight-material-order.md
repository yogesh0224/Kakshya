# Editable teaching-material order before starting a reused lesson (#76)

## Behavior
The Prepare Lesson screen now shows a **Teaching material order** section when two or more authorized resources are selected. Its numbered material list has keyboard-accessible Move earlier/later buttons. The selected order governs which resources the teaching desk opens first and how they are presented in the new session. Teachers can still add/remove selections; newly selected resources append to the end.

A reused Class Memory suggests the **first-seen resource order from the saved trace**, not the filesystem's resource list order. Editing this plan happens in local preflight state only; the original Class Memory and past annotations remain immutable. Unavailable/unauthorized source materials are excluded by the existing server revalidation, rather than being silently reused. The order controls the prepared material list, **not a replay of past teacher annotations or page actions**.

## Automated verification
- Node integrity tests verify ordered, deduplicated resource IDs, moving one selected resource, boundary/invalid operations and immutable inputs.
- Real Django/PostgreSQL + Chromium test creates two reference resources, teaches them in reverse creation order, ends the session, opens Teach Again, verifies selected order, moves a resource up, and ensures the old stored lesson trace remains unchanged.
- Existing multi-account, Class Memory, staff and slow-network browser regressions still run.

## Local acceptance still needed
- Repeat with mixed slides, PDFs, links and whiteboard; check that switching materials in the live desk follows the prepared list and never imports old writing.
- Check deleted/renamed/private items, empty selection, tablet and narrow viewport, keyboard tab order and 200% browser zoom.
- Verify two separate classes and back-to-back sessions, especially when material permissions change between saving a lesson and reusing it.

This is a focused Vision #76 improvement, not completion of all long-classroom/hardware acceptance.
