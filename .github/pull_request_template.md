## Scope and KEOP (#252)
- Core problem / linked issue:
- Allowed freeze work or explicit exception:
- Existing implementation replaced (or N/A with rationale):
- Retirement / compatibility plan:

## Resource impact (before / after / unknown with measurement plan)
| Metric | Before | After | Evidence / N/A rationale |
| --- | --- | --- | --- |
| Hot-path time / space complexity | | | |
| SQL reads/writes and locks | | | |
| API calls and wire bytes | | | |
| CPU / RAM | | | |
| Persistent data / backup growth | | | |
| Recurring infrastructure / maintenance cost | | | |

## Safety and verification
- [ ] Core classroom behavior, authorization and tenant isolation preserved.
- [ ] Exact lesson replay, save acknowledgement and recovery preserved where affected.
- [ ] Slow-network and concurrency regressions considered.
- [ ] Exact candidate commit and test commands/results recorded below; unrun checks marked pending.
- [ ] Rollback and migration/data implications documented; no destructive changes to owner data.
- [ ] Existing superseded code/dependencies audited, not blindly deleted.

Test evidence:
Rollback:
Remaining risks / blockers:
