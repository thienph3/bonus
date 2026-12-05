# LOGIC CALCULATE — Thuật toán tính toán thưởng

## Tổng quan

```
src/core/
  ├── parse.ts           → parseExcel: Import 3 sheets (Data, level_config, holiday_config)
  ├── parse.ts           → parseNumber, parseDate, changeDateByHolidays
  ├── types.ts           → Data types
  ├── rates.ts           → readBonusRates: Import optional bonus_rates sheet (tỷ lệ % chiết khấu)
  ├── validate.ts        → validateRow: Check required fields, match level
  ├── build-results.ts   → buildResults: Create result rows, assign types, payment due dates
  ├── sort.ts            → sort: Sort key (customer → branch → seasonal → type → paymentDueDate → amount)
  ├── dartSort.ts        → dartSort: Dart's unstable sort (for parity, non-deterministic tie-breaking)
  ├── merge.ts           → applyMerges: Apply user-confirmed look-alike merges before pipeline
  ├── fifo.ts            → fifo: FIFO consumption, bonus_1/2/3 assignment, matching detail
  ├── issues.ts          → buildIssueRows: Export issues (missing fields, no level, look-alikes, no rates)
  ├── pipeline.ts        → Orchestrate: parse → validate → build → sort → fifo → compute finals
  └── [helpers]          → dates, holidays, reconciliation

src/excel/
  ├── parse.ts           → read-excel-file: Parse xlsx input
  ├── read.ts            → readBonusRates: Parse bonus_rates sheet, validate rates
  ├── write.ts           → write-excel-file: Export 3–4 sheets (Summary, Result, Matching Detail, Merges)
  ├── writeSummary.ts    → buildSummaryRows: Include final_bonus_* columns when rates exist
  ├── exportHelpers.ts   → buildIssuesWorkbook: Issues export (CKTT_can_sua.xlsx)
  └── limits.ts          → Enforce upload size, uncompressed, ratio, sheet, row, cell limits

src/worker/
  ├── index.ts           → Router: /api/login, /api/logout, /api/me, /api/runs*
  ├── auth.ts            → Login, session verify, config rules fail-closed
  ├── runs.ts            → GET /api/runs, POST /api/runs, PUT chunks, GET chunks, DELETE
  └── migrations/        → D1 schema (runs, run_chunks, login_failures)
```

Tất cả computation chạy trong Web Worker (không block main thread). Chỉ FIFO chạy ở client-side; Worker là storage API.

---

## Bước 0: Chuẩn bị (Parser limits)

File: `src/excel/limits.ts`

Kiểm tra trước parsing (`src/excel/limits.ts`):
- Upload ≤ 64 MiB; chỉ `.xlsx`; magic bytes `PK\x03\x04`
- Tỷ lệ nén ≤ 100:1; tổng dung lượng giải nén (khai báo và thực tế, đếm khi stream) ≤ 1 GiB
- Sheets ≤ 20

Rút gọn trước khi phân tích (`src/excel/slim.ts`, `slimRows.ts`): một lần stream qua file, chỉ giữ workbook, shared strings,
styles, `level_config`, `holiday_config` và sheet `Data` **chỉ với các cột A–Q** (app không đọc cột khác). Dòng ≤ 30, dòng không
chắc có dữ liệu ở A–Q, hoặc dòng có markup bất thường được giữ nguyên, nên giá trị A–Q và vị trí dòng trống không đổi (test so sánh
trên `data/input.xlsx`). Giới hạn khi rút gọn: mỗi phần không phải Data ≤ 128 MiB, một dòng ≤ 1 Mi ký tự, ≤ 400.000 thẻ dòng,
Data đã rút gọn ≤ 256 Mi ký tự; các sheet phải trỏ tới các phần khác nhau.

Sau khi đọc: Data ≤ 200.000 dòng dữ liệu, `level_config`/`holiday_config` ≤ 10.000 dòng, ô ≤ 1.000 ký tự.
Đo thực tế (Edge): file 35,5 MB / 116.672 dòng đọc 7 s; file 56,8 MB / 188.593 dòng đọc 12 s.

Nếu vượt limit: dừng, hiện thông báo tiếng Việt kèm giới hạn (`src/excel/limitMessage.ts`), không phân tích tiếp.

