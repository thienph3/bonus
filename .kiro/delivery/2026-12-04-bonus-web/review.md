# Review: Bonus web

## Cycle 1 — 2026-12-04
Reviewing: Groups 1-5 (static review; the reviewer session had no shell. The orchestrator ran `tsc`, `vitest` (146 passed), `build`, `wrangler deploy --dry-run` beforehand.)

### Critical
- [worker/limits.ts:25-35, worker/runs.ts `complete`, src/ui/Dashboard.tsx:83-88] Summary contract mismatch: `validSummary` accepts a flat object only, the Dashboard sends a nested object (totals, warnings, summaryRows) that can also exceed 64 KiB, so "Lưu kỳ" always fails (400/413). Align the contract and test with a real `runPipeline` summary.
- [worker/runs.ts:19-24, 85-91 vs src/api/client.ts:14-23, 131-138] `GET /api/runs/:id` returns `results_count`/`matching_count`, client reads `info.chunks.*` (TypeError on open); `created_at` is epoch seconds but typed/rendered as a date string (1970). Client tests mock shapes the Worker never emits; no client↔Worker round-trip test.
- [src/api/client.ts:45-49, 67-118] `apiFetch` treats every non-401 error as success: failed create/chunk/complete looks like a successful save (run later deleted as stale), failed delete/delete-all clears the list while D1 still holds data, `listRuns` on 5xx breaks `runs.map`. Throw a typed `ApiError` on `!res.ok`, surface it, test 409/413/500.
- [src/ui/exportHelpers.ts:13-28] Export `Result` sheet has the input columns (description, account, increase, decrease, adjustments, endAmount, paymentPeriod, code, salesMethod) hard-coded to null/''; port-spec §10.1 needs them. No export test.
- [src/ui/RunSelector.tsx:~26-45] MUI `Select` defaults to `runs[0]` and never fires `onChange` for it, so the newest/only run cannot be opened, and "Xóa kỳ này" deletes an unselected run.

