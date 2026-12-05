# Review: PO fixes, data overview, customer debug view

## Cycle 1 — 2026-12-05
Reviewing: Groups 2-3 (static review; orchestrator ran tsc clean, 351 tests twice, build OK; `git diff dcc6d16 -- tests/parity.test.ts data/` empty)

### Critical
- [src/ui/debug/StepList.tsx:~63, DebugPanel.tsx:~87] `page` survives a customer change (index keys), so a shorter customer can show a blank step list with no pagination. Key by customer+group or clamp; test it; pagination test must check 100 per page and page 2 content.
- [src/core/trace.test.ts:~104-132, pipeline.ts:~120] Real-file trace test skips incomplete traces, and nothing asserts `sortedIdx` is assigned, so the test could check nothing. Assert `incomplete === false`, `sortedIdx` is a permutation of 0..n-1 over valid type 0/1 rows and null elsewhere, total replayed bonus = `totals.totalBonus` > 0, step count = valid-row count.

### Warning
- [src/core/profile.ts:~29-35, OverviewFields.tsx:~41-44] `more` counts rows, UI says "còn N giá trị khác". Make it the number of omitted values; fix tests to use values with count > 1.
- [src/core/profile.test.ts:~100-115] Real-file coverage test may compare two empty sets; assert non-empty or add a synthetic dataset compared with `validateAndMap`.
- [src/core/profile.test.ts] Untested: case-insensitive level match, excluded invalid rows (null/negative period, empty doc), level/holiday summaries, `emptyCounts.documentDate`, whitespace values, surrounding-space look-alike.
- [src/core/trace.test.ts] Missing tier reasons for tiers 2 and 3 and the other "none" reasons, partial consumption across stack items, stackBefore/After contents, core-level ordering by `sortedIdx`.
- [src/ui/Dashboard.tsx:~48-51] Opening a saved run bypasses the unsaved guard; wrap in `guardAction`, test.
- [src/ui/SaveRunDialog.tsx:~66-70] Native `required` blocks submit in real browsers, so the inline empty-name error never shows; add `noValidate`.
- [README.md, docs/RUN_GUIDE.md] Still mention reconciliation check, drag-and-drop that does not exist, and automatic calculate (now an overview step).
- [ColumnGuideDialog, StepList, OverviewLevels] Inconsistent Vietnamese ("tier", "Match với", "Stack", "Level config", mixed abbreviations).

### Suggestion
- Explain `[T]`/`[K]`; paginate the sort table and render or remove `sortKey`; note the discarded non-bonus part (B2) in decrease steps; limit Autocomplete options and test name search; map English validation messages to Vietnamese; remove always-true filter in OverviewSummary and test highlight style; drop or cap `noLevelSourceRows` in the message, cap coverage lists, show per-spelling counts; pass `DataProfile` directly; shorten long lines in trace.ts; `returnValue` in beforeunload, decide on guarding `exported`; "Tính toán lại" after calculate errors and parse race; limit_error and parse-failure protocol tests; ColumnGuide TK 131 test; fix the never-failing `waitFor` in SaveRunDialog test; stale StorageBanner comment; separator comment in trace grouping.

### Tests
- [x] All tests passing (orchestrator run)
- [ ] Test coverage adequate for changes

### Verdict: FAIL

## Cycle 2 — 2026-12-05
Reviewing: Fix Group 1 (static review; orchestrator ran tsc clean, 376 tests twice, build OK, parity files unchanged)

Cycle 1 Criticals resolved (page clamp + PageClamp tests; strict real-file trace test). Cycle 1 Warnings resolved except one.

### Critical
- None.

### Warning
- [src/core/profile.test.ts:118-140] The real-file coverage cross-check can still compare two empty sets. Add a synthetic dataset (no-level row, below-period row) run through `validateAndMap` and assert the sets match and are non-empty.

### Suggestion
- StepList header comment says "resets" (it clamps); shared module for the validation message map (DebugPanel, WarningsPanel); DebugPanel-level customer-switch test; specific tier-reason assertion; comment on `if (!r.documentNumber) continue` in trace.ts; sort-key column shows only the due date.

### Tests
- [x] All tests passing
- [ ] Test coverage adequate for changes

### Verdict: FAIL

## Cycle 3 — 2026-12-05
Reviewing: Cycle 2 fixes (static review; orchestrator ran tsc clean, 381 tests, build OK, no file over size limits)

Cycle 2 Warning resolved: `src/core/profile.test.ts:94-99` `predictedVsValidated` compares the profile's predicted no-level rows with validateAndMap's;
the synthetic test (`:104-110`) asserts `validated === 3` (non-empty) and `predicted === validated`; the real-file test compares the profile output.
`src/ui/viMessages.ts` (shared, phrase replacement in joined messages) is tested and used by DebugPanel and WarningsPanel.

### Critical
- None.

### Warning
- None.

### Suggestion
- Synthetic case with a null paymentPeriod row; substring replacement could touch a document number containing an English phrase (unreachable in practice);
  earlier optional items (DebugPanel-level customer switch, specific tier-reason assertion, sort-key column shows only the due date).

### Tests
- [x] All tests passing
- [x] Test coverage adequate for changes

### Verdict: PASS
