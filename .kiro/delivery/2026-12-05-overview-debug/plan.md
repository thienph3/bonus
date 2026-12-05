---
depth: standard
---
# PO fixes, pre-calculation data overview, per-customer debug view

## Context
The PO review of web v1 (2026-12-04, summary in this plan's decisions.md) found UI labels and docs that mislead users, and
no way to inspect data before or after calculating. The owner asked for three things:
1. Fix the "Now" items of the PO review that do not change any number.
2. A **data overview before calculating**: many input fields are free text (mã vụ việc, hình thức bán, chi nhánh, TK đối
   ứng...), so users need to see the distinct values ("enum") and counts to spot typos and gaps early.
3. A **debug view after calculating** for one customer: how rows were sorted, how FIFO matched payments to sales, and why
   each tier was given.

Previous plan: `.kiro/delivery/2026-12-04-bonus-web/` (complete). Calculation results must not change:
`tests/parity.test.ts` stays green and unchanged.

## Decision

### 1. PO "Now" fixes (no number changes)
- Labels: "Tổng thưởng" → "Tổng tiền đủ điều kiện thưởng (chưa nhân %)"; "Records" → "Số dòng"; "Bonus 1/2/3" → "Đủ ĐK mốc 1/2/3";
  "Đẩy / Khấu trừ / Còn lại" → "Tổng thanh toán / Đã đối trừ thưởng / Còn lại"; other English UI words to Vietnamese.
- Remove the always-true "Đối soát ✓/✗" indicator (bug B1). The three totals stay, without a check mark.
- Show "Chỉ dùng cho sổ chi tiết TK 131 (phải thu khách hàng)" on the start screen and in the column guide.
- Warn before discarding an unsaved result (choose another file, Ctrl/Cmd+O, logout); browser `beforeunload` while an unsaved
  result is shown.
- `SaveRunDialog`: inline errors for an empty name and a period that is not `YYYY-MM`; default period = latest document month
  of the data (same rule as the export file name).
- Top-customers table shows the customer name next to the code.
- Docs: `docs/RUN_GUIDE.md` matches the real flow (manual "Lưu kỳ", no % input); README and the banner say the same thing about
  encryption ("Cloudflare mã hóa khi lưu trữ; ứng dụng không mã hóa thêm").
- Not in scope: fixing B2/B3/B4/B1 logic (owner decision pending), % input, other Next/Later items.

### 2. Data overview before calculating
- The worker flow splits into two steps: **parse** (read workbook → overview) and **calculate** (pipeline on the parsed data the
  worker keeps in memory). The UI gets a new AppState `overview` between `processing` and `preview`, with "Tính toán" and
  "Chọn file khác". Parsing errors still go to `error`.
- `src/core/profile.ts` (pure) builds the overview from `ImportData`:
  - Counts: rows, distinct customers, branches, date range (min/max document date), total increase/decrease.
  - For each text field used by the rules (seasonalCode, salesMethod, branch, correspondingAccount, paymentPeriod as a value list):
    distinct values with row counts, sorted by count, capped at 200 values per field (with "còn N giá trị khác").
  - Empty/missing counts per required field (documentNumber, documentDate, paymentPeriod, seasonalCode, salesMethod, customerCode, branch).
  - Look-alike hints: values that differ only by case or surrounding/inner spaces (e.g. "Bán mặt" vs "bán mặt ").
  - Level coverage: the (seasonalCode, salesMethod) pairs present in Data with no level in `level_config`, with row counts, and
    rows whose paymentPeriod is below every level's period for their pair. Matching uses the same rules as `validate.ts`
    (case-insensitive) so the overview predicts what validation will reject.
  - level_config and holiday_config summaries (row counts, seasonal codes, holiday date range).
- The overview carries no cell content beyond these aggregates and value lists, which come from the user's own file in their
  own browser; nothing is sent to the server.

### 3. Per-customer debug view after calculating
- `PipelineRow` gains `sortedIdx` (position in the global FIFO sort, `null` for rows not sorted). This field is new data, not a
  change to any existing value.
- `src/core/trace.ts` (pure): `traceCustomer(rows, customerCode)` takes the result rows, keeps that customer's valid rows,
  orders them by `sortedIdx` and replays the FIFO per group (customer, branch, seasonal), returning for each step: the row,
  its sort key values, the stack before and after, each match (payment doc, date, amount, tier) and the reason for the tier
  (payment date vs due dates 1/2/3, or "không thưởng: phần không đủ ĐK" / "quá hạn"). The replay must reproduce the row's
  bonus_1/2/3 exactly; a test checks this for every customer of `data/input.xlsx`. Using the global `sortedIdx` instead of
  re-sorting keeps tie order identical to the real run (Dart's sort is unstable; sorting a subset can order ties differently).
- Groups are independent in FIFO (the stack resets per group), so replaying one customer is exact.
- UI: a "Xem chi tiết khách hàng" action in the preview (search by code or name) opens a debug panel:
  sort table (thứ tự, loại, ngày CT, hạn TT, số tiền, sort key), a FIFO step list with stack before/after and matches,
  invalid/opening-balance rows listed separately with their messages, and a short legend explaining the sort key.
  Runs in the main thread on the result already in memory (one customer, at most a few thousand rows).
- Works for a saved run opened later when its rows have `sortedIdx`; runs saved before this change show "Lưu lại kỳ để xem chi tiết".

Rejected: computing the overview on the server (data stays in the browser); re-sorting a customer's rows for the trace (tie
order could differ from the real run); storing stack snapshots per row (large, and the replay is exact and cheap).

## Constraints
- No change to calculated numbers; `tests/parity.test.ts` and `data/dart_reference.json.gz` unchanged.
- Project rules in `.kiro/steering.md` (files ≤ 150 LOC, tests ≤ 200, ≤ 4 params, no row content in logs, heavy work off the
  main thread: parse/profile/calculate/export in the Web Worker; the trace for one customer may run on the main thread).
- No new dependencies.

## Design
Worker messages (`src/worker/messages.ts`): `parse {bytes, fileName}` → `progress` … → `parsed {overview}` | `error`;
`calculate {}` → `progress` … → `done {result}` | `error` (error `no_data` if nothing was parsed); `export` unchanged.
The old `run` message is removed; `useWorker` exposes `startParse(file)` and `startCalculate()`.

## Security
No new endpoint, storage, secret or network flow. The safety floor is not triggered (no auth, secrets, server-side data
handling or network exposure change), so there is no design gate; the code-level security review still runs. Points for that
review: overview and trace render user-provided text through React only (no `dangerouslySetInnerHTML`); value lists are capped;
no row content in logs.

## Test strategy
- `profile.test.ts`: distinct values and counts, cap and "còn N", empty counts, look-alike detection (case/space), level
  coverage matches what `validate.ts` rejects (compare on `data/input.xlsx`: rows predicted "no level" = rows validation marks
  with the no-level message).
- `trace.test.ts`: for every customer in `data/input.xlsx`, replayed bonus_1/2/3 per row equal the pipeline's; matches equal the
  pipeline's matching details for that customer, in order; tier reasons for synthetic cases (tier 1/2/3, none, non-bonus).
- Worker protocol tests (parse → parsed, calculate without parse → error, calculate → done) and UI tests for the overview state,
  the debug panel (search, sort table, steps), the unsaved-result warning, SaveRunDialog errors, new labels.
- Parity and round-trip tests unchanged and green.

## Risks
- A customer with thousands of rows makes a long debug page: paginate steps (e.g. 100 per page) per group.
- Look-alike detection can flag intended differences; it is a hint, worded as "có thể trùng".
- Level-coverage prediction drifting from validation: the test ties them together on the real file.