---

## Bước 1: Parse

File: `src/excel/parse.ts`, `src/core/parse.ts`

**Sheet selection** (`read-excel-file`):
- Read sheet by name: `'Data'`, `'level_config'`, `'holiday_config'`
- Cell types: string, number, Date (UTC midnight), null

### Data sheet

Header detection (rows 0-29): First row with ≥17 non-null/non-empty cells.
Columns A–Q (0–16 indices) only. Rows until first all-empty row.

```
parse: (row, columnIndex) {
  idx: parseNumber(row[0])
  documentDate: parseDate(row[1])
  documentNumber: String(row[2])
  description: row[3]
  correspondingAccount: row[4]
  increase: parseNumber(row[5])
  decrease: parseNumber(row[6])
  adjustIncrease: parseNumber(row[7])
  adjustDecrease: parseNumber(row[8])
  endAmount: parseNumber(row[9])
  seasonalCode: String(row[10]) ?? ''
  paymentPeriod: parseNumber(row[11])
  customerCode: String(row[12]) ?? ''
  customerName: row[13]
  branch: String(row[14]) ?? ''
  code: row[15]
  salesMethod: String(row[16]) ?? ''
}
```

### level_config sheet

Row 1+ (skip header). Columns: seasonalCode, salesMethod, paymentPeriod, paymentPeriod1/2/3, paymentDueDate1/2/3 (optional).

### bonus_rates sheet (tùy chọn)

**Yêu cầu**: Sheet này tùy chọn. Nếu có, nó chứa tỷ lệ % chiết khấu để tính tiền thưởng cuối cùng.

Columns: seasonalCode, salesMethod, rate_1, rate_2, rate_3 (percent, 0–100).

Parsing (`src/excel/read.ts`):
- Header detection (rows 0–29): First row with ≥5 non-null/non-empty cells.
- Rows until first all-empty row.
- Columns: (string) seasonalCode, (string) salesMethod, (number/text) rate_1, rate_2, rate_3
- Cell parsing (numbers or numeric text):
  - Blank or null → skip row (warning "Dòng thiếu tỷ lệ")
  - Number → use as-is
  - Text: "1,5" (comma decimal) → 1.5; "1.5" → 1.5; "0x10" or "1e1" → invalid (skip row)
  - Value not finite or outside 0–100 → skip row (warning "Tỷ lệ không hợp lệ")
- **Duplicate rows** (same seasonalCode + salesMethod): keep first, skip rest (warning "Dòng trùng")
- **Cap**: max 500 rows; rows after the first 500 are ignored with the warning "bonus_rates: hơn 500 dòng; chỉ đọc 500 dòng đầu"

**Wildcard matching**:
- `*` in seasonalCode or salesMethod is a wildcard
- Matching is case-insensitive and trimmed (same as level matching in `validate.ts`)
- Precedence: (sc, sm) exact → (sc, `*`) → (`*`, sm) → (`*`, `*`)
- O(1) lookup via pre-normalised Map (`src/core/rates.ts`: `buildRateMap` + `findRateFromMap`)

**Example**:

| seasonalCode | salesMethod | rate_1 | rate_2 | rate_3 |
|---|---|---|---|---|
| HETHU2024 | Bán mặt | 2 | 1 | 0.5 |
| HETHU2024 | * | 1 | 0.5 | 0.2 |
| * | * | 1 | 0.5 | 0.2 |

For (HETHU2024, Bán mặt) → use row 1 (exact match).
For (HETHU2024, Online) → use row 2 (code exact, method wildcard).
For (HE2025, Online) → use row 3 (`*,*`).

### holiday_config sheet

Column A: parseDate. Rows where date is null are skipped.

---

## Bước 2: Pre-validate

File: `src/core/validate.ts`

Kiểm tra bắt buộc (errors, dừng calculate):
- documentNumber rỗng/null → invalid
- paymentPeriod null/negative → invalid
- seasonalCode rỗng → invalid
- salesMethod rỗng → invalid
- Không tìm level match → invalid with message

Warnings (không dừng):
- Duplicate documentNumber (cùng customer|branch|seasonal)
- Missing seasonal_code, salesMethod
- Trùng chứng từ trong cùng group

---

## Bước 3: Build result rows

File: `src/core/build-results.ts`

