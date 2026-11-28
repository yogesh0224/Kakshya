# KEOP — institution subscription projection optimization

2026-11-28 | #252 | No schema, API or permission changes.

Legacy subscription route remains protected and linked from the modern page.
It can create standalone institution records and individual subscription
records, unlike the modern verified-onboarding and individual-plan editing
flows. Do not delete without explicit replacement and owner acceptance.

The old presentation-only readiness selector filtered every subscription and
sorted each matching group for each institution. For I institutions and S
subscription records, list projection incurred O(I*S + sum(k_i log k_i))
worst-case work, with k_i matching records. New one-pass Map index plus list
projection uses expected O(S+I) time and O(U) auxiliary index space (U distinct
institution target IDs), excluding the existing O(I) output. Single-institution
selection is now O(S) time and O(1) auxiliary space. Stable first-in-input ties,
string ID matching, date fallback, invalid timestamps and non-institution
exclusion are preserved. Readiness status uses one clock sample for the list;
selected detail still evaluates separately. No mutation or auth semantics change.

For 100 institutions and 1,000 subscriptions the old list filter visits 100,000
entries; the new index visits 1,000 plus 100 lookups. This is a modeled operation
count, not a measured browser duration or server-cost saving. The focused test
counts index visits and compares semantics against the previous stable sort.

Owner: from the existing checkout run npm run check and the no-DB source
verifier, then manually inspect the modern institution list and protected
manual tools. No new database, worktree, migration or production deployment.
