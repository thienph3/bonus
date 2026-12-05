---
depth: standard
---
# PO wave 1: discount %, data-fix tools, run list, customer table, merge look-alikes

## Context
PO proposal (2026-12-05, this plan's decisions.md) for the web app. Owner approved the "Now" items #1-#5 and #6 with two decisions:
- #6 (merge look-alike spellings before calculating): yes, **but the user must confirm first** in the UI.
- #1 (% per tier): the rates come from **a new sheet** in the input workbook.
Previous plans: `.kiro/delivery/2026-12-04-bonus-web/`, `.kiro/delivery/2026-12-05-overview-debug/` (both complete).

## Decision

### #1 Discount % from a `bonus_rates` sheet → final bonus amounts
- New optional sheet **`bonus_rates`**, header row then columns: `seasonal_code`, `sales_method`, `rate_1`, `rate_2`, `rate_3` (percent, e.g.
  `1.5` = 1.5 %). `*` in `seasonal_code` and/or `sales_method` is a wildcard. Matching is case-insensitive and trimmed (same as levels).
  Most specific row wins: exact pair → (code, `*`) → (`*`, method) → (`*`, `*`). Rates must be finite numbers 0..100; invalid or duplicate rows are
  reported as import warnings and ignored.
- If the sheet is absent or empty, behaviour is exactly as today (no final columns anywhere).
- Final amount per customer and rate key: `round(sum(bonus_N of the customer's rows that use that rate) × rate_N / 100)` with Dart rounding
  (half away from zero), summed over rate keys. With a single `*,*` row this equals the Flutter app's formula
  (`export_builder.dart _writeSummary`: per customer `round(b_N × pct_N / 100)`). Valid rows without a matching rate count as 0 and are listed
  as a warning ("N dòng không có tỷ lệ %").
- Shown in the preview (summary cards: "Tiền thưởng cuối"), the customer table, the debug view (per row: rate used), and the export: Summary gets
  `final_bonus_1..3`, `final_total` (same names as Flutter) plus `rate_key`; Result gets `rate_1..3` per row. Stored in the run's `meta` chunk so
  reopened runs show them. The Worker `RunSummary` (flat, validated server-side) is **not** changed.
- The overview shows the rates found (table) and which (code, method) pairs in Data have no rate.
- Column guide and `public/template.xlsx` gain the `bonus_rates` sheet.

### #2 Export "rows to fix" from the overview
- Button "Xuất danh sách dòng cần sửa" builds (in the Web Worker) an Excel file `CKTT_can_sua.xlsx`, one row per problem: source row number,
  customer, document number, field, value, problem (Vietnamese): missing required field, no level for (code, method), payment period below every
  level, look-alike spelling (with the suggested canonical value), no discount rate. Values written as text through the existing escaping rule.

### #3 "Các kỳ đã lưu" page
- A view (button "Các kỳ đã lưu" in the app bar) with a table: name, period, saved date, rows, customers, total eligible, eligible per tier
  (from `RunSummary`), actions Mở / Xuất / Xóa; sort by period or saved date; search by name; "Xóa toàn bộ" moves into this page. The old
  horizontal bar is removed.

### #4 Full customer table in the results
- Replaces the top-10 table: all customers, search (code or name), filters (branch, seasonal code), sortable columns (eligible per tier, total,
  final amount when rates exist), 50 per page; clicking a row opens the debug view for that customer.

### #5 Shorter overview with a data-quality score
- Each value table shows the first 10 values with "Xem thêm" (keeps the 200 cap). A score at the top: green (no blocking issue), yellow
  (warnings: look-alikes, missing optional fields), red (rows that validation will reject above 5 % of rows, or no level coverage for a pair).
  The score is advice; "Tính toán" stays enabled.

### #6 Merge look-alike spellings, after user confirmation
- In the overview, each look-alike group (seasonal code, sales method, branch) offers "Gộp…". A confirmation dialog lists the spellings with row
  counts, lets the user pick the canonical value (default: most frequent) and warns: "Kết quả sẽ khác với khi không gộp; thay đổi được ghi lại trong
  kỳ." Nothing changes without "Xác nhận gộp".
- Confirmed merges are sent with `calculate` (`merges: {field, from[], to}[]`) and applied in the worker to the parsed data **before** validation
  (no edit of the user's file). The overview is recomputed after merging so the user sees the effect before calculating. The merges are stored in
  `meta`, shown as a banner in the preview ("Đã gộp N cách viết"), and exported in a `Merges` sheet.
- Without merges the pipeline is unchanged (`tests/parity.test.ts` stays green).

## Constraints
- No change to the Worker API or D1 schema; everything new lives in the browser and the existing `meta` chunk (meta stays within the existing
  1.4 MB chunk cap; rates and merges are small).
- No change to calculated bonus_1/2/3 without user-confirmed merges; parity test unchanged.
- `.kiro/steering.md` rules; no new dependencies; heavy work (parse, merge, calculate, both exports) in the Web Worker.
- Parser limits apply to the new sheet (already counted in the sheet cap); rate cells are numbers or numeric text.

## Security
No new endpoint, storage, secret or network flow, so the safety floor is not triggered and there is no design gate. Points for the code-level
security review: the new sheet is untrusted input (bounds, numeric validation, no formula output), merge values are user-chosen strings from the
file (rendered as React text, escaped on export), exported problem list carries cell values (formula escaping).

## Test strategy
- Rates: parsing (header, wildcards, case/space, invalid and duplicate rows, absent sheet), precedence, rounding (half away from zero, negative
  never happens but guarded), equality with the Flutter formula for a single `*,*` row on `data/input.xlsx` (compute expected independently in the
  test), rows without rate counted.
- Export: Summary/Result columns present only with rates; values equal the computed finals; Merges sheet.
- Issues export: one row per problem with the right reason, counts equal the overview's numbers on `data/input.xlsx`.
- Merges: applied before validation; FIFO groups merge (e.g. `hethu2024` rows join `HETHU2024`); overview recomputed; without merges parity green.
- UI: confirm dialog required (no merge on cancel), banner, run list page (sort, search, actions), customer table (search, filter, sort,
  pagination, row click → debug), overview "Xem thêm" and score, rates shown in preview and debug.
- Browser E2E (`scripts/e2e/run.mjs`) extended: a workbook with `bonus_rates` (generated in the test from `data/input.xlsx` plus the sheet),
  confirm a merge, check final totals, export, run list page.

## Risks
- Rate precedence surprises: shown explicitly per row in the debug view and per customer in the table.
- Merging changes numbers: guarded by explicit confirmation, recorded in the run and the export.
- Overview recompute after merge on 32k rows: runs in the worker (profile takes well under a second).