```
type = 1 (increase) | 0 (decrease) | -1 (invalid)

bonusIncrease    = adjustIncrease
nonBonusIncrease = increase - adjustIncrease
bonusDecrease    = decrease - adjustDecrease
nonBonusDecrease = adjustDecrease
```

Payment due dates (only for type=1, increase rows):
- Priority: use `level.paymentDueDate_1/2/3` if available
- Fallback: `documentDate + paymentPeriod_1/2/3` (days)
- Apply holiday adjustment: shift forward while date in holidays (max 1000 iterations)

---

## Bước 3b: Apply merges (nếu có)

File: `src/core/merge.ts`

Nếu người dùng xác nhận gộp các cách viết trùng lặp trong tổng quan, gọi `applyMerges(data, merges)` trước pipeline:
- Thay thế tất cả spellings gốc (from[]) thành spelling chính tắc (to)
- Áp dụng trên 3 field: seasonalCode, salesMethod, branch
- Matching: case-insensitive + trimmed (giống level matching)
- Nếu `merges.length === 0`: không thay đổi (parity guaranteed)

Kết quả: ImportData với các spelling đã được unify. Merges được lưu vào `meta` và xuất trong sheet Merges.

---

## Bước 3c: Compute final amounts (nếu có bonus_rates)

File: `src/core/rates.ts`, `src/core/pipeline.ts`

Nếu có tỷ lệ % chiết khấu, tính **tiền thưởng cuối cùng** cho từng khách hàng:

```
final_bonus_N = round(sum_bonus_N * rate_N / 100)
final_total = final_bonus_1 + final_bonus_2 + final_bonus_3
```

Rounding: half away from zero (Dart `num.round()`) — `Math.sign(n) * Math.floor(Math.abs(n) + 0.5)`.

Matching: Mỗi dòng được so khớp với tỷ lệ % dựa trên (seasonalCode, salesMethod); nếu không tìm thấy → không tính final amount cho dòng đó (warning "N dòng không có tỷ lệ %").

Kết quả: `PipelineRow.rateKey`, `final1`, `final2`, `final3`, `finalTotal` được lưu và xuất.

---

## Bước 4: Sort

File: `src/core/sort.ts`, `src/core/dartSort.ts`

Sort key (applied in order):

1. `customerCode` (asc, alphabetical)
2. `branch` (asc)
3. `seasonalCode` (asc)
4. `type`: 0 (decrease) before 1 (increase)
5. `paymentDueDate` (asc)
6. amounts (DESC): bonusIncrease, nonBonusIncrease, bonusDecrease, nonBonusDecrease

**Tie-breaking**: When comparing strings with equal code-unit values, **use Dart's unstable sort** (`dartSort.ts`). This ensures exact parity with the Dart app. Example: if two rows have the same sort key but differ only in original row number, tie order depends on `dartSort`, not JS's stable `Array.prototype.sort`.

---

## Bước 5: FIFO Bonus Calculation

File: `src/core/fifo.ts`

Chạy trong Web Worker (heavy computation).

### Group processing

Mỗi nhóm (customerCode, branch, seasonalCode) có stack riêng. Reset stack khi nhóm đổi.

### Decrease (type=0) → Push vào stack

```
{subType: 'bonus'|'nonBonus', amount, date, doc}
```

Chỉ push 1 item (bonus nếu bonusDecrease > 0, else nonBonus). Nếu cả bonusDecrease và nonBonusDecrease > 0, behavior từ Dart app (see decisions.md "Decrease chỉ push 1 loại").

### Increase (type=1) → Consume stack (FIFO)

Lấy từ đầu stack. For each stack item:
- If item.subType = 'bonus' AND bonusIncrease > 0:
  - If item.date ≤ paymentDueDate_1 → bonus_1 = min(item.amount, bonusIncrease)
  - Else if item.date ≤ paymentDueDate_2 → bonus_2 = min(...)
  - Else if item.date ≤ paymentDueDate_3 → bonus_3 = min(...)
  - Reduce bonusIncrease, item.amount by matched amount; store matching detail
- If item.amount > 0 after: push back to stack
- If nonBonusIncrease > 0 AND item.subType = 'nonBonus': consume for nonBonusIncrease (no bonus)

### Matching Detail

