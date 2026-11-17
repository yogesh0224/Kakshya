# Coordinator classroom room management — local review

Development branch: `feat/classroom-shift-edit-manual-opening-20261109`  
No main merge, deployment changes, schema migrations, or persistent data changes have been performed.

## Issues reported in local testing

- `src/lib/protectedPdfUrls.js` was malformed by a previous addition to the PDF allowlist. The screenshot and Windows `npm run check` log show an import-analysis error at line 14 and three test files unable to load. The allowlist is now restored with correct independent regular expressions for personal class resources, institution replay and restricted board resources.
- The Django room and material test fixtures created several users with blank, duplicate emails despite `authenticate_user.email` being unique. Each fixture user now has a distinct `@example.test` address.
- Coordinator room management hid class-assignment editing under a nested *Manage room* control, had no room name/number rename action and no safe removal.

## Updated coordinator workflow

1. Open **Institution → Classroom setup**. Use direct **Rooms**, **Teaching hours**, **Teacher PINs** links to jump to sections.
2. Under **Room boards**, the active rooms show their names, classes and connected state. Use **Edit room** on the relevant card.
3. Change **Room number or name** and/or **Classes allowed in this room**, then **Save room changes**. This is one atomic server-side edit. Renaming does not disconnect a paired board. Changing classes invalidates unapproved opening QR challenges. A currently open shift cannot lose its class assignment.
4. **Get setup code** is visible on unpaired rooms. A paired room's **More actions** offers **Replace setup code**, **Unpair board**, and **Remove room**.
5. **Remove room** is a reversible *archive*, not a database deletion. The coordinator must confirm. It revokes room sessions and pairing codes but preserves audit/history and assigned classes. A room with an open shift currently in its time window cannot be removed; finish/wait for the shift to end.
6. Open **Removed rooms** to **Restore room**. Restored rooms require a freshly issued setup code before the physical board can connect. An old board cookie cannot regain access.
7. A room search appears when there are more than three active rooms.

All changes use the existing `RoomDevice.enabled`, `RoomDevice.name`, `RoomDevice.classrooms` and `RoomDevice.generation` fields. **No new migration.**

## Local commands, Windows CMD

Protect any uncommitted changes first. Never run destructive reset/clean, or migrations against the existing PostgreSQL.

```bat
git status --short
git fetch origin
git pull --ff-only origin feat/classroom-shift-edit-manual-opening-20261109
npm run check
python backend\manage.py check
python backend\manage.py makemigrations --check --dry-run
```

To run Django tests, use a confirmed **disposable test database** only:

```bat
set "KAKSHYA_DATABASE_BACKEND=sqlite"
python backend\manage.py test classroom_access.test_room_management classroom_access.test_room_pairing classroom_access.test_board_materials classroom_access.test_teaching_handoff classroom_access.test_shift_edit_manual_open --noinput
set "KAKSHYA_DATABASE_BACKEND="
```

The Django test runner creates a separate test database; confirm your settings point at an isolated test DB. Do not run migrations or write fixture users against the persistent PostgreSQL.

## Device acceptance checklist

- [ ] `npm run check` completes without the previous `protectedPdfUrls.js` parse error.
- [ ] All selected Django suites execute beyond fixture setup, including room pairing and material endpoints.
- [ ] Coordinator can find the Rooms section from the quick navigation.
- [ ] Edit room `101` to `202` and change assigned classes; change is reflected on the board after refresh.
- [ ] Another existing room with the same name is rejected without changing either room.
- [ ] Editing a room's name alone does not break the paired board.
- [ ] Removing a class that has a currently open shift is rejected.
- [ ] Removing a room with an open shift is rejected, even between teachers.
- [ ] Removing an idle room hides it from active rooms, revokes its board and preserves its historical records.
- [ ] Removed rooms can be restored; an old pairing code and old board cookie remain invalid.
- [ ] A restored room can obtain a new setup code and be paired again.
- [ ] A teacher/non-coordinator cannot edit, remove or restore rooms.
- [ ] Changing classes invalidates outstanding, unapproved QR codes while allowing new ones for authorized classes.
- [ ] Old class management, daily PIN and personal teaching flows are unaffected.

The new source and tests are committed, but build and Django tests have not been executed by the assistant. Local manual acceptance remains required before considering a merge. 
