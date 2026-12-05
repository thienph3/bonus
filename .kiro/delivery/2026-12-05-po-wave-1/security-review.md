# Security Review: PO wave 1

## Cycle 1 — 2026-12-05
Reviewing: all groups (base bf69aa0). Reviewer: security-reviewer (read-only static review; recorded by the orchestrator).
Verified OK: bonus_rates part caps and aliasing, rate finite 0..100, Map/Set for file keys, merges only on "Xác nhận gộp" (≤150 merges),
export escaping via strCell, no innerHTML/eval, safe download names, list caps/pagination, E2E local-only guard.

### Critical
None.

### Warning
- [src/excel/read.ts:104-129, src/core/rates.ts:19-31, src/ui/overview/OverviewSummary.tsx:71-95] MAX_RATES_ROWS 10,000 with `findRate`
  scanning the list up to 4× per data row (pipeline, profile, issues, export) → worker hang; rates table and `ratesWarnings` rendered uncapped and
  unclipped (≈20 MB DOM). Lower the cap to a few hundred, pre-normalise into a Map for O(1) precedence lookup, cap/clip warnings and the table.
- [src/ui/exportHelpers.ts:15-34, src/ui/PreviewView.tsx:32-34, src/ui/hooks/useWorker.ts:128-136, src/worker/pipeline.worker.ts:62-67]
  `meta.rates`/`meta.merges` from D1 trusted without validation: non-array `from` crashes render (no error boundary); out-of-range rates reach
  the re-export; unbounded rates length drives the quadratic export. Add `parseRates(unknown)`/`parseMerges(unknown)` with import-equivalent
  bounds, drop invalid entries, add an error boundary.

### Suggestion
- [src/excel/read.ts:130-131] `readBonusRates` swallows non-LimitError errors; only "sheet not found" should mean "no rates".
- [src/excel/read.ts:96-102] `parseRateCell` accepts blank (→0), "0x10", "1e1"; require a plain decimal pattern, blank invalid.
- [src/ui/overview/MergeDialog.tsx, src/ui/Dashboard.tsx] Cap merges count/size and the joined `rate_key` length.
- [src/ui/customers/CustomerTable.tsx:46-53,104-111] Cap filter dropdown values.
- [scripts/e2e/run.mjs:8-12] Default `/tmp/e2e` is shared; use `mktemp -d` or chmod 700.
- [src/excel/escape.ts] Note beside the write-excel-file pin that safety depends on String cells → shared strings.

### Verdict: FAIL

## Cycle 2 — 2026-12-05
Reviewing: Fix Group 3. Reviewer: security-reviewer (read-only static review; recorded by the orchestrator).
W1 resolved (500-row cap with warning, strict parseRateCell, Map lookup with `\0` keys, overview caps). W2 resolved (all meta.rates/merges
readers go through parseRates/parseMerges with import-equivalent bounds; ErrorBoundary with a fixed Vietnamese message).

### Critical
None.

### Warning
None.

### Suggestion
- [src/excel/read.ts:130] Detect a missing sheet by `e.name === 'SheetNotFoundError'` and `e.sheet === 'bonus_rates'` instead of `/not found/i`.
- [src/excel/write.ts:62] Build the rate map once per export instead of `findRate` per row.
- [src/ui/exportHelpers.ts:49-63] Null/shape guard for the other meta fields (totals, warnings, summaryRows).
- [src/core/rates.ts:19-22] `buildRateMap` keeps the last duplicate; importer keeps the first — keep the first.
- [scripts/e2e/run.mjs:19] Prefer `fs.mkdtempSync` over chmod on a fixed path.
- [src/ui/Dashboard.tsx, MergeDialog.tsx] Cap merges and rate_key at creation, not only on read-back.

### Verdict: PASS
