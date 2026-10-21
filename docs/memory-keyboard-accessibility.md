# Class Memory chronological keyboard navigation (#75)

## Teacher and student moment controls
The ordered moment-chip group supports ArrowLeft/ArrowRight, Home and End when a moment chip has focus. Keyboard movement shifts focus and the visible showcase to the selected moment. It does not intercept arrow keys in other fields or document readers. The existing mouse/touch click flow still works. Showcase/Timeline toggles now announce their pressed state to assistive technology; screen reader instructions are associated with the moment-chip group.

## Server-backed acceptance
Django/PostgreSQL + Chromium creates a teaching lesson with two distinct resource moments, ends and saves it, and opens the teacher's and authorized learner's separate Class Memory views (desktop and mobile). For each, the test navigates End/Home/arrows, verifies the active moment and focus, toggles Showcase/Timeline, and confirms the original Django Class Memory snapshot was not changed.

## Manual acceptance remaining
Verify with a physical keyboard, Windows screen reader, touch device, and a long (>30-moment) presentation including revisited pages/boards, ink, unloaded assets and 200% zoom. No keyboard shortcut should override reader controls or editable text. The broad Vision #75 issue remains open until full saved-lesson acceptance.
