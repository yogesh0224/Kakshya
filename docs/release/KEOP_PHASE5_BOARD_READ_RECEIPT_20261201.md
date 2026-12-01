# KEOP Phase 5.9 — board teaching read receipt fencing

Base 4a93435442e2e9f72dbda092414acdc445b5b301. Release HOLD.

## Prior acceptance
Owner supplied a successful exact-head Docker source/frontend log for Phase 5.8 (137 standalone Python tests, 641 frontend tests, 601 source files, Vite build PASS). Owner subsequently reported "worked and verified" after existing-DB diagnostics and practice-class instructions. Treat the latter as owner-reported; raw diagnostic and individual stale-request/physical acceptance results were not supplied. Phase 5.7 had raw local source/frontend and institution-integrity evidence. No isolated DB or production runtime approval.

## Scope
Phase 5.8 fences mutations by session ID and revision. An outdated desk can still obtain a fresh restore or materials receipt for a subsequent teacher before its next lobby refresh. Do not let that desk adopt a different lesson ID or material list. Restore and material list now include shift, authorized teacher and exact teaching-start datetime from the state used for authorization. The existing lobby uses the same datetime serialization. The frontend compares all three fields, including full timestamp precision, before hydrating any ink, adopting the lesson UUID or accepting material metadata. Missing/mismatched receipts fail closed; a wrong-turn material list clears material presentation and evicts the old PDF owner cache. Existing local ink is not cleared by that material-list rejection. The server-side session/revision fence remains required.

This is a client receipt fence, not a new independent server authorization boundary. The paired board still reads the current authorized teacher's materials and memory; preview/file authorization, recovery, existing PIN checks and server mutation transactions are unchanged. In-flight reads already authorized before revocation are not made atomic with revocation. Deploy frontend/backend together; refresh boards outside active teaching turns. No schema changes, database creation, migration or dependency changes.

## Verification
Two additional frontend tests authored: exact turn identity (including distinct microseconds, missing/foreign fields), and wiring before hydration/material metadata. Existing Django integration tests extended to assert actual receipt identity before/after handoff. Not run here. Expected exact archive Docker: 137 standalone Python tests and 643 frontend tests; full runtime remains pending.

    git rev-parse HEAD
    python -B scripts\docker_verify.py

Use existing practice records only for normal restore, material selection, two-teacher handoff and same-teacher new period. Verify old desk cannot adopt new memory/materials during delayed lobby refresh; no new DB, Django test runner, migrations or fixture loading. Retain release HOLD until the broader acceptance gates are met. No main merge, hosted CI dispatch or deployment.
