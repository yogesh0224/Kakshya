# KEOP consolidated local acceptance — 2026-12-01

Release HOLD. Baseline 040d836d90929629ebe58c7e6b021e19d97092b4. Phase 5.8 Docker log verified and runtime owner-reported; Phase 5.9 exact-head Docker log passed; Phase 5.10 initial 24d0c216 Docker run had 645/646 frontend tests and one stale signature assertion; correction 040d836d owner reports worked, raw corrected log absent. Do not label manual or isolated integration tests passed based on source tests. No application behavior changes in this consolidation.

## A. Exact source candidate
From existing Windows CMD checkout, preserve local edits. Run:
    
    git status --short
    git rev-parse HEAD
    python -B scripts\docker_verify.py

Expected 143 standalone Python, 646 frontend, production build PASS. Save exact head and output. Archive excludes local edits; for local runtime compare tracked changes separately. The existing local release_acceptance.cmd edit is not executed by these instructions. No new worktree, DB, fixtures or CI dispatch.

## B. Existing local database diagnostics
Privately verify backend/.env points to your existing LOCAL development PostgreSQL, not an SSH tunnel, shared database or production; also verify local cache for manual runtime. Do not paste env files, connection strings or credentials. Use activated existing Python environment. No schema/data changes.

    python backend\manage.py check
    python backend\manage.py keop_local_acceptance --confirmed-local-postgres

The command refuses non-loopback hosts, non-PostgreSQL and connection overrides, checks feature flags/route, then uses existing read-only schema and teaching audits and a bounded read-only institution audit (per-statement 5s, lock 1s). Each snapshot is separate, not a combined consistent snapshot or full schema equivalence. Empty institutions and incomplete teaching sampling cannot certify coverage. Nonzero findings need human review, not automatic cleanup. A loopback host alone cannot prove that no tunnel exists; operator confirmation required. No cache access, migrations, test DB, DB runner, or provider action. JSON status LOCAL_DIAGNOSTICS_PASS is only this bounded diagnostic gate. HOLD remains. System check and local runtime still separate. Command and six pure policy tests authored, not executed here.

## C. Existing practice classroom
Restart current frontend/backend together after exact-head checks. Use existing practice accounts/rooms only; do not modify real users or create another database. If a scenario lacks authorized practice records, mark BLOCKED rather than provisioning or suspending real accounts.

| Case | Pass condition | Evidence |
| --- | --- | --- |
| C01 | Existing board pairing, opening QR/manual code and daily PIN verified | NOT RUN |
| C02 | PDF, image, native PPTX embedded media, rendered PPTX and explicit safe link open | NOT RUN |
| C03 | Pen/highlighter, erase, undo, page/board switches, save and refresh preserve exact ink | NOT RUN |
| C04 | Two teachers' handoff, independent materials, empty next working ink, distinct memories | NOT RUN |
| C05 | Delayed A checkpoint/finish rejected for B even at matching revision, no B mutations | NOT RUN |
| C06 | Delayed restore/material/preview does not populate wrong-turn desk | NOT RUN |
| C07 | Existing practice PIN revoked, new file/preview access denied; recovery of acknowledged ink | NOT RUN |
| C08 | Own-teacher and student authorized replay; other teacher/class/tenant denied | NOT RUN |
| C09 | Brief network outage, retry, no false saved badge, handoff blocked until acknowledgment | NOT RUN |
| C10 | Personal teaching and private Library still isolated from restricted board | NOT RUN |

Record exact commit, date, device/browser and PASS/FAIL/BLOCKED/NOT RUN per case, no private contents, PINs, cookies or tokens. Do not replay destructive actions or revoke a real teacher. D01–D15 in INTEGRATED_RELEASE_ACCEPTANCE_20261128.md remain required; C01–C10 are a focused subset, not replacement. Native pen/palm, actual phone QR and 45–60 minute lesson performance remain separate.

## D. Gates still blocked/open
Current-head isolated Django/PostgreSQL concurrency/browser and shared Redis evidence remain NOT RUN under current no-new-database constraint. Earlier 2026-11-29 tests are historical only. Provider topology, peak usage, actual billing, storage/egress, alert delivery, backup and restore, rollback, main protection and independent approval remain open. No merge/deploy, no branch deletion or CI dispatch. No release approval inferred from source or local diagnostics.