Mỗi cặp đối trừ được lưu:
```
{
  increaseDocNumber: row.documentNumber,
  decreaseDocNumber: item.doc,
  decreaseDate: item.date,
  amountMatched: matched amount,
  bonusTier: 'bonus_1' | 'bonus_2' | 'bonus_3' | 'none'
}
```

### Reconciliation

Verify: totalPushed = totalConsumed + totalRemaining. Log if mismatch.

---

## Bước 6: Issues export (xuất danh sách dòng cần sửa)

File: `src/core/issues.ts`, `src/ui/exportHelpers.ts`

Nếu người dùng chọn "Xuất danh sách dòng cần sửa", app xây dựng workbook `CKTT_can_sua.xlsx` với những dòng có vấn đề:

**Columns**: sourceRow, customerCode, documentNumber, field, value, problem

**Problem types** (tiếng Việt):
- "Thiếu trường bắt buộc" (documentNumber, paymentPeriod, seasonalCode, salesMethod)
- "Không có cấu hình cấp độ cho cặp này" (không tìm level config)
- "Kỳ hạn thấp hơn mọi cấp độ" (paymentPeriod < tất cả tier periods)
- "Cách viết giống: gợi ý "canonical"" (look-alike spellings trước gộp)
- "Không có tỷ lệ % chiết khấu" (nếu có sheet bonus_rates, dòng không khớp bất kỳ tỷ lệ nào)

---

## Bước 7: Export

File: `src/excel/write.ts`, `src/excel/writeSummary.ts`

**3–4 sheets**:

**Sheet 1: Summary**
- Grouped by customerCode
- Columns: customerCode, customerName, totalIncrease, totalDecrease, bonus_1, bonus_2, bonus_3
- **Nếu có bonus_rates**: thêm cột `final_bonus_1`, `final_bonus_2`, `final_bonus_3`, `final_total`, `rate_key` (tỷ lệ áp dụng)

**Sheet 2: Result**
- 1 row per input record (increase or decrease)
- Columns: documentDate, documentNumber, type (increase/decrease), bonus_1, bonus_2, bonus_3, ...
- **Nếu có bonus_rates**: thêm cột `rate_1`, `rate_2`, `rate_3` (tỷ lệ áp dụng cho dòng)

**Sheet 3: Matching Detail**
- 1 row per match (increase ↔ decrease pair)
- Columns: increaseDocNumber, decreaseDocNumber, decreaseDate, amountMatched, bonusTier

**Sheet 4: Merges** (nếu có gộp cách viết)
- Columns: field, từ (from), thành (to)
- Ghi lại tất cả các gộp được thực hiện

**Export escaping** (prevent formula injection):
- Cells starting with `=`, `+`, `-`, `@`, tab, CR, LF are written as explicit String cells
- Library emits them as shared strings (`<t>` in XML), never as `<f>` (formulas)
- Numbers are never changed
- No leading apostrophe (would be visible and alter data)

---

## Bước 8: Data overview (before calculation)

File: `src/core/profile.ts`, `src/ui/overview/OverviewView.tsx`

Before calculating, `profileData(ImportData)` builds a data overview:

1. **Basic counts**: rows, distinct customers, branches, min/max document date, total increase/decrease
2. **Field value lists** (capped at 200 per field):
   - For each text field (seasonalCode, salesMethod, branch, correspondingAccount, paymentPeriod): distinct values sorted by count, plus "còn N giá trị khác" if overflow
   - Visible in UI: users can spot typos and gaps early
3. **Empty counts per required field**: rows where documentNumber/documentDate/paymentPeriod/seasonalCode/salesMethod/customerCode/branch are null/empty
4. **Look-alike detection**: Values that differ only by case or surrounding/inner spaces (e.g., "Bán mặt" vs "bán mặt ", "Bán mặt " vs "bán  mặt"). Grouped by normalized form (lowercase, spaces collapsed), showing up to 10 spellings per group, capped at 50 groups. Worded as "có thể trùng" (possible duplicates).
5. **Level coverage prediction**:
   - Pairs (seasonalCode, salesMethod) in data with no matching level in level_config
   - Rows where paymentPeriod is below all 3 tier periods for their pair
   - Uses same matching rules as `validate.ts` (case-insensitive)
   - Matches what validation will reject (tied together in test on `data/input.xlsx`)
