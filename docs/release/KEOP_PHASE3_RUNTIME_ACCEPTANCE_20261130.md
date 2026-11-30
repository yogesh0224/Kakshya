# Phase 3.7 — runtime acceptance and remaining gates (#250, #252)

Base 3f0bc4726768158d594a05480ff0d53c784e9b99; owner reports Phase 3.6 worked, raw verification not supplied. Phase 3 implementation complete after this slice; runtime acceptance remains open. No production application change. Phase 2.7 observed bounded existing-data projection PASS; no comparative API timing window or full DB integration pass for this candidate.

## Repeatable offline synthetic kernel report

Run the standard exact-archive Docker verifier first. Expected 632 frontend / 49 standalone Python (four new frontend tests). Then use the resulting image tag shown by verifier (first 12 chars of the verified SHA):

    docker run --rm --network none kakshya-local-verify:<12-character-sha> node --experimental-loader ./tests/extensionless-loader.mjs scripts/keop_runtime_benchmark.mjs

No bind mount, new image build, DB, port, credentials, server, network or worktree. Read-only code, temporary container auto-removed. Report is synthetic aggregate JSON, safe to share. For attribution retain image revision label / verifier SHA; local host container resource limits and Node version affect timings. Two warmup iterations per variant and 20 measured runs, alternating reference/candidate execution order, nearest-rank p50/p95; report min/max. No hard wall-clock cutoff (flaky across machines). Exact output parity required for every trial including warmups; mismatches or raster budget violation exit nonzero. Timing excludes comparison/assertions except unchanged-identity assertion inside the eraser kernel, includes creating fresh gesture cache; draft includes simulated preview creation, not SVG rendering. Reference paths are current immutable append and uncached eraser, NOT measured previous release, nor independent original geometry algorithms. Both paths use same underlying filters/cutter; existing regressions plus manual tests remain necessary. Synthetic 1200 input batches with preview every 8; reported array slots count explicit accumulation/preview array copies, not byte allocation or whole runtime. 10/100/1000 stroke boards, 32 points each, 12 sweeps, all distant and one near stroke; actual cuts required in mixed workload. Raster planning checks ordinary/tall/wide/high-DPI geometry, not real PDF decoding. No measured browser latency, memory, FPS, rendering, device or network conclusion from kernel report.

## Remaining runtime acceptance

Use authorized existing practice records only. Do not run Django DB test runner against current database, create new DB or use live classes for adversarial tests. Record exact SHA, browser/version, hardware, OS scale/DPR, lesson duration, resource/page types, network profile, observed save status, trace counts and pass/fail with no private contents. Mark missing cases NOT RUN, never PASS.

| Gate | Required observation | Status |
|---|---|---|
| 3.1 | Continuous pen/highlighter, page/board switch cancels unfinished gesture, exact saved/replay ink | NOT RUN independently |
| 3.2 | Fine/wide erase, protected content, split/undo/redo, physical palm and lost capture | NOT RUN independently |
| 3.3 | React profiler on same board/material and timer, correct metadata and zoom/page changes | NOT RUN independently |
| 3.4 | Rapid PDF navigation/resize/retry, tall PDF, rendered PPTX, projector alignment, memory trend | NOT RUN independently |
| 3.5 | Continuous committed strokes >3s, 650ms quiet debounce, serial acknowledged checkpoints, failed receipt blocks handoff | NOT RUN independently |
| 3.6 | Network interruption, retry + newer edits, conflict copy, exact final replay; restricted board teacher recovery | NOT RUN independently |
| 3.7 | Offline kernel report and Docker exact source gate; 45–60 minute real lesson on budget laptop/smartboard | PENDING |

For comparative browser recordings use same device, browser, content density, instrumentation and network, compare repeat trials; report frame-time distributions/long tasks, memory observations and checkpoint outcomes, not invented SLA. Existing source tests do not certify physical palm rejection or availability during long offline periods. Same-account protected PDF cache fencing, uncertain writes, full authorization/integration, production capacity and rollback remain outstanding. Phase 4 asset/history work may proceed on branch; release HOLD, no CI/deploy/merge or schema changes.
