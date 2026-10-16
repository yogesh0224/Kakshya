# In-person Classroom keyboard controls

Draft feature stacked on PR #70 (focused teaching layout) and PR #69 (in-person
release gate). The goal is fewer mouse clicks during a physical lesson without
changing lesson storage or requiring any real-time audio.

## Controls

| Key | Action |
| --- | --- |
| Left / Right arrow; PageUp / PageDown | Previous / next PDF/PPTX page or whiteboard sheet |
| 1 | Pointer |
| 2 | Pan canvas (only while presenting a resource) |
| 3 | Pen |
| 4 | Highlighter |
| 5 | Eraser |
| P | Presentation |
| B | Whiteboard |
| M | Open/close Materials |
| F | Reset presentation zoom |
| Ctrl/Cmd + Z | Undo the last editable annotation |
| Ctrl/Cmd + Shift + Z | Redo the last editable annotation |
| ? | Open the visible shortcuts guide |
| Escape | Close the shortcuts guide |

### Safeguards

- Only in the **In classroom** teaching route/mode.
- Ignore typing and caret navigation in inputs, textarea, select, editable
  content, comboboxes and other dialogs.
- Leave browser commands alone other than classroom annotation undo/redo.
- Disable shortcuts while an End class or Add resource dialog is open.
- While the shortcuts guide is open, only Escape closes it.
- The full-image reading view does not intercept arrow keys or drawing-tool
  shortcuts, preserving scroll behavior.
- Undo/redo use the same existing functions as the annotation toolbar.
  Changes still pass through existing autosave and Class Memory paths.
- End class and destructive clear operations deliberately have **no**
  keyboard shortcut.

### Manual acceptance

1. Start an in-person session with a PPTX of at least 3 slides.
2. Navigate with arrow keys and PageDown/PageUp. Confirm page counter and
   presentation match; switch to the whiteboard and navigate sheets.
3. Press 3 to draw, use Ctrl+Z and Ctrl+Shift+Z to undo and redo.
   Then use 4 to highlight, 5 to erase and 1 for pointer.
4. Open materials with M; switch between present/board using P/B.
5. Open help with ?, close with Escape and verify controls do not change
   while it is open.
6. Open Add resource / End class dialogs; verify classroom shortcuts do not
   trigger through these dialogs.
7. Put focus in a text field (where available), type `p`/`b` and use arrow
   keys. Ensure the classroom does not change.
8. Verify browser Ctrl+R, Ctrl+L and other browser shortcuts still work.
9. End the class, refresh Class Memory and verify the resulting presentation
   position, annotations and whiteboards are preserved.
10. Check at desktop and narrow-screen widths. Do not merge the PR until the
    feature passes real browser interaction tests.

No Django migration, persistence data format change, or media dependencies.
