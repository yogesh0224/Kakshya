# Disaster recovery and browser data minimization — 2026-12-25

## Browser privacy boundary

A browser's developer tools can show data legitimately delivered to that
browser. Hiding DevTools, obfuscating JavaScript, or encrypting values with
keys shipped to the browser is not authorization. The service must never
send another user's private details without a business need and server-side
authorization.

This change removes profile copies (name, email, phone, institution, and
verification metadata) from persistent device settings. Existing settings
scopes are scrubbed on startup and subsequent reads/writes; only allowlisted
boolean preferences remain. An opaque account ID is still used for scoping
device preferences. Current profile data is held in memory and cleared on
identity change, including a cross-tab logout. The settings UI still uses
the verified server profile. The anonymous join-code preview provides only
the class ID, name, subject, and code; class membership responses omit contact
email; staff lesson-history/live status teacher projections omit login and
contact fields. Authorized institution administrators retain their directory
and invitation contact details; teachers retain pending join-request
identification. Existing local teaching drafts, offline files and legacy
local-only account labels are intentionally not erased.

Use distinct disposable accounts to test DevTools Application/Network:
signed out, learner, unrelated teacher, assigned teacher, institution owner,
and board-scoped access. Check request/response fields, storage after logout
and tab switch, cookie attributes, cache behavior, and deny unauthorized
resource or account requests even when IDs are known. Browser DevTools can
retain a previously captured Network response; application code cannot erase
a user's recording. A shared board should use board-only authentication,
not a full teacher login. Clear previously recorded developer-tool logs and
site data only after verifying unsynced drafts are safe. Do not share raw
Network captures containing credentials, tokens, or personal data.

## Recovery objectives (proposed, not approved)

- PostgreSQL: daily backup plus weekly/monthly retention when approved;
  initial RPO target 24 hours; target RTO 4 hours, subject to timed rehearsal.
- Private teaching media: same capture generation, original files,
  rendered previews, legacy keys, and independently protected SHA-256 inventory.
- Off-provider encrypted backup copy, least-privilege recovery credentials,
  separate secret/configuration recovery channel, and periodic restore drills.
- Redis: ephemeral throttle/presence data is not authoritative. Recover
  configuration, not stale authorization grants; reissue board credentials
  and invalidate sessions when appropriate. Avoid cache flush on a live service.

No provider charges, backup creation, schedule, restore, migration or
redeploy were approved this turn. Existing production backup/media gaps
remain open.

## Local and CI rehearsal

The synthetic rehearsal fixture creates a teacher, learner and outsider,
a classroom, uploaded PDF, shared resource and saved annotation through
the real API. It verifies original bytes, preview, exact saved ink, class
memory, account password verification and outsider denial after restoration.

The CI backend job now creates a logical PostgreSQL dump and media archive,
restores into a separate database and directory, and runs the same fixture
checks. The shell workflow is disposal-only and checks GitHub Actions and
test database identity. It extracts only the archive it has just created
from synthetic fixture data. It must not be repurposed to restore an unknown
archive. CI execution/production restore is a separate gate.

## Before a real release or incident recovery

1. Inventory existing uploads and previews. Back up originals before
   redeploying any backend with ephemeral media.
2. Agree on capacity, retention, RPO/RTO and costs with the owner. Provision
   private persistent storage with least privilege; verify unauthenticated
   object requests fail. Copy current files without deleting the originals.
3. Capture PostgreSQL and storage under a coordinated write fence. Use
   independently authenticated manifest and inventory, encrypted off-host
   replication, and the existing offline verifier. Do not attach backups
   or secrets to issues/chat.
4. Restore into an isolated environment with no real mail, no production
   Redis and separate credentials. Verify database integrity, file counts
   and hashes, student/teacher/board authorization, resource previews,
   saved lesson ink, and measured recovery duration. Reconcile missing files
   and writes after capture; do not silently discard committed lessons.
5. Only after owner approval, schedule production changes and perform a
   controlled cutover with rollback and ongoing backup-success alerts.

Existing verification command for known-good paired bundles:
```
python -B -m scripts.keop_backup_verify --bundle "D:\\private-backups\\generation" --expected-commit <actual-backup-commit>
```
An integrity match does not establish authenticity or recovery readiness.

## Follow-up: account and shared-board response isolation

