# Phase 2A — Owner overview and People directory

Stacked on Phase 3E draft #362 at 052883d0b37e720f70168f76ee3a772d92854dd7. No main merge or deployment. Phase 3 integrated acceptance and isolated Django security tests remain outstanding.

Owner overview: management actions first, optional compact academic leadership with accepted active coordinators, pending invitations and inactive-account review separated. No extra subscription or ownership actions. Pending list is capped by existing backend; no claim to comprehensive invitation management.

People: distinguish creating a managed account from inviting an existing account; searchable role/account-status filters, alphabetical local pagination (25 per page), accessible labels, account status not equivalent to teaching eligibility. Membership removal requires a deliberate Manage access action and explicit confirmation; backend permissions and account data unchanged. Disable writes while loading/stale. Correct credential clipboard line separation. Existing API returns all active members; pagination is client-side, not a server scalability change.

Acceptance: owner without coordinator, pending/accepted/inactive coordinator, owner-only coordinator invite; coordinator cannot appoint or remove another coordinator; account creation and invitation, credential copy, search and role/status combinations, 25/26/53 members, no matches, removal cancellation and API error, scope switch resets filters, narrow mobile/keyboard at 100% zoom, stale overview prevents writes. Existing classes and classrooms flows unchanged. Assignment entitlement projection and class directory are Phase 2B, not included here. Full npm/build/browser acceptance pending.