6. **Rates found** (nếu có sheet bonus_rates):
   - Danh sách tỷ lệ: hiện 10 quy tắc đầu + "…còn N quy tắc"; cảnh báo đọc sheet: 20 đầu + "…còn N cảnh báo khác"
   - Cặp (seasonalCode, salesMethod) trong Data không có tỷ lệ
7. **Quality score** (điểm chất lượng):
   - **Green** (Tốt): Không có vấn đề chặn tính toán
   - **Yellow** (Cảnh báo): Có look-alikes, trường tùy chọn thiếu
   - **Red** (Nghiêm trọng): ≥5% dòng sẽ bị validation từ chối, hoặc không có cấp độ cho bất kỳ cặp nào
8. **Summaries**: level_config row count + seasonal codes (capped at 50); holiday_config count + date range

**Security**: No cell content is sent to the server. Overview carries only aggregates (counts, value lists) and comes from the user's own file in their browser.

---

## Bước 9: Per-customer trace (debug view)

File: `src/core/trace.ts`, `src/ui/debug/DebugPanel.tsx`, `src/ui/debug/TraceBody.tsx`

After calculation, `traceCustomer(rows, customerCode)` replays FIFO for one customer and returns step-by-step details:

1. **Sort position**: Each valid row gets `sortedIdx` (position in global FIFO sort). This is **new data** appended to PipelineRow; existing values unchanged.
2. **Groups**: Valid rows are grouped by (branch, seasonalCode) independently. Stack resets per group (groups are independent in FIFO).
3. **Replay per group**: For each group, replay FIFO in order of `sortedIdx`. For each row:
   - If type=0 (decrease): push onto stack
   - If type=1 (increase): consume stack FIFO, track each match and tier reason
4. **Output per step**:
   - Sort key values (customerCode, branch, seasonalCode, type, paymentDueDate, amounts)
   - **Stack before** (first ≤50 items): type, amount, date, doc
   - **Matches** (first ≤50): decrease doc, date, amount matched, tier (bonus_1/2/3/none), tier reason
   - **Stack after** (first ≤50 items): remaining unmatched decreases
   - Plus invalid/opening-balance rows listed separately

5. **Tier reason** (why bonus_1/2/3/none):
   - bonus_1: payment date ≤ due date 1 → "Ngày TT YYYY-MM-DD ≤ hạn mốc 1 YYYY-MM-DD → mốc 1"
   - bonus_2/3: same pattern
   - no bonus: "Phần không đủ ĐK thưởng" (non-bonus decrease), "Khoản giảm không phải thưởng" (non-bonus decrease), "Không có ngày thanh toán" (payment date null), "Quá cả 3 hạn: ngày TT YYYY-MM-DD > hạn cuối YYYY-MM-DD → không thưởng"

6. **UI pagination**: groups are shown 10 per page; inside a group the sort table and the FIFO steps are shown 100 per page (1,000 steps → 10 pages). Stack snapshots and matches show at most 50 items, invalid and opening-balance rows at most 100 lines.

7. **Incomplete flag**: If a saved run was created before this feature (rows lack `sortedIdx`), trace is incomplete. UI shows "Lưu lại kỳ để xem chi tiết".

**Parity**: The replay exactly reproduces row's bonus_1/2/3. Test checks every customer of `data/input.xlsx`: for each row, replayed = pipeline's. Using global `sortedIdx` ensures ties stay in original order (Dart's unstable sort; re-sorting a subset can order ties differently).

---

## Parity with Dart app

File: `tests/parity.test.ts`, `data/dart_reference.json.gz`

The TS port must match the Dart app exactly:
- Same parsing (but may read more rows if the Excel library behaves differently)
- Same sort key and dartSort behavior
- Same FIFO logic and bonus assignment
- Same matching detail rows
- Trace replay reproduces each row's bonus_1/2/3

Reference: `data/dart_reference.json.gz` (Dart app output on `data/input.xlsx`). Parity test reads it, compares row-by-row.

**Known library difference**: `read-excel-file` (TS) vs `spreadsheet_decoder` (Dart) may read different numbers of rows due to hidden rows and EOF handling. This is recorded in `docs/port-spec.md` §15.