Regression tests use separate synthetic learner, teacher, institution owner,
other-institution owner and unauthenticated clients. The account API must
return only the session owner's profile even if another user ID is supplied;
logout revokes access, and non-platform staff cannot read the platform user
management route. Students cannot read class rosters or institution admin
views; unrelated institution owners cannot read another institution's
classes or directory. A teacher's own class roster omits student contact
information; authorized institution directory operations still expose the
contact fields necessary for administration. Sensitive API responses are
checked for `no-store` and absence of synthetic account credentials.

Two reproduced response leaks were caused by missing teacher display names:
student class listings and the paired-board roster substituted the sign-in
username, which can derive from the email address. Use the display name or
`Teacher` instead. Board-only responses use a short opaque suffix from the
already returned teacher ID to distinguish unnamed legacy accounts. No user
identity or credential is derived from browser-supplied labels.

The real pairing/opening/PIN flow is tested with a previous personal session
on the shared device. Pairing must revoke that session, and the board must
not gain access to personal account data, the Library, membership rosters or
institution administration after a valid PIN claim. Lobby and claim payloads
must not include login identifiers or the PIN itself.

A third reproduced leak was the owner's pending coordinator invitation
list: it projected the invitee's current name and email, rather than the
address the owner originally entered. The additive `operations.0007` migration
stores only the explicitly entered destination for pending leadership
invitations. No existing offers are backfilled from mutable account data.
The UI continues to show older offers with a neutral label, and the address
is erased on acceptance or decline. Expired offers are not shown; retention
cleanup for their stored destination is a separate operational task.

Run with an isolated database and local email/cache/storage; never use a
production connection or real identities:

```
python backend/manage.py test classrooms.test_browser_privacy classrooms.test_institution_leadership classroom_access.test_teaching_handoff
```

An own-account profile, named teacher chooser and institution-authorized
contact directory are legitimate disclosures to their respective clients.
This is not a full penetration test, live DevTools audit, or approval to
redeploy. The existing production recovery and media storage gate remains.

## Release regression reconciliation

Do not restore retired verification tokens to make an outdated test pass.
The managed learner profile regression now uses a genuine Django login
session and checks that:

- a temporary-password session cannot confirm an email change;
- password rotation cancels the pending address and rejects its old link,
  while the browser that performed the rotation remains signed in;
- the new password is required to request a new email challenge;
- the old link remains invalid even after a replacement is issued;
- the fresh proof is single-use and cannot elevate the learner's privileges.

Security settings explain when the user must request an email change again.
No authentication or token lifetime policy was weakened.

