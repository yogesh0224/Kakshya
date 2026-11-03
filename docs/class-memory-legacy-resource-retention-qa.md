# Library / Class Memory — legacy replay retention verification

**Scope:** Prevent removal or replacement of class resources mentioned in an
immutable Class Memory JSON snapshot even when a legacy/imported snapshot has
no corresponding TeachingMoment foreign key. Existing modern foreign-key
PROTECT behavior remains in place. No schema migration is required by this fix.

## Invariants exercised by Django regression tests

- A teacher uploads a real PDF, adds it to a class, and a learner receives
  an actual active membership. A saved lesson (with its slide ink and annotation)
  is readable by both accounts while the material is class-visible.
- An enrolled learner cannot access another teacher's private material,
  and a co-teacher cannot access the original teacher's private lesson.
  A nonmember and unrelated class cannot access the saved lesson or file.
- A resource that appears *only* in committed snapshot JSON (no relational
  TeachingMoment) cannot be detached or have its file/source URL replaced.
  Library deletion is blocked while its class association remains.
- After explicitly changing visibility to teacher-private, the enrolled learner
  cannot download/preview the file or read its saved lesson, while the owning
  teacher can still replay the exact original ink. Re-sharing restores learner
  replay from the same immutable snapshot without rewriting strokes.
- Both nested modern snapshot references and older camelCase/snake_case
  references are protected; annotation-only historical references also count.
  Unused class resources remain detachable and unused uploads remain removable.

## Test safely

GitHub backend/browser CI uses **disposable PostgreSQL** with generated
teacher/learner/outsider fixtures; it does not touch the owner's existing data.

Run tests against an isolated **test** database using Django's test runner:

~~~sh
python backend/manage.py test classrooms.test_legacy_memory_replay --noinput
~~~

On a Windows laptop, to manually validate actual drawing and PDF rendering:
1. Back up the persistent local PostgreSQL database and private-media directory
   before planning any integration branch migration (#271); do not launch an
   unmigrated backend against the existing database.
2. Use a *separate disposable migrated database*, distinct test teacher and
   learner accounts, and a private test PDF. Share it with one test class.
3. Teach two annotated visits (and one whiteboard), end the session, then
   hard-refresh the teacher and learner Class Memory readers. Verify that the
   exact pages, ink, and visit order survive.
4. In My Library, try removing the attached PDF: it must be blocked. Try
   removing the class attachment in Class Materials: it must be blocked by
   the saved lesson. Changing the sharing visibility is allowed.
5. Switch the class resource to teacher-private: the learner's saved lesson
   and file must become inaccessible. The owning teacher must retain replay.
   Restore class-visible and confirm the learner sees the original ink.
6. Confirm a second class teacher/nonmember cannot use a copied resource URL,
   then separately detach/delete an **unused** upload to verify cleanup still
   works without deleting protected history.

**This does not implement archive/hide or retention deletion** (#299).
Never promise that hiding a file saves storage. Keep old Class Memory and
private-file backups intact until an approved retention policy is developed.
