# Teacher lesson last-taught position (#75, #78)

The actual final visit in an immutable Class Memory trace is now displayed in teacher Past Lessons and teacher Memory review. The wording is intentionally **Last taught**, not a guess about what learners understood. A resource entry shows its material title and page/slide, while a whiteboard entry shows the original board; revisits preserve the existing "... again" context.

The teacher can select **View final taught moment** from a saved lesson without replaying the entire trace. Student-facing review and previously saved snapshots are untouched; no database schema, cross-class access or annotation data is modified.

### Regression
The real-browser teaching-workstation test creates a teacher's two-moment session (resource and whiteboard), saves writing, opens teacher Past Lessons, verifies last-taught metadata, then opens Memory and jumps to moment 2. Existing Class Memory revision/isolation and projector checks remain.

### Remaining manual acceptance
- Test a long lesson with 30+ moments, repeated slide visits, multiple resources and whiteboards; confirm the last-taught label is the actual final entry, not the highest slide number.
- Review after page refresh and on 390px/200% zoom. Confirm keyboard access to the jump control and to other timeline moments.
- Test missing/removed private resources and full real stylus/projector hardware paths.
- Verify student-only Class Notebook does not reveal teacher-only "Last taught" control.

This PR is a partial Vision 2/teacher workflow improvement. Keep #75/#78 open pending full classroom acceptance.
