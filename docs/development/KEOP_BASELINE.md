# KEOP Phase 0 — read-only engineering baseline

Master tracker: #252. Controlled feature freeze effective 2026-11-28.
This slice adds an inventory command and a PR review template; no product runtime changes.

## Owner workflow (existing Windows CMD checkout only)

Before switching branches, run `git status --short`. Stop if local changes would be overwritten; do not stash, clean or reset automatically. Use the existing Python environment and existing installed Node dependencies.

```bat
git rev-parse HEAD
python scripts\keop_inventory.py
python -m unittest discover -s tests -p test_keop_inventory.py -v
python scripts\no_db_verify.py
npm run check
```

The inventory resolves the committed HEAD once and reads Git tree metadata. It does not read untracked files, environment variables containing application credentials, private documents, Django settings or database records. It prints counts, tracked blob sizes and largest selected source files. Source bytes are not line counts, bundle sizes, process memory or provider disk usage. Tests/migrations are excluded from the largest-source list by simple path/name rules, not semantic analysis. No dead-code claim follows from file size.

Do not run Django tests, create a test database, create another worktree, migrate, flush, seed, delete assets or change the existing DB configuration under the current owner instruction. Existing test and deployment gates requiring isolated infrastructure remain pending unless separately approved or verified from already available evidence.

## Baseline evidence to record in #252

| Metric | Status / evidence |
| --- | --- |
| Exact commit and tracked inventory | Capture from command above |
| Static checks and frontend build | Owner verification pending |
| Import / route / endpoint dependency inventory | Pending separate read-only audit |
| API request rates and latency | Pending sanitized existing telemetry |
| SQL query counts / locks | Pending safe evidence; no new DB |
| Checkpoint wire bytes / browser memory | Pending local browser observation |
| DB / object storage / backup and egress | Pending verified existing read-only reports and provider data |
| Infrastructure bill and unit cost | Pending actual bills; do not infer from source bytes |

Use the existing docs/production/API_REQUEST_TELEMETRY.md and docs/production/CLASS_MEMORY_COST_MODEL.md guidance; verify environment and authorization before using any existing diagnostics. Do not share environment dumps, credentials, file content, PINs or private classroom records.

## Acceptance

Inventory output must identify the exact checked-out commit. All standalone inventory tests must pass. Existing source/frontend checks must be recorded against that commit. PR template is a review policy, not a server-enforced merge gate. No runtime performance improvement or cost saving is claimed for this slice.
