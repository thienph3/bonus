# TypeScript Port Specification — CKTT Bonus Calculator

> **Purpose**: Exact behavioural reference so a TypeScript implementation reproduces the Dart app's output (`data/dart_reference.json.gz`, see §15; `data/result.xlsx` is historical, see §12)
> byte-for-byte (bonus_1/2/3 and every matching-detail row). Every rule cites the Dart source file and
> function. The port MUST preserve current behaviour including known bugs; do not fix them silently.

---

## Table of Contents

1. [Input Workbook Layout](#1-input-workbook-layout)
2. [Parsing Rules](#2-parsing-rules)
3. [Pre-validation](#3-pre-validation)
4. [Validation & Level Matching](#4-validation--level-matching)
5. [Type & Status Assignment](#5-type--status-assignment)
6. [Payment-Due-Date Rules](#6-payment-due-date-rules)
7. [Sort Key](#7-sort-key)
8. [FIFO Algorithm](#8-fifo-algorithm)
9. [Totals, Summary & UI Warnings](#9-totals-summary--ui-warnings)
10. [Export Workbook Layout](#10-export-workbook-layout)
11. [Chunked FIFO Service](#11-chunked-fifo-service)
12. [Historical output (result.xlsx), not the reference](#12-historical-output-resultxlsx-not-the-reference)
13. [Suspected Bugs / Surprises](#13-suspected-bugs--surprises)
14. [Open Questions](#14-open-questions)

---

## 1 Input Workbook Layout

Source: `import_parser.dart`: `parseExcelFile`

The workbook must contain exactly these sheet names (case-sensitive). The `spreadsheet_decoder` library
accesses them by name.

### 1.1 `Data` sheet

Header-detection algorithm (`import_parser.dart`: `_parseMainData`):

```
Scan rows[0]..rows[min(29, lastRow)].
For each row, count cells that are non-null and non-empty after trim.
The first row with count >= 17 is the header row.
startRow = headerIndex + 1  (the next row is the first data row)
Stop reading when a row is COMPLETELY empty (every cell null or blank).
```

Columns are **0-indexed** in the row array. Columns A–Q only are read (indices 0–16). Extra columns
to the right are **ignored**.

| Index | Excel Col | Vietnamese Header | Field name | Type |
|-------|-----------|-------------------|------------|------|
| 0 | A | STT | `idx` | `int?` via `parseNumber` |
| 1 | B | Ngày Ct | `documentDate` | `DateTime?` via `parseDate` |
| 2 | C | Số Ct | `documentNumber` | `String?` raw `.toString()` |
| 3 | D | Diễn giải | `description` | `String?` |
| 4 | E | Tk đối ứng | `correspondingAccount` | `String?` |
| 5 | F | Ps tăng | `increase` | `int?` via `parseNumber` |
| 6 | G | Ps giảm | `decrease` | `int?` via `parseNumber` |
| 7 | H | DC Tăng | `adjustIncrease` | `int?` via `parseNumber` |
| 8 | I | DC Giảm | `adjustDecrease` | `int?` via `parseNumber` |
| 9 | J | Số dư cuối kỳ | `endAmount` | `int?` via `parseNumber` |
| 10 | K | Mã vụ việc | `seasonalCode` | `String`, default `''` |
| 11 | L | Hạn thanh toán | `paymentPeriod` | `int?` via `parseNumber` |
| 12 | M | Mã đối tượng | `customerCode` | `String`, default `''` |
| 13 | N | Tên đối tượng | `customerName` | `String?` |
| 14 | O | Mã Dvcs | `branch` | `String`, default `''` |
| 15 | P | Mã | `code` | `String?` (formula result if formula cell) |
| 16 | Q | Hình Thức bán | `salesMethod` | `String`, default `''` |

Required vs optional:
- `seasonalCode`, `customerCode`, `branch`, `salesMethod`: required fields; fall back to `''` on
  null, never null in the data model.
- All other fields are nullable. Missing/empty amounts default to `0` in calculations.

Row-skip behaviour:
- If the entire row is empty → stop iteration (break).
- If any exception is thrown while parsing one row → `_skippedMainData++`, skip that row; log a
  warning if count > 0 (`import_service.dart`: `importFromExcel`).
- Rows where the spreadsheet_decoder returns `null` for `row[0]` after the header → skipped by
  the empty-row break.

### 1.2 `level_config` sheet

Source: `import_parser.dart`: `_parseLevels`

Row 0 is the header (skipped, `i = 1` is the first data row). Skip if `row[0]` is null.

| Index | Field | Type |
|-------|-------|------|
| 0 | `seasonalCode` | `String`, `row[0]?.toString() ?? ''` |
| 1 | `salesMethod` | `String`, `row[1]?.toString() ?? ''` |
| 2 | `paymentPeriod` | `int`, `parseNumber(row[2]) ?? 0` |
| 3 | `paymentPeriod1` | `int`, `parseNumber(row[3]) ?? 0` |
| 4 | `paymentPeriod2` | `int`, `parseNumber(row[4]) ?? 0` |
| 5 | `paymentPeriod3` | `int`, `parseNumber(row[5]) ?? 0` |
| 6 | `paymentDueDate1` | `DateTime?`, `parseDate(row[6])` (optional column) |
| 7 | `paymentDueDate2` | `DateTime?`, `parseDate(row[7])` (optional column) |
| 8 | `paymentDueDate3` | `DateTime?`, `parseDate(row[8])` (optional column) |

Columns 6–8 are **optional**: guard with `row.length > 6`, `> 7`, `> 8` before reading. If absent, the
fixed-date fields are `null` and period-based dates are used instead (see §6).

Exception handling: any exception on a level row → `_skippedLevels++`, skip that row.

### 1.3 `holiday_config` sheet

Source: `import_parser.dart`: `_parseHolidays`

Row 0 is the header (skipped). Only column A (index 0) is read as `parseDate(row[0])`. Rows where
`row[0]` is null, or `parseDate` returns null, are silently skipped.

---

## 2 Parsing Rules

Source: `parse_utils.dart`

### 2.1 `parseNumber(value: any) → int | null`

```
null → null
int  → return as-is
double → .round()   [NOTE: rounds half-up, NOT truncate — this was fixed from an earlier bug]
string:
  trim
  empty string → null
  double.tryParse(trimmed) → .round()
  parse failure → null
```

**Important**: `parseNumber` returns `int`, not `double`. Every amount in the system is an integer
(integer VND). There is NO floating-point in matching or bonus computation.

### 2.2 `parseDate(value: any) → DateTime | null`

Produces a **date-only** value: time-of-day is always stripped (midnight).

```
null                   → null
DateTime               → DateTime(value.year, value.month, value.day)
double | int (serial)  → Excel serial number conversion (see below)
string:
  trim
  empty string         → null
  DateTime.tryParse(str) succeeds (ISO 8601 with T)  → DateTime(year, month, day)
  try format 'dd/MM/yyyy'   (parseStrict)
  try format 'yyyy-MM-dd'   (parseStrict)
  try format 'yyyy-MM-dd HH:mm:ss' (parseStrict)
  try format 'dd-MM-yyyy'   (parseStrict)
  try format 'MM/dd/yyyy'   (parseStrict)
  all fail → null
```

**Excel serial conversion** (`parse_utils.dart`: `parseDate`):

```
base = Date(1899-12-30)
serial <= 0  → null
serial > 59  → base + serial days
serial <= 59 → base + (serial + 1) days
```

The asymmetry handles Excel's leap-year bug (Excel incorrectly treats 1900 as a leap year with serial
60 = "Feb 29, 1900"). Serials ≤ 59 are shifted up by one so they produce the correct calendar date.
Serials ≥ 61 are correct without adjustment (Excel numbering is off by exactly 1 from real dates for
those too, but `base = Dec 30, 1899` compensates).

**Timezone note**: Dart's `DateTime(year, month, day)` creates midnight in the **local timezone**. All
dates in the system — parsed dates, holiday sets, computed due dates — are midnight local time. The
TypeScript port MUST use **calendar-day integers (epoch-day = Unix-epoch-ms / 86400000, truncated)**
or UTC midnight so that date comparisons are equivalent to comparing calendar days. Using `Date.now()`
or wall-clock milliseconds without normalising to midnight will produce DST-sensitive results that
diverge from the reference.

Concretely: when comparing `decreaseDate <= paymentDueDate1` in the FIFO tier check, both values must
represent midnight of their respective calendar days (whether local or UTC, as long as it is consistent
throughout the pipeline).

### 2.3 `changeDateByHolidays(date: DateTime, holidaySet: Set<DateTime>) → DateTime`

Source: `parse_utils.dart`: `changeDateByHolidays`

```
if date == null → return null
current = date-only (strip time)
maxIter = 1000
while (current is in holidaySet) AND (maxIter > 0):
  current += 1 calendar day
  maxIter--
return current
```

The holiday set uses **date-only DateTime objects** (`DateTime(h.date.year, h.date.month,
h.date.day)` from `calculate_service.dart`: `calculate`). The comparison `holidaySet.contains(current)`
therefore works because both sides are midnight-local DateTime.

The function does **NOT** skip weekends — only dates explicitly present in the `holiday_config` sheet
are skipped. This behaviour is preserved intentionally (IMPROVEMENTS.md issue #5).

The cap of 1000 iterations is an edge-case guard; it practically never fires.

---

## 3 Pre-validation

Source: `pre_validation_service.dart`: `validate`

Runs after import, before calculate. **Non-blocking** — only logs warnings, never aborts.

For each `main_data` row in the run:

| Check | Counter |
|-------|---------|
| `documentNumber == null \|\| documentNumber.trim().isEmpty` | `missingDocNumber++` |
| `paymentPeriod == null` | `missingPaymentPeriod++` |
| `seasonalCode.trim().isEmpty` | `missingSeasonalCode++` |
| `salesMethod.trim().isEmpty` | `missingSalesMethod++` |
| duplicate `customerCode\|branch\|seasonalCode\|documentNumber` within run (see below) | `duplicateDocNumbers` |

**Duplicate detection**:
```
key = customerCode + '|' + branch + '|' + seasonalCode + '|' + documentNumber
docCounts[key]++
duplicates = entries where count > 1 AND key.split('|')[3] is not empty
duplicateDocNumbers = sum(count - 1) for each duplicate key
dupDocs = unique document numbers from duplicate keys (up to 5 for display)
```

Logged messages (emitted only if `hasIssues`):
```
"⚠️ Phát hiện {totalIssues} vấn đề:"
"   • {missingDoc} dòng thiếu số chứng từ"            (if missingDoc > 0)
"   • {missingPeriod} dòng thiếu kỳ hạn thanh toán"   (if missingPeriod > 0)
"   • {missingSeasonal} dòng thiếu mã vụ việc"         (if missingSeasonal > 0)
"   • {missingSales} dòng thiếu phương thức bán hàng"  (if missingSales > 0)
"   • {duplicateDocNumbers} chứng từ trùng lặp ({first 3 dupDocs joined by ", "}{...})"  (if duplicates exist)
"⚠️ Các dòng lỗi sẽ bị đánh dấu invalid khi tính toán."
```

If no issues: `"✅ Dữ liệu hợp lệ ({total} dòng)."`.

The `ValidationReport` struct returned:
```ts
interface ValidationReport {
  totalRecords: number;
  missingDocNumber: number;
  missingPaymentPeriod: number;
  missingSeasonalCode: number;
  missingSalesMethod: number;
  duplicateDocNumbers: number;   // sum of (count-1) per duplicate key
  duplicateDocs: string[];       // up to 5 doc numbers from duplicate keys
  hasIssues: boolean;
  totalIssues: number;           // sum of all 5 counters
}
```

---

## 4 Validation & Level Matching

Source: `calculate_validator.dart`: `validateAndMap`
Called from `calculate_service.dart`: `calculate` (Phase 1)

### 4.1 Level pre-sort

Before calling `validateAndMap`, levels are sorted:

```
sort: seasonalCode ASC → salesMethod ASC → paymentPeriod DESC
```

(`calculate_service.dart`: `calculate`, `sortedLevels` construction)

### 4.2 Per-row validation

For each row, errors are accumulated in order:

| Condition | Error message |
|-----------|---------------|
| `documentNumber == null \|\| documentNumber.trim().isEmpty` | `"Document number is empty"` |
| `paymentPeriod == null` | `"Payment period is null"` |
| `paymentPeriod < 0` (only if paymentPeriod is non-null) | `"Payment period must be >= 0"` |
| `seasonalCode.trim().isEmpty` | `"Missing seasonal_code"` |
| `salesMethod.trim().isEmpty` | `"Missing sales_method"` |

If errors exist: `status = 'invalid'`, `message = errors.join('; ')`. Level matching is **skipped**.

If no errors: iterate sorted levels to find the first match:
```
for level in sortedLevels:
  if   seasonalCode.toLowerCase() == level.seasonalCode.toLowerCase()
  AND  salesMethod.toLowerCase()  == level.salesMethod.toLowerCase()
  AND  (paymentPeriod ?? 0) >= level.paymentPeriod:
    matched → status = 'valid', levelId = level.id
    break
```

If no level matched: `status = 'invalid'`, `message = 'No matching level config'` (empty message set
to this string; note: `status` stays 'invalid', NOT changed back to 'valid').

### 4.3 Duplicate document number warning (appended, not blocking)

After validation and level matching, if the row's document number belongs to a duplicate key:
```
key = customerCode + '|' + branch + '|' + seasonalCode + '|' + documentNumber.trim()
if key in duplicateKeys:
  warn = 'Duplicate documentNumber: ' + documentNumber.trim()
  message = (message.isEmpty ? warn : message + '; ' + warn)
```

This appends to whatever `message` was. Status is **NOT changed** — a duplicate-only row retains
`status = 'valid'`.

The `duplicateKeys` set is built in `validateAndMap` itself (the same logic as §3 but re-computed
independently from pre-validation).

---

## 5 Type & Status Assignment

Source: `calculate_result_builder.dart`: `buildResultRows`

### 5.1 Amount derivation

```
bonusIncrease    = adjustIncrease  ?? 0
nonBonusIncrease = increase        ?? 0  -  bonusIncrease
bonusDecrease    = decrease        ?? 0  -  (adjustDecrease ?? 0)
nonBonusDecrease = adjustDecrease  ?? 0
```

All inputs default to `0` when null (`data.increase ?? 0`, etc.).

### 5.2 Type assignment

```
if bonusDecrease > 0 OR nonBonusDecrease > 0 → type = 0  (decrease / payment)
else if bonusIncrease > 0 OR nonBonusIncrease > 0 → type = 1  (increase / invoice)
else → type = -1  (zero amounts)
```

### 5.3 Opening-balance override

Applied **only** when `type == -1` AND `calcStatus == 'valid'` (a valid row with zero amounts):

```
groupKey = customerCode + '|' + branch + '|' + seasonalCode
isFirstOrGroupChange = (rowIndex == 0 OR groupKey != previousGroupKey)
prevGroupKey = groupKey  ← updated unconditionally, every row (including invalid rows)

if calcStatus == 'valid':
  if isFirstOrGroupChange:
    calcStatus = 'opening_balance'
    calcMessage = 'Số dư đầu kỳ'
  else:
    calcStatus = 'invalid'
    calcMessage = 'Không có phát sinh'
```

The `isFirstOrGroupChange` check uses `rowIndex` in the **original import order** (the `datas` list),
NOT in sorted order. The `prevGroupKey` is updated for every row — including rows that are already
invalid — so the group boundary detection respects all rows, not just valid ones.

### 5.4 `calculateStatus` values

| Value | Meaning |
|-------|---------|
| `'valid'` | Passed validation, matched a level, included in FIFO |
| `'invalid'` | Failed validation, no level match, or zero-amounts non-first row |
| `'opening_balance'` | Zero-amount first row of a group (excluded from FIFO) |

---

## 6 Payment-Due-Date Rules

Source: `calculate_result_builder.dart`: `buildResultRows`

### 6.1 `paymentDueDate` (sort key, all rows)

```
if documentDate != null:
  paymentDueDate = documentDate + (paymentPeriod ?? 0) days
else:
  paymentDueDate = DateTime(1900, 1, 1)
```

**No holiday adjustment.** Used only for sorting (§7) and stored in results.

### 6.2 `paymentDueDate1/2/3` (bonus tier deadlines, increase rows only)

Computed **only** when `type == 1 AND level != null`:

```
pdd1 = level.paymentDueDate1  (fixed date if present)
     ?? documentDate + level.paymentPeriod1 days
     ?? DateTime(1900, 1, 1)   (if documentDate is null)

pdd2 = level.paymentDueDate2  (fixed date if present)
     ?? documentDate + level.paymentPeriod2 days
     ?? DateTime(1900, 1, 1)

pdd3 = level.paymentDueDate3  (fixed date if present)
     ?? documentDate + level.paymentPeriod3 days
     ?? DateTime(1900, 1, 1)
```

Then apply holiday adjustment:
```
pdd1 = changeDateByHolidays(pdd1, holidaySet)
pdd2 = changeDateByHolidays(pdd2, holidaySet)
pdd3 = changeDateByHolidays(pdd3, holidaySet)
```

Fixed dates (`level.paymentDueDate1/2/3`) take priority over period-based dates. The fixed date is
still subject to holiday adjustment.

For all other rows (type 0, type −1, or type 1 with invalid status/no level):
`paymentDueDate1 = paymentDueDate2 = paymentDueDate3 = null`.

---

## 7 Sort Key

Source: `calculate_service.dart`: `_getSortedValidResults`

Applied to the set of rows where `calculateStatus == 'valid' AND type > -1` (types 0 and 1 only).

```
1. customerCode         ASC  (lexicographic)
2. branch               ASC
3. seasonalCode         ASC
4. type                 ASC  (0 = decrease, 1 = increase → decreases sort before increases)
5. paymentDueDate       ASC  (null-safe: null → DateTime(1900, 1, 1))
6. bonusDecrease        DESC
7. nonBonusDecrease     DESC
8. bonusIncrease        DESC
9. nonBonusIncrease     DESC
```

The `paymentDueDate` used here is the one computed in §6.1 — `documentDate + paymentPeriod`. It is
computed for BOTH decrease and increase rows. This means payments (type=0) are ordered by their own
payment deadline, not by document date alone. See §13 (Suspected bugs) for analysis.

The resulting sorted indices are stored in `results.sortedIdx` (0-based).

---

## 8 FIFO Algorithm

Source: `calculate_fifo.dart`: `computeFifo`

### 8.1 Input format

```ts
interface FifoInput {
  results: Array<{
    id: string;
    mainDataId: string;
    type: 0 | 1;
    bonusDecrease: number;        // int
    nonBonusDecrease: number;     // int
    bonusIncrease: number;        // int
    nonBonusIncrease: number;     // int
    paymentDueDate1: number | null;  // epoch-ms (or null)
    paymentDueDate2: number | null;
    paymentDueDate3: number | null;
  }>;
  dataMap: Record<string, {       // keyed by mainDataId
    customerCode: string;
    branch: string;
    seasonalCode: string;
    documentNumber: string | null;
    documentDate: number | null;  // epoch-ms (or null)
  }>;
}
```

The `results` array is in sort order from §7. The `dataMap` is indexed by `mainDataId`.

### 8.2 Group reset

```
curCust = '', curBranch = '', curSeason = '', stack = []

for each result r:
  d = dataMap[r.mainDataId]
  if d.customerCode != curCust OR d.branch != curBranch OR d.seasonalCode != curSeason:
    curCust = d.customerCode
    curBranch = d.branch
    curSeason = d.seasonalCode
    stack = []     ← RESET on any group change
```

Groups are `(customerCode, branch, seasonalCode)`. The stack is reset whenever any component changes.

### 8.3 Skip condition

```
docNum = d.documentNumber
if docNum == null OR docNum == '':
  continue   ← skip this row entirely (no push, no consume, no matching-detail)
```

### 8.4 Decrease processing (type = 0)

```
if bonusDec > 0:
  pushAmt  = bonusDec
  subType  = 'bonus'
else:
  pushAmt  = nonBonusDec
  subType  = 'non_bonus'

stack.append({
  sub_type: subType,
  amount:   pushAmt,
  date:     d.documentDate,  ← epoch-ms int or null
  doc:      docNum,
})
totalPushed += pushAmt
```

**Critical**: only ONE item is pushed per decrease row, using either `bonusDec` or `nonBonusDec`
(never both). If `bonusDecrease > 0`, `nonBonusDecrease` is **silently discarded** (see §13).

### 8.5 Increase processing (type = 1)

```
amount  = (bonusInc > 0) ? bonusInc : nonBonusInc
isBonus = (bonusInc > 0)

while amount > 0 AND stack not empty:
  first = stack[0]
  mi = min(amount, first.amount)
  amount     -= mi
  first.amount -= mi
  totalConsumed += mi

  tier = 'none'
  if isBonus AND first.sub_type == 'bonus' AND first.date != null:
    d_epoch = first.date   (epoch-ms of decrease document date)
    if pdd1 != null AND d_epoch <= pdd1:  tier = 'bonus_1'; b1 += mi
    elif pdd2 != null AND d_epoch <= pdd2: tier = 'bonus_2'; b2 += mi
    elif pdd3 != null AND d_epoch <= pdd3: tier = 'bonus_3'; b3 += mi

  emit matching detail: {
    resultId:    r.id,
    increaseDoc: docNum,
    decreaseDoc: first.doc ?? '',
    decreaseDate: first.date,   (epoch-ms or null)
    amount:      mi,
    tier:        tier,
  }

  if first.amount <= 0:
    stack.removeFirst()

totalBonus += b1 + b2 + b3
```

**Tier check semantics** (`calculate_fifo.dart`: `computeFifo`):
- Both `d_epoch` (decrease date) and `pdd1/2/3` are epoch-ms integers.
- The comparison is `d_epoch <= pdd1`: the decrease payment date must be **on or before** the tier
  deadline.
- Tiers are checked in order 1→2→3; first match wins (else chain).
- A null `pdd` value means that tier does not apply (skipped).
- `tier = 'none'` when: `isBonus` is false, OR `first.sub_type != 'bonus'`, OR `first.date == null`,
  OR the date exceeds all three tier deadlines.

### 8.6 `beforeRemain` / `afterRemain`

For every row (type 0 or 1), recorded before and after the push/consume:
```
beforeStr = JSON.stringify(stack)   // snapshot before this row's operation
// ... process row ...
afterStr  = JSON.stringify(stack)   // snapshot after this row's operation
```

The JSON format uses epoch-ms integers for `date`, not date strings.

Stored in `results.beforeRemain` and `results.afterRemain`.

### 8.7 Return value

```ts
interface FifoResult {
  totalBonus: number;       // sum of all b1+b2+b3 across all rows
  totalConsumed: number;    // total amount consumed from the stack (all tiers incl. 'none')
  totalRemaining: number;   // sum of amounts still on stack at end of group (NOTE: computed only
                            //   at end of the LAST row; stack is never reset between groups in
                            //   computeFifo itself — groups are split by ChunkedFifoService)
  totalPushed: number;
  bonusUpdates: Array<{ id, b1, b2, b3, before, after }>;
  matchingDetails: Array<{ id, resultId, increaseDoc, decreaseDoc, decreaseDate, amount, tier }>;
}
```

**Important**: `totalRemaining` is computed as `stack.fold(0, (s, item) => s + item.amount)` at
the very end of iteration. Because `computeFifo` is called per-group by `ChunkedFifoService`, the
stack at the end IS the remaining for that group.

---

## 9 Totals, Summary & UI Warnings

Source: `calculate_service.dart`: `calculate`, `preview_loader.dart`: `loadPreviewData`

### 9.1 Stats returned from `calculate`

```ts
{
  total_records: number;    // count of valid type-0 and type-1 rows sent to FIFO
  total_bonus: number;      // sum of all b1+b2+b3 (from FIFO)
  total_pushed: number;     // sum(bonusDecrease + nonBonusDecrease) for type=0 valid rows
  total_consumed: number;   // sum(bonus1 + bonus2 + bonus3) across ALL result rows in DB
  total_remaining: number;  // total_pushed - total_consumed
}
```

### 9.2 Preview stats (overrides from DB)

The `loadPreviewData` function overwrites several fields with aggregated DB queries:

```ts
{
  total_records: number;    // COUNT(*) from results for this run
  total_customers: number;  // COUNT(DISTINCT customer_code) from main_datas
  opening_balance: number;  // SUM(CASE WHEN calculate_status = 'opening_balance' THEN 1 ELSE 0 END)
  total_bonus: number;      // SUM(bonus1) + SUM(bonus2) + SUM(bonus3)
  bonus_1: number;          // SUM(bonus1) across all results
  bonus_2: number;
  bonus_3: number;
  // inherited from calculate stats:
  total_pushed, total_consumed, total_remaining
}
```

`invalidCount` = rows where `calculateStatus NOT IN ('valid', 'opening_balance')`.

### 9.3 Top-20 preview records

Query: results with `bonus1 > 0 OR bonus2 > 0 OR bonus3 > 0`, ordered by `(bonus1+bonus2+bonus3) DESC`,
limit 20. Columns: `customer_code`, `document_number`, `bonus1`, `bonus2`, `bonus3`.

(`preview_loader.dart`: `loadPreviewData`)

### 9.4 Invalid reasons breakdown

If `invalidCount > 0`, group by `calculateMessage` and count, ordered by count DESC.
(`preview_loader.dart`: `loadPreviewData`)

### 9.5 UI warning display

Source: `preview_panel.dart`: `_buildWarnings`

Displayed when any of: `invalidCount > 0`, reconciliation mismatch, `opening_balance > 0`.

```
"⚠️ Cảnh báo"
"• {invalidCount} records không hợp lệ"      (or per-reason breakdown if available)
"• {opening} dòng số dư đầu kỳ (bỏ qua)"    (if opening > 0)
"• Reconciliation MISMATCH — kiểm tra lại dữ liệu"  (if !recon)
```

Reconciliation flag: `recon = (total_pushed == total_consumed + total_remaining)`. See §13 for why
this is always true in the current implementation.

---

## 10 Export Workbook Layout

Source: `export_service.dart`: `exportToExcel`, `export_builder.dart`: `buildExcelBytes`

The export workbook has **3 sheets**: `Summary`, `Result`, `Matching Detail`. The default `Sheet1` is
deleted after creation (`export_builder.dart`: `buildExcelBytes`).

Results are sorted by `originalIdx` ASC (import order) before export
(`export_service.dart`: `exportToExcel`).

### 10.1 `Result` sheet

Source: `export_builder.dart`: `_writeResults`

31 columns, header row at row 0, data rows starting at row 1.

| Column index | Header | Source | Cell type |
|---|---|---|---|
| 0 | `idx` | `main_data.idx` | `IntCellValue` or null |
| 1 | `document_date` | `main_data.documentDate` | `DateCellValue(year,month,day)` or null |
| 2 | `document_number` | `main_data.documentNumber` | `TextCellValue` or null |
| 3 | `description` | `main_data.description` | `TextCellValue` or null |
| 4 | `corresponding_account` | `main_data.correspondingAccount` | `TextCellValue` or null |
| 5 | `increase` | `main_data.increase` | `IntCellValue` or null |
| 6 | `decrease` | `main_data.decrease` | `IntCellValue` or null |
| 7 | `adjust_increase` | `main_data.adjustIncrease` | `IntCellValue` or null |
| 8 | `adjust_decrease` | `main_data.adjustDecrease` | `IntCellValue` or null |
| 9 | `end_amount` | `main_data.endAmount` | `IntCellValue` or null |
| 10 | `seasonal_code` | `main_data.seasonalCode` | `TextCellValue` |
| 11 | `payment_period` | `main_data.paymentPeriod` | `IntCellValue` or null |
| 12 | `customer_code` | `main_data.customerCode` | `TextCellValue` |
| 13 | `customer_name` | `main_data.customerName` | `TextCellValue` or null |
| 14 | `branch` | `main_data.branch` | `TextCellValue` |
| 15 | `code` | `main_data.code` | `TextCellValue` or null |
| 16 | `sales_method` | `main_data.salesMethod` | `TextCellValue` |
| 17 | `type` | `result.type` | `IntCellValue` or null |
| 18 | `payment_due_date` | `result.paymentDueDate` | `DateCellValue` or null |
| 19 | `bonus_decrease` | `result.bonusDecrease` | `IntCellValue` or null |
| 20 | `non_bonus_decrease` | `result.nonBonusDecrease` | `IntCellValue` or null |
| 21 | `bonus_increase` | `result.bonusIncrease` | `IntCellValue` or null |
| 22 | `non_bonus_increase` | `result.nonBonusIncrease` | `IntCellValue` or null |
| 23 | `payment_due_date_1` | `result.paymentDueDate1` | `DateCellValue` or null |
| 24 | `payment_due_date_2` | `result.paymentDueDate2` | `DateCellValue` or null |
| 25 | `payment_due_date_3` | `result.paymentDueDate3` | `DateCellValue` or null |
| 26 | `bonus_1` | `result.bonus1` | `IntCellValue` or null |
| 27 | `bonus_2` | `result.bonus2` | `IntCellValue` or null |
| 28 | `bonus_3` | `result.bonus3` | `IntCellValue` or null |
| 29 | `calculate_status` | `result.calculateStatus` | `TextCellValue` |
| 30 | `calculate_message` | `result.calculateMessage` | `TextCellValue` |

The cell type dispatch (`export_builder.dart`: `_writeResults`):
```
val is null    → empty cell
val is int     → IntCellValue(val)
val is DateTime → DateCellValue(year, month, day)
otherwise      → TextCellValue(val.toString())
```

No explicit number-format styles are set in the Dart code (the `excel` library writes integers and dates
in their default formats). Number formatting is display-only in the preview UI via `NumberFormat('#,###')`.

### 10.2 `Summary` sheet

Source: `export_builder.dart`: `_writeSummary`

Grouped by `customer_code` (from results). Sorted by `total_bonus DESC`.

**Without bonus rates** (default): 7 columns.
**With bonus rates** (`bonusRates` map provided): 11 columns.

| Index | Header | Computation |
|---|---|---|
| 0 | `customer_code` | Key from group | TextCellValue |
| 1 | `customer_name` | `r['customer_name'] ?? ''` for first row in group | TextCellValue |
| 2 | `records` | COUNT of result rows for this customer_code | IntCellValue |
| 3 | `bonus_1` | SUM(bonus_1) | IntCellValue |
| 4 | `bonus_2` | SUM(bonus_2) | IntCellValue |
| 5 | `bonus_3` | SUM(bonus_3) | IntCellValue |
| 6 | `total_bonus` | b1 + b2 + b3 | IntCellValue |
| 7 *(if rates)* | `final_bonus_1` | `round(b1 * pct_1 / 100)` | IntCellValue |
| 8 *(if rates)* | `final_bonus_2` | `round(b2 * pct_2 / 100)` | IntCellValue |
| 9 *(if rates)* | `final_bonus_3` | `round(b3 * pct_3 / 100)` | IntCellValue |
| 10 *(if rates)* | `final_total` | fb1 + fb2 + fb3 | IntCellValue |

Rates are passed as `{ pct_1: double, pct_2: double, pct_3: double }`. Final bonus uses
`.round()` (not truncate). `r` in this context refers to each result row (not the group).

**Grouping iterates the results list in its `originalIdx` order** and uses a `Map<String, {...}>`
accumulated in that order. Summary rows emit in the order of the `grouped.entries.toList()..sort`
call which sorts by `total_bonus DESC`.

### 10.3 `Matching Detail` sheet

Source: `export_builder.dart`: `_writeMatchings`

5 columns. Order of rows: same order as `matchingDetails` from the DB (insertion order, which is
FIFO processing order across all groups).

| Index | Header | Source | Cell type |
|---|---|---|---|
| 0 | `increase_doc` | `m.increaseDocNumber` | TextCellValue |
| 1 | `decrease_doc` | `m.decreaseDocNumber` | TextCellValue |
| 2 | `decrease_date` | `m.decreaseDate` (DateTime?) | DateCellValue or null |
| 3 | `amount` | `m.amountMatched` (int) | IntCellValue |
| 4 | `bonus_tier` | `m.bonusTier` (string) | TextCellValue |

---

## 11 Chunked FIFO Service

Source: `chunked_fifo_service.dart`: `ChunkedFifoService`

### 11.1 Purpose

Splits the global sorted result list into per-group chunks and calls `computeFifo` once per group.
This reduces peak memory and allows crash recovery, but **does not change the mathematical result**
compared to calling `computeFifo` on all rows at once, because:

1. Groups are independent (stack resets on group change).
2. `computeFifo` is called with exactly the rows that belong to one `(customerCode, branch,
   seasonalCode)` group, in the same order as the global sort.
3. Totals are summed across groups.

**Answer to spec requirement**: Yes, chunking **changes nothing** about the computed bonus values.
The parity test result will be identical whether you process groups one-by-one or all together.

### 11.2 Group extraction

```
groups: Map<string, Result[]>  // key = customerCode+'|'+branch+'|'+seasonalCode

for r in sortedResults:
  d = dataMap[r.mainDataId]
  key = d.customerCode+'|'+d.branch+'|'+d.seasonalCode
  groups[key].push(r)
```

Group order in the map preserves insertion order (which is the sort order from §7).

### 11.3 Data serialized to `computeFifo`

For each group, the input to `computeFifo` (`chunked_fifo_service.dart`: `_processGroup`):
```ts
// sr: array for results field
{ id, mainDataId, type, bonusDecrease, nonBonusDecrease, bonusIncrease, nonBonusIncrease,
  paymentDueDate1: epochMs | null, paymentDueDate2: epochMs | null, paymentDueDate3: epochMs | null }

// sd: dataMap field (only rows for this group)
{ customerCode, branch, seasonalCode, documentNumber, documentDate: epochMs | null }
```

### 11.4 Resume / crash recovery

The Dart implementation stores progress in a `fifo_progress` DB table. The TypeScript port runs
in a Web Worker (single execution, no crashes mid-flight), so this recovery mechanism is
**not needed** in the TS implementation. Run all groups sequentially to completion.

---

## 12 Historical output (`result.xlsx`), not the reference

> Superseded by §15: this file comes from an older Python version and a different input revision. The parity
> reference is `data/dart_reference.json.gz`. The layout below is kept for reference only.

The file `data/result.xlsx` has a single sheet `Sheet1` with **31,933 data rows** (+ 1 header).
It is a **raw database dump** (not the 3-sheet export format from `export_service.dart`).

### 12.1 Column layout (A–AI)

```
A  id              B  idx               C  document_date    D  document_number
E  description     F  corresponding_account  G  increase    H  decrease
I  adjust_increase J  adjust_decrease   K  end_amount       L  seasonal_code
M  payment_period  N  customer_code     O  customer_name    P  branch
Q  code            R  sales_method      S  main_data_id     T  level_config_id
U  sorted_idx      V  type              W  payment_due_date X  bonus_decrease
Y  non_bonus_decrease  Z  bonus_increase  AA  non_bonus_increase
AB  payment_due_date_1  AC  payment_due_date_2  AD  payment_due_date_3
AE  bonus_1  AF  bonus_2  AG  bonus_3
AH  before_remain  AI  after_remain
```

### 12.2 Date storage in result.xlsx

Dates in columns C, W, AB, AC, AD are stored as **Excel serial numbers** (integers). To convert
back: same `parseDate` formula from §2.2.

### 12.3 Known format divergence: `before_remain` / `after_remain`

Columns AH and AI contain the FIFO stack snapshot text. In the reference file these are stored as
**Python `repr()`** output (e.g., `[{'type': 'decrease', 'sub_type': 'bonus', 'amount': 96900000,
'date': datetime.date(2023, 12, 18)}]`), not JSON. The current Dart code uses `jsonEncode` which
produces proper JSON (e.g., `[{"sub_type":"bonus","amount":96900000,"date":1702832400000,"doc":"..."}]`).

**Implication**: the parity test should compare `bonus_1`, `bonus_2`, `bonus_3` (columns AE–AG) and
matching-detail rows, **not** `before_remain` / `after_remain` (which will differ in format). The
Dart code's JSON stack format also includes a `"doc"` key not present in the Python format.

### 12.4 Type distribution in result.xlsx

| `type` | Count |
|---|---|
| -1 | 1,904 |
| 0 | 13,135 |
| 1 | 16,894 |
| **Total** | **31,933** |

---

## 13 Suspected Bugs / Surprises

### B1 — Reconciliation indicator is always `true`
(`calculate_service.dart`: `calculate`, `preview_panel.dart`: `_buildSummaryCards`)

`total_remaining = total_pushed - total_consumed`. The UI check is:
```dart
final recon = stats['total_pushed'] == stats['total_consumed'] + stats['total_remaining'];
```
This is `P == C + (P - C)` which is **always true** by substitution. The reconciliation card
always shows "OK" regardless of actual FIFO balance.

The `consumed` value itself is computed as `SUM(bonus1 + bonus2 + bonus3)` from the DB (only bonus-
tier amounts), NOT the FIFO's `totalConsumed` (all consumed amounts including 'none' tier). These
are semantically different.

Port MUST reproduce this broken check exactly (always `true`).

### B2 — Decrease push discards nonBonusDecrease when bonusDecrease > 0
(`calculate_fifo.dart`: `computeFifo`)

```dart
final amt = bonusDec > 0 ? bonusDec : nonBonusDec;
stack.add({'sub_type': bonusDec > 0 ? 'bonus' : 'non_bonus', 'amount': amt, ...});
totalPushed += amt;
```

When `bonusDecrease > 0 AND nonBonusDecrease > 0`, only `bonusDecrease` is pushed. `nonBonusDecrease`
is silently discarded. This means less total amount is on the stack and `totalPushed` is understated.

Business confirmation is pending (IMPROVEMENTS.md issue #3, REVIEW.md issue #3). Port as-is.

### B3 — Holiday adjustment does not skip weekends
(`parse_utils.dart`: `changeDateByHolidays`)

The `while` loop only checks `holidaySet.contains(current)`. Saturdays and Sundays are NOT skipped
unless they are explicitly listed in the `holiday_config` sheet. If a due date falls on a weekend
that is not a holiday, it is **not adjusted**.

Port as-is (IMPROVEMENTS.md issue #5 marked "needs recheck").

### B4 — `paymentDueDate` computed for decrease rows, used as sort key
(`calculate_result_builder.dart`: `buildResultRows`, `calculate_service.dart`: `_getSortedValidResults`)

`paymentDueDate = documentDate + paymentPeriod` is computed for type=0 (decrease/payment) rows.
This date is used as the 5th sort key, meaning payments are sorted by their own payment deadline,
not by document date. The practical effect is that payments are FIFO-ordered by their due date, not
the date they were actually received.

Acknowledged in plan.md ("Known behaviour to preserve, then confirm with the owner"). Port as-is.

### B5 — `isFirstOrGroupChange` uses original import order, not sort order
(`calculate_result_builder.dart`: `buildResultRows`)

The `opening_balance` / `'Không có phát sinh'` decision is made during `buildResultRows` which
iterates `datas` in the **original import order**. If rows of the same `(customerCode, branch,
seasonalCode)` group are interleaved with other groups in the import file, each re-encounter of
the group restarts `isFirstOrGroupChange = true`.

Example: rows [A, B, A] where A and B are different groups. The second A row would have
`isFirstOrGroupChange = true` (since the previous row was B). If the second A row has zero amounts,
it gets `'opening_balance'` again, not `'Không có phát sinh'`.

### B6 — `computeFifo`'s `totalRemaining` only reflects the final group's remaining stack
(`calculate_fifo.dart`: `computeFifo`)

`computeFifo` is called per group by `chunked_fifo_service.dart`. The returned `totalRemaining` is
`stack.fold(0, sum of amounts)` at the very end. Since the stack is fully in one group per call,
this correctly reflects the remaining for that group. No bug here — the behaviour is correct — but
the field name is misleading in the context of the original non-chunked usage.

### B7 — `code` column may contain Excel formula results
(`import_parser.dart`: `_parseMainData`, column index 15)

Column P ("Mã") in the Data sheet appears to contain formula-generated concatenated strings (e.g.,
`CXVT202/12KHAGAC0001A03096900000`). The `spreadsheet_decoder` library returns the **computed
value** of formula cells. The TypeScript Excel library must behave the same way (return the computed
value, not the formula string). If the library returns the formula string instead, the `code` field
will not match the reference.

### B8 — `before_remain` JSON format in DB differs from result.xlsx reference
(`calculate_fifo.dart`: `computeFifo`, `calculate_writer.dart`: `writeFifoResults`)

Current Dart code stores stack as JSON with epoch-ms dates:
`[{"sub_type":"bonus","amount":96900000,"date":1702832400000,"doc":"CXVT202/12"}]`

The reference `result.xlsx` has Python `repr()` format with `datetime.date` objects:
`[{'type': 'decrease', 'sub_type': 'bonus', 'amount': 96900000, 'date': datetime.date(2023, 12, 18)}]`

The reference file was generated by an older codebase version or a Python export script. The TS port
should use proper JSON (matching the current Dart format), not the Python format in the reference.

---

## 14 Open Questions (resolved)

- **OQ-1 join key**: resolved. Rows are joined on `originalIdx` (import order), identical in Dart and TS (§15).
- **OQ-2 matching-detail reference**: resolved. The Dart app was run on `data/input.xlsx`; its matching details are in
  `data/dart_reference.json.gz` and are compared row by row (§15).
- **OQ-3 formula cells in column P**: `read-excel-file` returns the cached value of formula cells. `code` does not affect bonuses.
- **OQ-4 time zone**: resolved. The port uses epoch-days throughout; parity holds (§15).
- **OQ-5 level with paymentPeriod 0**: kept as is (it is current behaviour; changing it is a business decision).

---

*Last updated: document generated by reading all Dart source files from `debt_matching/lib/` and
inspecting `data/input.xlsx` and `data/result.xlsx`. Cite locations: `import_parser.dart`,
`import_service.dart`, `pre_validation_service.dart`, `calculate_validator.dart`,
`calculate_result_builder.dart`, `calculate_service.dart`, `calculate_fifo.dart`,
`chunked_fifo_service.dart`, `calculate_writer.dart`, `export_builder.dart`, `export_service.dart`,
`config_service.dart`, `template_service.dart`, `parse_utils.dart`, `error_utils.dart`,
`preview_loader.dart`, `preview_panel.dart`.*

---

## 15 Parity Result

**Run date**: 2026-12-04. **Verdict: exact parity with the Dart app.**

### Reference

`data/result.xlsx` is **not** a valid reference. It was produced by an older Python version (its stack snapshots are Python
`repr`) from a different revision of `input.xlsx`: 175 of its rows have no counterpart in the current input and 207 current
rows have none in it. Comparing against it cannot pass and says nothing about the port.

The reference is the Dart app itself: tag `flutter-final` was checked out in a temporary worktree and
`scripts/dart-reference/dump_reference_test.dart` ran `ImportService` + `CalculateService` on `data/input.xlsx` (Dart SDK 3.11.5,
in-memory Drift DB). Its output is stored as `data/dart_reference.json.gz` (per-row type, status, message, due dates,
bonus_1/2/3, every matching-detail row in order, and the run stats).

### Result (`tests/parity.test.ts`)

| Check | Dart | TypeScript |
|---|---|---|
| Rows | 31,965 | 31,965 (same `originalIdx` set) |
| Per-row type, status, message, due dates, bonus_1/2/3 | | 0 differences |
| Matching-detail rows (in order) | 26,377 | 26,377, 0 differences |
| total_bonus | 282,934,379,722 | 282,934,379,722 |
| total_pushed / total_remaining | 365,479,363,487 / 82,544,983,765 | same |

Pipeline time (readWorkbook + runPipeline, Node 22.23.1): about 2.4 s.

### What it took

1. **Dart's sort is not stable.** Dart's `List.sort` is a dual-pivot quicksort (insertion sort up to 32 elements). With
   JavaScript's stable sort, 81 rows whose sort keys tie (same customer, branch, season, type, due date and amounts)
   received their bonuses in a different order: same totals per tie group, different rows. `src/core/dartSort.ts` ports the
   Dart SDK algorithm exactly and is used for the result sort and the level sort. Input order to the sort is import order,
   as in Dart (SQLite rowid order).
2. **String comparison**: Dart `compareTo` compares UTF-16 code units; the level sort used `localeCompare`, now code-unit order.
3. **Run stats**: `total_pushed` is the sum of `bonusDecrease + nonBonusDecrease` over valid decrease rows (bug B1), not the
   FIFO-pushed amount.

### Known cosmetic difference

62 rows have an empty document number. Dart's `spreadsheet_decoder` returns `''`, `read-excel-file` returns `null`. Both are
treated as empty by validation and FIFO (all statuses, messages and bonuses match); in an export the cell is blank either way.