### Warning
- [tasks.md, decisions.md] Pipeline task still `[!]` BLOCKED with the wrong 32-row theory. (Fixed by the orchestrator after this review: marked `[x]`, entry marked superseded.)
- [plan.md "Parity gate", "Test Strategy"; docs/port-spec.md L3, §12, §14] Still describe `data/result.xlsx` as the reference and list resolved open questions.
- [worker/runs.ts `putChunk`] Body cap checked after `arrayBuffer()`, not on streamed bytes; no chunked-body test.
- [worker/limits.ts:5] `MAX_CHUNK_BYTES` 1.5 MiB → base64 2,097,152 bytes > D1's 2,000,000-byte row limit.
- [worker/runs.ts `complete`] Only chunk counts are checked, not that seqs are exactly 0..n-1.
- [worker/runs.ts `create`] `MAX_RUNS` counts uploading runs and stale cleanup runs after the 409 check.
- [worker/runs.test.ts, worker/index.test.ts] Missing tests: run/chunk/byte/db caps, count mismatch, complete → list → get → chunk bytes, 415, 409 not_uploading, bad id/kind, realistic 50-row write budget.
- [src/ui/Dashboard.tsx:~46-63] No `onerror`/`onmessageerror` on the Web Worker; unguarded `file.arrayBuffer()`.
- [src/ui/Dashboard.tsx:~64-82, SaveRunDialog.tsx:33-38] Open/delete/save errors swallowed with no message.
- [src/ui/*.test.tsx] Missing UI tests: file → worker → preview, save dialog, open saved run, Ctrl+O/E, export download, opening_balance in WarningsPanel, worker error path; T-205 mocks the wrong shape.
- [tests/perf.test.ts] No main-thread responsiveness check (T-210); Node wall time only.
- File size rule: worker/auth.test.ts (~421) and worker/runs.test.ts (~229) exceed the 200 hard cap; worker/runs.ts (~176), src/ui/Dashboard.test.tsx (~178), src/api/client.test.ts (~162) exceed 150.
- [.kiro/steering.md] Still the Flutter-era architecture and rules.

### Suggestion
- Remove `src/ui/.gitkeep`, `src/worker/.gitkeep`, empty `debt_matching/assets/`; unused `export { MAX_SEQ }` in runs.ts; unused `needsEscape` export.
- Deduplicate `LIST_SQL`/`GET_SQL`; single-statement `batch` → `.run()`.
- Remove stale `eslint-disable`, replace `as any` / `as unknown as { toBlob() }` with library types.
- Progress text 'Tiền kiểm tra dữ liệu…' → 'Kiểm tra sơ bộ…'; "Top N khách hàng có thưởng" includes zero-bonus customers.
- Content-Type check on login; cell-length limit for level text; `SHORTCUT:` note for whole-sheet load.
- Accept Cmd (metaKey) for shortcuts; build command defined twice (wrangler + Git build); `!.env.example` in .gitignore if needed.

### Tests
- [x] All tests passing (146, run by the orchestrator; not re-run by the reviewer)
- [ ] Test coverage adequate for changes

### Verdict: FAIL

## Cycle 2 — 2026-12-04
Reviewing: Fix Group 1 (static review; orchestrator ran tsc, 185 tests in 32 files, build, dry-run, predeploy check: all green)

Cycle 1 Criticals 1-5 resolved; Worker caps, Web Worker errors, docs/steering and file-size rule resolved; Worker test coverage partly resolved.

### Critical
- [src/ui/hooks/useRuns.ts:24-33, src/ui/Dashboard.tsx:51-58,72] Infinite `GET /api/runs` loop: `useRuns(cb)` gets a new object each render, `loadRuns` depends on it, the effect re-runs after every render. Tests miss it because the mock returns the same array. Keep `cb` in a ref, stable `loadRuns`, test that `listRuns` is called once.

### Warning
- [src/ui/hooks/useWorker.ts:62-72] Export of an opened saved run does nothing (Worker only created in `startRun`). Create it lazily for both; report failures; test open → export.
- [src/ui/*.test.tsx] The real `useWorker` is never exercised (onerror, onmessageerror, arrayBuffer failure, export_done → download, export_error → snackbar); no open-run → preview or save-error test at Dashboard level.
- [tests/main-thread.test.ts:19-25] Guard misses `../../` paths from `src/ui/hooks/`, dynamic `import()`, multi-line imports.
- [worker/*.test.ts] Missing: bad id / bad kind on chunk routes, stale upload not counted and its chunks removed, `complete` with invalid summary (400 bad_summary), declared count > uploaded.

### Suggestion
- `loadRuns` swallows non-401 errors; `getChunk` does not require `status='complete'`; `complete` UPDATE lacks `AND status='uploading'`; unused `runs.bytes`; "Lưu kỳ" shown for an opened run; revoke object URL after a timeout; export period fallback is the current UTC month; export `flatSummary` and use it in the round-trip test; T-210 main-thread work left in save/open (SHORTCUT or move to worker); `readJson` size check before reading; client `complete` failure test; shared test helpers; plan structure and persistence text stale.

### Tests
- [x] All tests passing (orchestrator run)
- [ ] Test coverage adequate for changes

### Verdict: FAIL

## Cycle 3 — 2026-12-04
Reviewing: Fix Group 2 (static review; orchestrator ran tsc clean, 218 tests in 34 files, build, dry-run with 6 bindings, predeploy check: all green)

Cycle 2 Critical (runs loop) and Warnings (export of opened runs, real useWorker tests, main-thread guard) resolved; Worker edge cases mostly resolved.

### Critical
- None.

### Warning
- [src/ui/hooks/useWorker.ts:35-48 `deriveExportPeriod`] No test for the export period of an unsaved run (latest document month, month boundary, fallback when no dates). Implementation looks correct on reading.
- [worker/runs-util.ts:47-52 `readJson`] No test for the 64 KiB JSON cap (Content-Length pre-check and post-read size). Implementation looks correct on reading.

### Suggestion
- Dashboard-level "listRuns once after mount" test; reject non-object JSON bodies in `readJson` (null → 500 today); guard Ctrl/Cmd+E during processing; replace `as any` in WorkerFlow.test.tsx; guard should also match `export … from`; reset `workerRef` on Worker `onerror`.

### Tests
- [x] All tests passing (orchestrator run)
- [ ] Test coverage adequate for changes

### Verdict: FAIL

Budget override: owner (thienph3) approved one additional review cycle (cycle 4) on 2026-12-04 after cycle 3 failed with 0 Critical and 2 Warnings (missing tests).

## Cycle 4 — 2026-12-04
Reviewing: Fix Group 3 (static review; orchestrator ran tsc clean, 237 tests in 36 files green on 6 consecutive runs, build OK)

All Cycle 3 Warnings and Fix Group 3 Accept items resolved (deriveExportPeriod tests, readJson 64 KiB cap and non-object bodies, Ctrl/Cmd+E guard with
listener-ready negative checks, workerRef reset, guard `export … from`, listRuns once after mount, no `as any`, file sizes within limits).

### Critical
- None.

### Warning
- None.

### Suggestion
- Shortcuts.test.tsx header comment copied from WorkerFlow; dangling comment at the end of WorkerFlow.test.tsx; positive Cmd+E export test; `terminate()` the failed
  Worker before dropping it; fake timers for the current-month fallback test and restore URL spies; guard regex edge cases (`export const` then a banned import, bare
  side-effect import); `mkJsonReq` Content-Length counts characters, not bytes.

### Tests
- [x] All tests passing
- [x] Test coverage adequate for changes

### Verdict: PASS
