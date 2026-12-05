# Review: PO wave 1

## Cycle 1 — 2026-12-05
Reviewing: Groups 2, 3, Fix 3a, 4 (uncommitted changes vs bf69aa0). Reviewer: quality-reviewer (read-only session; findings recorded
by the orchestrator, Tests section filled by the orchestrator).

### Critical
- None.

### Warning
- [src/ui/Dashboard.tsx:94] `handleRunsExport` sets `autoExportRef.current = true` before `guardAction`; cancelling the guard or a failed
  `openRun` leaves it true, so the next "Mở" exports. Set it inside the guarded action, clear on failure; test Xuất → cancel → Mở does not export.
- [src/worker/pipeline.worker.ts:73] `export_issues` uses unmerged `storedData`; after a confirmed merge the issues file still lists merged
  spellings. Apply the confirmed merges before `buildIssueRows`.
- [src/excel/read.ts:117-133, src/core/types.ts:66] `ratesWarnings` never reach the user. Carry them in the profile and show them in the overview.
- [src/excel/read.ts:116] `parseRateCell` uses `parseFloat`: "1,5" → 1 and "2abc" → 2 silently. Use `Number` + `isFinite`, decide on comma
  decimals, test both.
- [src/ui/customers/CustomerTable.tsx:96,107] "Tiền cuối" column is not sortable (plan #4).
- [src/excel/write.ts, src/excel/writeSummary.ts] No unit tests for Summary `rate_key`/`final_bonus_1..3`/`final_total`, Result `rate_1..3`,
  their absence without rates, or the `Merges` sheet.
- [src/excel/read.test.ts:142-163, src/core/rates.test.ts:165-176] Rates parsing lacks tests for out-of-range/non-numeric/numeric-text/duplicate
  (incl. case/space)/blank-method rows and warnings; the Flutter-equality test skips all-zero customers, so a zeroing bug would pass.

### Suggestion
- [src/core/issues.ts:96-104 vs src/core/rates.ts:76-88] Use one filter for "rows without rate" in issues and overview.
- [src/core/issues.test.ts:100-110] Compare all issue-type counts with the overview, not only document_number.
- [src/core/merge.test.ts:64-80] Use the profile's `normalize`, a fixture known to have a group, and assert FIFO groups merge.
- [src/ui/overview/MergeDialog.tsx:44] Hidden spellings (`spellingsMore > 0`) are not in `from`; pass the full group or say so.
- [src/core/rates.ts:9] `mkRateKey` joins with "," and can collide ("A,B"+"C" vs "A"+"B,C").
- [src/core/pipeline.ts:72] Without rates, summary rows carry five `null` final fields into meta; add them only with rates.
- [src/excel/writeSummary.ts:33-58] Reuse `computeCustomerFinals` instead of recomputing.
- [src/ui/debug/TraceGroupView.tsx:65,79] Show rate percentages, hide the column without rates.
- [src/core/profile.ts:137] Quality-score expression: named helper, count rejected rows, include below-period rows.
- [src/ui/customers/CustomerTable.tsx:85] Label "Mã quà tặng" should be "Mã vụ việc".
- [src/ui/RunSelector.tsx] Unused; delete.
- [src/worker/pipeline.worker.ts:44-48] `remerge` lacks try/catch.

### Tests
- [x] All tests passing — orchestrator: `npx tsc --noEmit` clean, `npx vitest run` 74 files / 570 tests passed, `npm run build` OK;
  `git diff --stat bf69aa0 -- worker/ src/api/types.ts tests/parity.test.ts package.json package-lock.json` empty. Browser E2E 22 steps OK.
- [ ] Test coverage adequate for changes (Warnings 6 and 7)

### Verdict: FAIL

## Cycle 2 — 2026-12-05
Reviewing: Fix Group 1 against Cycle 1 W1–W7. Reviewer: quality-reviewer (read-only; recorded by the orchestrator).

### Critical
- None.

### Warning
- [src/worker/pipeline.worker.ts:73, :26/:36/:50] W2 fixed in code (`buildIssueRows(currentData ?? storedData)`) but untested; the claimed E2E
  coverage does not exist (no issues-export step in scripts/e2e). Extract the data choice into a testable unit and test that merged spellings
  are no longer listed after merges.

### Suggestion
- [src/core/rates.ts:9,39,52] `mkRateKey` still joins with ","; rates ("A,B","C") and ("A","B,C") collide in `rateByKey`. Key on `\0`, display "code,method".
- [src/core/rates.test.ts:~170] Add `summary.length > 0` and "some final > 0" assertions to the Flutter-equality test.
- [src/core/rates.test.ts:~96] Formatting slip on the `describe('buildPairsWithoutRate'` line.
- [src/core/profile.ts:138] Extract `computeQualityScore(...)`.
- [src/core/merge.test.ts] Fixture/normalize polish (not blocking).

### Resolved from the previous review
- W1, W3, W4, W5, W6 resolved with tests; W7 mostly resolved (see Suggestion); RunSelector.tsx deletion OK.

### Tests
- [x] All tests passing — tsc clean, vitest 74 files / 591 tests, build OK, protected files unchanged, LOC limits met.
- [ ] Test coverage adequate for changes (W2)

### Verdict: FAIL

## Cycle 3 — 2026-12-05
Reviewing: Fix Group 2 against Cycle 2 W2 and suggestions. Reviewer: quality-reviewer (read-only; recorded by the orchestrator).

### Critical
- None.

### Warning
- None.

### Suggestion
- [src/worker/pipeline.worker.ts:73] The `export_issues` branch itself is untested (thin onmessage wrapper); extract the handler to drive it in vitest.
- [src/worker/pipeline.worker.ts:50-57 vs :73] `calculate` with merges does not call `setMerged`; the UI always remerges first, so not a bug today.
- [src/ui/debug/TraceGroupView.tsx:41-46] Debug display lookup still keyed by "sc,sm"; multi-rate `rateKey` "a;b" falls through to the raw string.
- [src/core/rates.ts:63] Sort keys in multi-rate `rateKey` so preview and export text order match.
- [src/core/rates.ts:9] Comment that `mkRateKey` is display-only.
- [src/core/merge.test.ts] Fixture/normalize polish.

### Verified (no regression found)
- Finals come from `computeCustomerFinals` in preview, export and reopened runs; identity grouping is safe; collision and Flutter-equality tests fail against the old behaviour.

### Tests
- [x] All tests passing — tsc clean, vitest 76 files / 607 tests, build OK, protected files unchanged, LOC limits met.
- [x] Test coverage adequate for changes.

### Verdict: PASS
