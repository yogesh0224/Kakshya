# KEOP — PowerPoint archive validation cost

2026-11-28 | #252 / #250

The manifest parser opened a ZIP, validated its entire central directory,
then validated it again inside safe_pptx_member on every XML lookup.
For E archive entries and M member read attempts, directory validation
was O(E*(M+1)). A ValidatedPptxReader now validates once on construction
for each read-only archive open and shares the existing bounded member
read logic. Full directory validation is O(E), followed by M member
lookups, decompression and XML parsing. All existing archive limits,
path/duplicate/encryption/compression checks, media suffix/size checks,
missing-member behavior and upload root validation remain. Independent
media reads still validate their own archive. No global cache or reused
authorization decisions. Upload validation also avoids a duplicate scan.

For a readable 48-slide fixture with slide relationship files absent,
the old parser attempts 98 XML member reads (presentation, relationships,
48 slides and 48 slide relationships) plus initial validation: 99 whole
archive scans. The new parser performs one. This is a modeled scan count,
not a measured overall CPU reduction; XML parsing and archive decompression
remain. PDF path, converted PDF fallback, endpoint authorization and
preview URL shape are unchanged. Persistent preview caching is deferred:
immutable storage versions, invalidation, capacity and current permissions
need review before caching private content.

Four SimpleTestCase tests cover scan count per open, unsafe archive rejection
before reads, media restrictions and upload file position. These tests can
be run via Django's runner with only the named SimpleTestCase class selected
(no database aliases requested); do not run the full backend suite.
Owner checks: no_db_verify.py, npm run check, and reopen ordinary PPTX and
PDF material previews. No new branch/worktree/database/migration/deployment.
