# Final Phase 4 audit gates (#148, #153)

## Real browser regression in this branch
The GitHub **Real Browser Smoke** job uses a migrated Django/PostgreSQL test backend plus real Chromium. Admin and classroom checks run after the existing dual-account lifecycle and Phase 4 smoke tests.

### Staff operations — #153
- Sign in as an actual staff operator and render **all nine** console routes: overview, accounts, managed-account creation, account detail, institutions/subscriptions, teaching requests, support, audit and class moderation.
- Inspect page-level overflow, one visible H1 and working mobile/desktop navigation at 390, 768 and 1440px.
- Capture each screen at narrow and desktop widths and subscriptions at 200% zoom.
- Inject an actual HTTP 503 for admin audit; check that the error is not mislabeled empty, and Retry can recover.
- Existing browser gate verifies nonstaff 403s on read/write operations and that a staff access change persists an actor/target event.

### Classroom performance — #148
- Create a real classroom, join the second account, apply Chromium CDP network throttling (550ms latency, 16,000 bytes/sec each direction).
- Student class must become available without losing the server-backed class identity, publish the established route-ready Performance API mark and avoid a GET storm.
- While the tab is hidden, noncritical polling pauses; when visible it revalidates with bounded GETs, still under throttle.

## Not covered automatically — manual acceptance
- All nine staff screens with a *real screen reader* and full keyboard operation; contrast, table arrow/scroll interaction and input focus at 200% zoom.
- End-to-end staff subscription seats, account reset, request approval, class suspend/restore, support case closure, cross-account visibility and full before/after audit details under genuine user accounts.
- Poor mobile-radio conditions, offline/flapping WiFi, slow upload of large PDF/PPTX, extended stage render, CPU load on teaching tablets.
- Browser-supported zoom, touch, stylus and projector hardware.

Do not close #148 or #153 on CI alone; require owner local acceptance of the remaining device/manual checks.
