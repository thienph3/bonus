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

Kiểm tra trước parsing:
- Upload ≤ 20 MiB
- Magic bytes: `PK\x03\x04` (zip format)
- Uncompressed declared size ≤ 200 MiB
- Compression ratio ≤ 100:1 (from central directory)
- Sheets ≤ 20
- Data rows ≤ 100,000

Nếu vượt limit: stop, show error, không parse tiếp.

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

## Parity with Dart app

File: `tests/parity.test.ts`, `data/dart_reference.json.gz`

The TS port must match the Dart app exactly:
- Same parsing (but may read more rows if the Excel library behaves differently)
- Same sort key and dartSort behavior
- Same FIFO logic and bonus assignment
- Same matching detail rows

Reference: `data/dart_reference.json.gz` (Dart app output on `data/input.xlsx`). Parity test reads it, compares row-by-row.

**Known library difference**: `read-excel-file` (TS) vs `spreadsheet_decoder` (Dart) may read different numbers of rows due to hidden rows and EOF handling. This is recorded in `docs/port-spec.md` §15.
