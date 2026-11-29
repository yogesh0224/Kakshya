# Managed teacher directory mount race — 2026-11-29

Full corrected browser suite: 41/42 pass, one managed teacher class directory
failure. Focused repeat: one pass (16.356s), then failure (28.959s).
Failure diagnostic: server /auth/me/ and /classes/ 200, teaching enabled,
password replaced, assigned class present with teacher role. Client verified,
same identity, teaching access true, class and teaching membership cached,
directory ready, yet rendered UI says loading and shows zero classes.

The shared directory hook reads external mutable stores during render and
subscribes in a passive effect. A publication before the subscription can
be missed. Reconcile once after installing all listeners; the revision
invalidates memoized rows as well as the loading status. No new HTTP request,
authorization change, retry, dependency, schema or storage policy change.
A deterministic isolated React mount regression publishes a real local
class-cache update in a layout effect before passive effects attach, then
verifies subsequent publications/removal. The existing real managed teacher
test remains unchanged apart from earlier failure diagnostics. The isolated
fixture is not a backend authorization test. Verify red on old hook, green
on corrected hook, then repeat actual managed flow and final full suite.
New browser discovery count is 43. Earlier rapid-switch restore flake is
not established to have this same cause. Release HOLD pending verification.
