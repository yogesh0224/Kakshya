# KEOP Step 1 — room-target review (#349)

Source review of verified df8c78f7f5dad94a99acb853eebf41d1ec9ecaff. Do not merge the older school pilot branch wholesale.

## Findings and disposition

- Confirmed source-level client flaw: explicit selection B can silently become A when B disappears and A is the only remaining paired room. The old helper even asserted this fallback. Preserve binding to an explicit selection, reject a stale choice and keep the selector visible so the coordinator can choose A deliberately. Initial unambiguous single-room behavior remains.
- Confirmed mismatch: institutional preview and automatic weekly readiness honor the scheduled room, but direct manual launch and cached readiness did not. Enforce the same weekly room restriction before writing a launch intent and before accepting a cached intent; manual ad hoc shifts keep existing behavior. This is not a complete room authorization or concurrency audit. No claim of an exploited incident. No schema, data repair, permissions broadening or cache clearing.
- Added actual Node behavior regression and Django integration regression for two paired rooms assigned to one class, wrong-room launch, stale cached intent and correct-room launch. Backend regression is authored but not run: it needs a disposable test database and cache, which owner has declined. Do not run it on the existing DB.
- #349 remaining direct Today controls and diagnostic-specific Fix setup routing are optional usability scope, not imported here. Retain current account/room guards. No donor branch copied or retired. #348, #347, #335, #322 and #275 keep the dispositions in the reconciliation ledger; deeper runtime/behavior review remains open.

## Evidence and next gate

Previous owner Docker evidence on df8c78f: 555 source files, 25 standalone Python, 575 frontend, Vite pass. New exact commit requires fresh Docker source/frontend acceptance. Existing PostgreSQL integrity audit and migration plan outputs are still missing. Native manual practice verification must check a stale selection, deliberate replacement, and scheduled room vs another paired room; do not launch real classes solely for testing. No main merge or deployment. Release HOLD.
