# Security Review: PO fixes, data overview, customer debug view

## Cycle 1 — 2026-12-05
Reviewing: Groups 2-3 and Fix Group 1 (static review; orchestrator verified `git diff dcc6d16 -- worker src/api public wrangler.jsonc` is empty, npm audit 0)

No HTML injection path (cell text only as React text; no dangerouslySetInnerHTML/innerHTML/eval), error messages carry no cell content, no row logging,
worker drops data on each parse and terminates on a new parse, CSP compatible, no network or storage change.

### Critical
None.

### Warning
- **W1** [src/core/trace.ts:97-137 `replayGroup`, src/ui/debug/StepList.tsx:30-39, 59-77] Per-customer trace is quadratic: full stack copied twice per
  step and every stack item rendered. A crafted workbook (one customer, ~50k decreases then ~50k increases) can crash or freeze the tab when that customer
  is opened. Bound snapshots (e.g. 50 items + "+K khoản khác" + total amount), cap rendering, optional notice for very large traces; test with a few
  thousand same-customer rows asserting bounded snapshot length and rendered nodes.
- **W2** [src/core/profile.ts:51-62 `findLookAlikes`, :155 `levelConfigSummary.seasonalCodes`; OverviewFields.tsx:60-71; OverviewLevels.tsx:57] Look-alike
  groups and level seasonal codes are not capped (fields and coverage lists are). Cap groups (e.g. 50) and spellings per group (e.g. 10) with more/moreRows,
  cap seasonalCodes (e.g. 50) with "+N"; truncate long display strings; test with > 1,000 look-alike pairs.

### Suggestion
- React key in OverviewLevels uses `a|b` while the map uses `\0` (duplicate-key warning only); optionally clear worker data when a saved run is opened;
  optional `ArrayBuffer` type check in the worker; `buildOptions` sorts up to 100k customers (bounded rendering, minor cost).

### Verdict: FAIL

## Cycle 2 — 2026-12-05
Reviewing: Fix Group 2 (static review; orchestrator ran tsc clean, 394 tests, build OK, parity and server paths untouched)

W1 resolved (snapshots ≤ 50 with running totals; total matches ≤ rows, verified against the loop; UI renders ≤ 50). W2 resolved (look-alike groups ≤ 50,
spellings ≤ 10, seasonal codes ≤ 50, `\0` keys). Overview postMessage payload now has a constant upper bound.

### Critical
None.

### Warning
- **W3** [src/ui/debug/DebugPanel.tsx:73-79, 80-102] The debug dialog renders every (branch, seasonal) group and every invalid / opening-balance row of the
  selected customer without a cap. A crafted workbook with 100k rows on one customer (distinct seasonal codes or invalid rows) freezes the tab. Paginate or
  slice groups (e.g. 20 + "+N nhóm khác"), slice invalid/opening rows to 100 with "+N dòng khác"; test with ≥ 1,000 groups or invalid rows.

### Suggestion
- S1 snapshot memory constant factor (~100 objects per row worst case; snapshot per visible page or share unchanged snapshots); `stack.shift()` may be O(n)
  on very large arrays, use a head index. S2 truncate look-alike and seasonal-code strings (~100 chars). S3 defer `buildOptions` sort. S4 coverage is
  O(rows × levels); confirm the level sheet is capped. S5 clear worker data on opening a saved run; `ArrayBuffer` check.

### Verdict: FAIL

## Cycle 3 — 2026-12-05
Reviewing: W3 fix and hardening (static review; orchestrator ran tsc clean, 397 tests twice, build OK, parity files unchanged)

W3 resolved: DebugPanel renders `TraceBody` (src/ui/debug/TraceBody.tsx:37-53, groups 10 per page with clamp; RowList caps invalid and opening rows at 100
with "+N dòng khác"), tested in TraceBound.test.tsx. Head-index queue in src/core/trace.ts:70-110 is equivalent to `shift()`; the real-file trace test
still passes. No unbounded rendered list remains in the debug dialog or the overview. `clip.ts` is a pure slice.

### Critical
None.

### Warning
None.

### Suggestion
- S1 snapshot memory constant factor; S3 defer `buildOptions`; S4 confirm the level sheet row cap; S5 clear worker data when a saved run is opened;
  S6 `clip()` the coverage-list codes in OverviewLevels and long codes in TraceGroupView for consistency.

### Verdict: PASS
