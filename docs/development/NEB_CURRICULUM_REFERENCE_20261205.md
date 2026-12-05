# NEB Computer Science reference curriculum — first slice

Base: 5c34cc9aeba6428342571209746e5e9f77354e97 (production main). New feature branch only; no merge, no PR, no hosted dispatch.

## Scope

Teacher classroom → Curriculum. Existing authentication, teaching entitlement and class membership guards. Grade 11 and 12 chosen explicitly; query-string grade is a browsing preference, not an assigned class curriculum. Search unit and abbreviated topic labels. No progress, class mutations, personal data storage, database migrations, new dependencies, board changes or changes to email delivery.

Source: https://learncampusbook.blogspot.com/2022/08/new-syllabus-computer-science-class-11.html (Campus Book, 21 August 2022; NCF 2076). The indexed source provides both grade-wise learning outcomes, working hours and some scope-and-sequence allocations; direct access was unavailable. Unit 5/6 allocations for Grade 11 and units 3–7 for Grade 12 are not reliably visible, so leave null. Topics are short paraphrased labels, not the full official curriculum. Verify current official edition before institutional adoption.

## Local acceptance (Windows CMD)

npm test
npm run build
python -B scripts\docker_verify.py

Use the existing local Django and Vite setup and current database:
- Open a teacher's authorized class, select Curriculum; no grade initially.
- Select Grade 11: 8 units, Com. 427. Expand number system, search Boolean.
- Select Grade 12: 7 units, Com. 428. Search normalization, expand DBMS.
- Search an unmatched term and clear it; refresh the URL to verify grade selection remains a reference.
- Check another classroom, student account and unauthorized class deep link; existing route guards remain in force.
- Confirm overview, resources, past lessons and students still work. No progress state is persisted.
- Review layout at phone and desktop widths.

Future phases: confirm complete official syllabus; class curriculum assignment with authorized server persistence; topic/lesson planning and Class Memory-backed coverage evidence; coordinator overview. Do not infer grade from class name or claim coverage from reference browsing.

No browser, Vite build or full repository suite executed by the authoring connector. Local owner verification required.
