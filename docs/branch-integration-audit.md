# Branch integration audit

Date: 2026-10-10

This document records the branch audit performed before integrating the Django-backed Kakshya stack into `main`.

## Already incorporated through main

- `product/teaching-desk-classroom-tools-v1` — merged by PR #51.
- `ui/public-auth-bridge-v1` — merged by PR #52.
- `ui/v1-promise-trust-refinement` — merged by PR #54.
- `product/teaching-session-bridge-v1` — superseded by PR #50.
- `product/teaching-session-bridge-v1-polish` — superseded by merged PR #51.

The current integration stack descends from the main commit containing those merged UI/product changes, so they remain present.

## Current Django integration lineage

The validated lineage is:

1. `backend/django-postgres-foundation-v1` / PR #53
2. `integration/django-auth-session-v1` / PR #56
3. `integration/django-class-memberships-v1` / PR #57
4. `integration/django-class-resources-v1` / PR #58
5. `integration/django-resource-storage-v1` / PR #59
6. `integration/django-teaching-memory-v1` / PR #60
7. `integration/django-admin-console-v1` / PR #61
8. `integration/django-admin-operations-v2` / PR #62
9. `integration/django-admin-control-plane-v3` / PR #63
10. `fix/live-class-memory-resource-preview-v1` / PR #64

Each branch in this chain is a direct descendant of the previous branch head.

## Superseded authentication branch

`integration/django-auth-v1` / PR #55 diverged from the final session-auth implementation. It is not safe to merge directly because doing so would reintroduce an obsolete frontend API layer.

Two useful capabilities from that branch were audited and carried forward onto the final stack instead:

- server-backed forgot/reset-password flow;
- `seed_demo` development management command.

The password-reset implementation now uses the current `authenticateApi.js` transport and the current user model, including clearing `must_change_password` after a successful self-service reset.

## Pre-merge hardening

The final stack also includes:

- explicit authentication requirements on user support endpoints;
- atomic admin account/access updates;
- atomic teaching-request resolution;
- server-side rejection of teaching approval for inactive users;
- regression tests for those behaviors.

## Merge safety rule

Do not merge the stale superseded branch heads independently after the final integration branch is merged. Their preserved functionality is already represented in the validated final lineage, while their old code could overwrite newer frontend/backend behavior.
