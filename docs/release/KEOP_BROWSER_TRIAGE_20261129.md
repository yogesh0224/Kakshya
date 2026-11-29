# Browser acceptance triage

Owner's disposable Chromium/Firefox run at backend candidate 8ed8d8b:
42 cases in 628.987s; 35 pass, 6 unsuccessful, 1 skipped.
The runner reports seven failure entries (including viewport subtests) and
two errors. Frontend, backend and proxy health checks all returned 200.

Browser test corrections only: match current Institutions and Choose a class
labels, locate the containing Library row, wait for selected moment ARIA
state, assert lightweight teacher history rather than demanding raw traces,
open Teacher tools and select the actual final moment. Scope institution
navigation and exercise the actual room/PIN-authorized managed teaching path
rather than bypassing it through personal teaching. Assert empty oversight
before save and replay via scoped file URL after privatizing the recorded PDF.
Remove duplicated PDF upload fixture. Recognize current presence labels.

The existing future main-target browser CI job now provisions disposable
Redis and explicitly enables the real classroom acceptance flags. No branch
trigger changes, CI retry, merge or deployment. Preliminary Django tests
retain the previous LocMem/disabled flag configuration. Local browser run
must use these flags and fresh isolated DB, cache and media; do not reuse
mutated browser fixtures or execute against production. Do not mark the
skipped pairing case passed until it actually runs. Runtime retest needed;
no product-code or migration changes in this corrective slice.
