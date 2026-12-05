# LOGIC CALCULATE — Thuật toán tính toán thưởng

## Tổng quan

```
src/core/
  ├── parse.ts           → parseExcel: Import 3 sheets (Data, level_config, holiday_config)
  ├── parse.ts           → parseNumber, parseDate, changeDateByHolidays
  ├── types.ts           → Data types
  ├── validate.ts        → validateRow: Check required fields, match level
  ├── build-results.ts   → buildResults: Create result rows, assign types, payment due dates
  ├── sort.ts            → sort: Sort key (customer → branch → seasonal → type → paymentDueDate → amount)
  ├── dartSort.ts        → dartSort: Dart's unstable sort (for parity, non-deterministic tie-breaking)
  ├── fifo.ts            → fifo: FIFO consumption, bonus_1/2/3 assignment, matching detail
  ├── pipeline.ts        → Orchestrate: parse → validate → build → sort → fifo
  └── [helpers]          → dates, holidays, reconciliation

src/excel/
  ├── parse.ts           → read-excel-file: Parse xlsx input
  ├── write.ts           → write-excel-file: Export 3 sheets (Summary, Result, Matching Detail)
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

## Bước 6: Export

File: `src/excel/write.ts`

3 sheets:

**Sheet 1: Summary**
- Grouped by customerCode
- Columns: customerCode, customerName, totalIncrease, totalDecrease, bonus_1, bonus_2, bonus_3, (optional: final_bonus if rates provided)

**Sheet 2: Result**
- 1 row per input record (increase or decrease)
- Columns: documentDate, documentNumber, type (increase/decrease), bonus_1, bonus_2, bonus_3, ...

**Sheet 3: Matching Detail**
- 1 row per match (increase ↔ decrease pair)
- Columns: increaseDocNumber, decreaseDocNumber, decreaseDate, amountMatched, bonusTier

**Export escaping** (prevent formula injection):
- Cells starting with `=`, `+`, `-`, `@`, tab, CR, LF are written as explicit String cells
- Library emits them as shared strings (`<t>` in XML), never as `<f>` (formulas)
- Numbers are never changed
- No leading apostrophe (would be visible and alter data)

---

## Bước 7: Per-customer trace (debug view)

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
6. **Summaries**: level_config row count + seasonal codes (capped at 50); holiday_config count + date range

**Security**: No cell content is sent to the server. Overview carries only aggregates (counts, value lists) and comes from the user's own file in their browser.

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
