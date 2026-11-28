# Phase 3D — Teacher access and readiness

Stacked on Phase 3C draft #360 at f3a45795f94495e8f8f07a1c7ce713ea9c118d9f. No backend API, schema, role or entitlement changes.

- Coordinator sees assigned count, eligibility and daily PIN issuance as distinct states; missing PIN is not a denied account.
- Readiness is loaded independently of selected-class shift records. Version fence and Nepal date validation prevent late or wrong-day responses. Invalid or incomplete payloads fail closed; no PIN or extra response properties retained.
- Directory search and filters, access reasons, separate empty and error states, and People/Classes repair paths. Eligible names come from the existing institution roster; roster mismatch is explicitly labelled rather than inferring eligibility from old assignments.
- Existing PINs remain teacher-only. Pairing, opening approval and lesson start remain distinct. No secret generation or account activation on coordinator page.
- Date refresh on focus and every 30 seconds checks Nepal day rollover. Manual refresh checks issuance; no per-teacher live presence or teaching claims.

Local acceptance: verify zero, eligible with/without PIN, inactive/ineligible and stale roster; filter and search; switch classes quickly with delayed requests; class shift GET failure while teacher readiness succeeds; readiness GET failure/retry; invalid payload; Nepal date rollover; teacher's own PIN issue/reveal remains private; owner/coordinator permissions and teacher/student denied. Verify existing Today and Schedule, room pairing and dirty navigation. npm run check and browser acceptance pending. Prior pairing manual success reported; isolated Django tests still blocked by create-database permissions. No merge or deployment.