Two static frontend release checks were aligned with the actual hardened
implementation: class moderation finalizes native lessons using
`end_teaching_session` (preserving the teacher's Class Memory), but retains
board-turn checkpoints for authorized recovery; PPTX previews parse
validated ZIP members with the bounded XML parser rather than direct XML
parsing. The behavioral checks remain in the backend test suites
`operations.tests`, `operations.test_emergency_board_recovery`, and
`classrooms.test_file_safety`.

The Docker gate checks a committed archive, not pending worktree changes.
Use an isolated reviewed local branch and a clean commit before running
`python -B -m scripts.keop_docker_gate`. It does not by itself verify
database or browser runtime or authorize a deployment.

## Persistent private media cutover (local rehearsal only)

The existing settings support a persistent filesystem mount or a private
S3-compatible bucket. Setting a path or a bucket name does not establish
persistence, access control, or recovery. Never attach a new volume over
the old upload directory before exporting the existing files: a mount can
hide them, and rebuilding an ephemeral container can permanently lose them.

The new offline tools separate three distinct gates:

- `keop_media_cutover` defaults to a plan without writes. With an explicitly
  confirmed write fence, it copies the entire media tree (including old
  storage-key files and unreferenced objects) into a completely new private
  directory. It compares relative paths, lengths and SHA-256 of both trees
  after the copy. Existing destinations, overlaps, symlinks, junctions,
  hard links, special files, unsafe names, case aliases and files changing
  during capture are refused. It never deletes sources or overwrites existing
  files. Failed partial copies are retained for private review, not trusted.
- `keop_media_references` reads the explicitly selected loopback development
  or restored PostgreSQL database in a bounded read-only transaction. It
  checks original objects, lengths, rendered PDFs, stored source digests
  and nonempty legacy references (including missing legacy registrations).
  It reports only counts, never object names, account IDs or credentials.
  Missing/mismatched references, unknown derivative provenance, an empty
  reference set or an exceeded limit prevent a pass. Unreferenced files
  remain preserved. It cannot verify missing files not represented in the
  database, historic authenticity, provider persistence or provider ACLs.
- The synthetic recovery rehearsal tests the real application after copying
  media and restoring its database: PDF, PPTX original, rendered PDF,
  legacy files, unreferenced files, saved strokes, and teacher/student versus
  outsider authorization. CI is configured to repeat the logical dump and
  restore with its disposable PostgreSQL container.

The tools impose the existing 10,000-entry / 8-GiB expanded-media budget,
reject empty files or fully empty media roots, and assume trusted local
directories with no concurrent writers. This is not a concurrent or
hostile-filesystem migration tool. POSIX directories/files are created
with restrictive modes; on Windows, set a restricted destination-parent
ACL before copying (the mode argument does not configure Windows ACLs).
The operator must use encrypted, access-restricted storage and retain an
independently authenticated backup. No production file moves are authorized.

### Local example (Windows CMD; use your actual verified paths)

First stop all local backend writers, keep a separate backup, and set up
the explicit local PostgreSQL environment. Example source is the old
development media directory; destination must not already exist.

```bat
python -B -m scripts.keop_media_cutover --source "backend\media" --destination "D:\Kakshya-private\media-new"
python -B -m scripts.keop_media_cutover --source "backend\media" --destination "D:\Kakshya-private\media-new" --copy --confirm-quiesced
python -B -m scripts.keop_media_cutover --source "backend\media" --destination "D:\Kakshya-private\media-new" --verify --confirm-quiesced
```

The destination's parent must be an existing, trusted private folder.
For the database reference check, set the verified local PostgreSQL host,
database name, port, and credentials through the local environment; do not
use an SSH/proxy tunnel or production database. Example for a confirmed
local development DB named `kakshya`:

```bat
set DJANGO_DEBUG=1
set KAKSHYA_DATABASE_BACKEND=postgresql
set POSTGRES_HOST=127.0.0.1
set POSTGRES_DB=kakshya
python -B -m scripts.keop_media_references --media-root "D:\Kakshya-private\media-new" --confirm-local-quiesced
```

These are not deployment commands. After reviewing the copy and reference
results, test the application against a separately restored database
and new media directory with local email, Redis and credentials isolated.
Keep the original path and files for rollback; never switch live storage
or delete originals solely on a copy report.

### Production proposal (not executed)

For a single API replica, a Railway volume mounted at a **new** dedicated
absolute path, with `KAKSHYA_STORAGE_BACKEND=local` and the correct
`KAKSHYA_MEDIA_ROOT`, is a pragmatic first cutover. Railway volumes are
runtime-mounted, constrain replica use and can introduce redeploy downtime:
see https://docs.railway.com/volumes and
https://docs.railway.com/volumes/reference. For horizontal replica scaling,
use the already-supported private S3-compatible storage instead, with
provider-appropriate encryption, public access disabled, least-privilege
credentials, versioning and independent backup retention. See
https://docs.aws.amazon.com/AmazonS3/latest/userguide/access-control-block-public-access.html.
Do not assume signed URLs establish bucket-wide privacy.

Before approving any provider change, estimate cost, export current files,
verify a coordinated database/media capture and independent encrypted copy,
rehearse restoration, then schedule a write freeze and obtain owner approval.
After cutover, test real known disposable objects through the authorized
API, deny anonymous direct storage access, check restart survival, and
retain rollback artifacts. The offline check alone leaves release HOLD.

## Local encrypted backup generations and monitoring

`scripts.keop_backup_seal` accepts only an already-captured paired local
bundle with a separately recorded inventory digest and a declared
quiesced/provider-coordinated capture. It checks the database artifact
bytes, strict media archive, and inventory before sealing. All four
files (including manifest and private object inventory) are encrypted
individually with GnuPG OpenPGP AES-256 public-key encryption and a
pinned recovery-key fingerprint. A detached SHA-256 signature from a
different pinned signing key authenticates the ciphertext hashes, sizes,
capture timestamp, commit, recipient and inventory digest. The receipt
contains no user identifiers or media object names. It does disclose the
capture time, commit, ciphertext sizes and key fingerprint. Treat it
as operational metadata.

### Before using

- Install and verify a trusted GnuPG binary. Provision a signing-only
  private key in the backup runner, and import the recovery public key.
  Keep the recovery private key in a separate offline recovery keyring.
  The monitor needs only the signing public key. Pin the exact signing
  and encryption key/subkey fingerprints from an independent source.
  Do not copy production private keys to Git or use an empty passphrase
  for real keys. Configure the signing agent securely for unattended use;
  the CLI does not accept passphrases or prompt for credentials.
- Place all directories outside the checkout; use separate trusted local
  paths, encrypted storage for plaintext, and restricted OS permissions.
  On Windows apply appropriate user-only ACLs; POSIX file modes are not
  equivalent to Windows ACLs. Do not use actively modified source folders.
- The destination must not exist. Failure leaves the incomplete generation
  in place for inspection; never publish it as successful. The tool does
  not delete the input, overwrite prior backups, or extract/restore data.

Example Windows CMD commands. The variables must be set to independently
reviewed full commit/fingerprints and inventory digest; paths are examples,
not production credentials or actual backup locations.

```bat
python -B -m scripts.keop_backup_seal seal --source "D:\\Backup-private\\capture" --destination "D:\\Backup-private\\sealed-001" --expected-commit %BACKUP_COMMIT% --inventory-sha256 %INVENTORY_SHA256% --gpg "%GPG_EXE%" --keyring "D:\\Backup-keys\\signing" --signer %SIGNER_FPR% --recipient %RECOVERY_FPR%
python -B -m scripts.keop_backup_seal monitor --source "D:\\Backup-private\\sealed-001" --expected-commit %BACKUP_COMMIT% --gpg "%GPG_EXE%" --keyring "D:\\Backup-keys\\monitor" --signer %SIGNER_FPR% --recipient %RECOVERY_FPR% --max-age-hours 26
python -B -m scripts.keop_backup_seal unseal --source "D:\\Backup-private\\sealed-001" --destination "D:\\Backup-private\\restore-001" --expected-commit %BACKUP_COMMIT% --gpg "%GPG_EXE%" --keyring "D:\\Backup-keys\\recovery" --signer %SIGNER_FPR% --recipient %RECOVERY_FPR%
```

A scheduled external monitor should run the monitor command against the
latest independently recorded generation, alert on nonzero exit or
missing execution/heartbeat, and record only the safe status and reason
code. Default freshness budget is 26 hours for a proposed daily cadence.
Set `--min-captured-at` to the last independently recorded successful
capture timestamp to detect rollback to an earlier generation. Keep
generation identifiers and minimum timestamps outside the backup writer's
control; freshness alone cannot prevent replay of a still-fresh backup.
Store immutable/offline copies separately from the source and signer, with
tested key recovery and retention. An external scheduler, alert receiver,
capture job and immutable destination are not provisioned by these tools.

A passing monitor confirms the signed ciphertext and age, not the ability
to decrypt or restore a database. Unseal verifies recovered artifacts but
never executes SQL. Run a full isolated database/media restoration and
authorization check separately. The real OpenPGP rehearsal is
`python -B tests/rehearse_keop_backup_seal.py "%GPG_EXE%"`.
It uses throwaway keys and synthetic bytes, not a real PostgreSQL dump.
A GnuPG agent/socket is required; do not treat unit tests with the fake
GPG adapter as evidence of real cryptography. The release remains HOLD
until the actual rehearsal and operational recovery checks are complete.

## Local paired capture runner (database and media)

The capture command creates a new generation using installed PostgreSQL
`pg_dump` (custom format) and `pg_restore --list` (TOC inspection only).
It never executes restore SQL or uses application/provider connection
variables. Its database connection is fixed to IPv4 loopback, with an
explicit local-only database name, role, port and private password file.
It rejects connection strings, inherited PostgreSQL options, and any
unrecognized database name. **Loopback is not proof of locality:** never
point this tool at a production tunnel, proxy, or port forward.

PostgreSQL gives the dump a consistent database snapshot, but cannot
coordinate external files. Before the command, stop the local API,
workers, uploads and every other database/media writer. Keep them stopped
until capture returns. The tool does not acquire a global application
write lock or stop services itself. It compares the media inventory
before and after capture, and verifies the exact bytes packaged in a
strict gzip/USTAR archive. This cannot detect all possible transient
changes or certify database/media consistency without the operator's
freeze. Use a verified source commit and a private nonempty local media
root. Empty or unsafe media entries, unsupported archive paths, and
budget overruns fail closed; there is no silent skipping.

Example Windows CMD (all paths and role names are examples; substitute
your verified local development configuration, not Railway credentials).
Install a compatible PostgreSQL client; use the same or a newer supported
client major version than the development server. The password file uses
PostgreSQL's standard password-file format, must be outside the repository
and readable only by the authorized local runner. Do not put its contents
in the terminal, chat, Git or backup output.

```bat
python -B -m scripts.keop_backup_capture --media "backend\media" --destination "D:\Kakshya-private\capture-001" --commit %BACKUP_COMMIT% --database kakshya --username %LOCAL_PG_USER% --port 5432 --passfile "D:\Backup-keys\local-pgpass.conf" --pg-dump "%PG_DUMP_EXE%" --pg-restore "%PG_RESTORE_EXE%" --confirm-local-quiesced
```

The output directory's parent must exist, and the generation must not
exist. Local connections intentionally do not negotiate TLS/GSS because
this runner is restricted to an explicitly confirmed local database;
do not adapt it to connect to a remote database. The client environment
is scrubbed and password prompting disabled. The dump stream has a
one-hour timeout and a 128 GiB upper bound; media and inventory have the
existing smaller inspection limits. Choose storage capacity accordingly.
The command does not export global PostgreSQL roles/tablespaces, recovery
secrets, or WAL/PITR history; keep separate authorized recovery procedures
for those. A TOC inspection does not validate every database row or
establish that restoration succeeds.

On success, record the reviewed commit, UTC capture timestamp and
returned inventory digest independently, then run the existing
`keop_backup_seal seal` against the generation. Copy the encrypted
generation to the separately protected destination and run the signed
monitor there. An interrupted generation retains its incomplete marker.
The sealing command requires exactly the four expected files and will
not seal a generation with that marker or other unexpected files. Never
remove a failure marker to bypass verification, or reuse a failed output
directory. Capture deliberately leaves all partial data and original
source files untouched; inspect them privately and apply an approved
retention policy. Keep plaintext on encrypted restricted storage.

An unattended production capture requires a separately designed,
approved coordination mechanism for database and object storage, shared
writer exclusion or provider-consistent snapshots, an independent
retention destination, and failure alerts. This local runner does not
provide those operational guarantees. Verify an actual local logical
dump, restore to a new isolated database and compare restored media
references before lifting the release HOLD. No production scheduling,
storage or provider modifications are made.

## Independent archive, retained generations and monitor watchdog

`scripts.keop_backup_archive` adds local-only replication and a
separately anchored ledger. It **does not establish provider immutability,
physical independence, automatic scheduling, or alert delivery**. A
directory which the backup writer can delete is not ransomware-resistant
just because the program refuses overwrites.

Use a protected independent destination and separate roles:

- Capture/runner: creates a plaintext generation and seals it; no
  broad admin permissions over retained copies or the monitor ledger.
- Archive ingestion: validates the signed generation and writes a fresh
  copy. Never grants overwrite/delete authority merely to automate
  ingestion. A separate trusted operator/service must own retention.
- Monitor: public verification keys only (including older trusted
  signing keys during rotation), read access to the archive, exclusive
  writes to an independent ledger/heartbeat location. No recovery
  private key or ability to alter archived bytes.
- Recovery: separately protected offline private decryption keys and
  independently maintained copies of the latest ledger digest.

The local runner cannot create or enforce these identities/ACLs. Use
separate devices/accounts or an approved object store with enforced
version retention, not two sibling folders on the same disk as the sole
backup. For provider planning, see CISA's ransomware guidance and
https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lock.html.
Provider storage, retention duration, legal requirements, access rights,
and recurring cost need owner approval first. No provider changes are
authorized by this local tool.

### Replicate and record

The independent archive, ledger and verification keyring directories
must already exist, be private, outside the checkout, and nonoverlapping.
Only ciphertext, the signed receipt and its detached signature get
copied; no plaintext, database password, or private decryption key.
Each generation folder is named by the SHA-256 of the exact signed
receipt. An existing or interrupted generation cannot be silently
overwritten; partial copies remain unregistered and make audit HOLD.
Check the archive after a failed transfer, and resolve it privately
under an approved recovery procedure. Never bypass the ledger or remove
a protected copy to make a check pass.

Example Windows CMD, with example paths and values supplied by the
operator (the actual values are not credentials in the repository):

```bat
python -B -m scripts.keop_backup_archive replicate --source "D:\Backup-private\sealed-001" --archive "E:\Kakshya-archive" --expected-commit %BACKUP_COMMIT% --gpg "%GPG_EXE%" --keyring "F:\Monitor-keys" --signer %SIGNER_FPR% --recipient %RECOVERY_FPR%
python -B -m scripts.keop_backup_archive record --archive "E:\Kakshya-archive" --generation %GENERATION_ID% --destination "F:\Monitor-state\index-001.json" --initialize --expected-commit %BACKUP_COMMIT% --gpg "%GPG_EXE%" --keyring "F:\Monitor-keys" --signer %SIGNER_FPR% --recipient %RECOVERY_FPR%
```

Use explicit initialization only for a new enrollment. Immediately
retain the returned `index_sha256` and snapshot path in an independent
trusted system, outside the capture writer and archive's control.
Subsequent generations require the actual previous snapshot and its
independently recorded digest:

```bat
python -B -m scripts.keop_backup_archive record --archive "E:\Kakshya-archive" --generation %NEW_GENERATION_ID% --destination "F:\Monitor-state\index-002.json" --previous "F:\Monitor-state\index-001.json" --previous-sha256 %PREVIOUS_INDEX_SHA256% --expected-commit %BACKUP_COMMIT% --gpg "%GPG_EXE%" --keyring "F:\Monitor-keys" --signer %SIGNER_FPR% --recipient %RECOVERY_FPR%
```

Never reset a ledger to hide loss. Append in strictly increasing capture
time order. The snapshot includes the previous digest and exact per-
generation commit, signer and recipient fingerprints; a rotated key can
be used on a new generation, without rewriting older key pins. Retain
old public verification keys and required offline private recovery
keys until authorized expiration. This is not a key rotation or
revocation service. A new digest must be recorded independently after
each legitimate append; if an attacker can replace both the ledger and
the expected digest, this verification cannot establish history.

### Audit and watchdog

The proposed policy defaults to seven previous complete UTC days,
four previous complete Monday-start UTC weeks, three previous complete
UTC calendar months, and a latest backup age of 26 hours. Current
partial calendar periods are excluded from coverage; freshness is a
separate check. Missing periods are HOLD, including during bootstrap
until there is enough history for the chosen policy. Define a deliberate
bootstrap policy instead of pretending older copies exist. Calendar
coverage is not a measured recovery-point objective.

```bat
python -B -m scripts.keop_backup_archive audit --archive "E:\Kakshya-archive" --ledger "F:\Monitor-state\index-002.json" --index-sha256 %LATEST_INDEX_SHA256% --gpg "%GPG_EXE%" --keyring "F:\Monitor-keys" --daily-days 7 --weekly-weeks 4 --monthly-months 3 --max-age-hours 26 --heartbeat "F:\Monitor-state\audit-slot-002.json"
python -B -m scripts.keop_backup_archive watchdog --heartbeat "F:\Monitor-state\audit-slot-002.json" --index-sha256 %LATEST_INDEX_SHA256% --max-age-minutes 120
```

The audit reads and hashes every registered generation (up to 400),
verifies its signature against the ledger's original pins, detects
deleted or unregistered entries, and reports freshness and retention
gaps. It never produces a partial PASS. Large full audits can be
expensive in I/O; establish an appropriate monitoring cadence and
capacity budget. The ledger is bounded to 400 generations; plan
authorized lifecycle/epoch rollover before reaching capacity. There is
no automatic deletion, archive pruning, or bypass of historical
verification. A complete retention lifecycle requires a separately
approved design; these defaults do not grant deletion permission.

The optional heartbeat is an exclusive, monitor-owned JSON completion
record, not a cryptographically signed attestation. Use a distinct
expected file for each scheduled audit slot. A separate watchdog runner
must know the expected slot and newest independently anchored index
digest, and have read-only access to the monitor state. Missing, stale,
failed, or wrong-index heartbeats return HOLD/nonzero. Do not place
these files in a location the backup writer can modify. An external
scheduler and alert destination still need to be configured; the
commands themselves return safe JSON status and exit 2 on HOLD, but
do not send notifications. A missing scheduler cannot alert itself,
and a passing audit/heartbeat cannot certify decryption or restoration.

The included tests use synthetic ciphertext/signature doubles and
disposable directories to exercise the copy/ledger/watchdog logic.
Actual OpenPGP and PostgreSQL logical restore rehearsals remain
required. All provider and deployment status remains HOLD.
