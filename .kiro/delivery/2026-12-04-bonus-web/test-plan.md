# Test Plan — Bonus Web

Plan: `.kiro/delivery/2026-12-04-bonus-web/plan.md`
Port spec: `docs/port-spec.md`

Every bullet is one test.  IDs are stable; a gap means the range is reserved.
Synthetic amounts are integer VND; dates use `YYYY-MM-DD`; epoch-day = `(date − 1970-01-01).days`.

---

## Parity (data/input.xlsx → data/result.xlsx)

- T-001 | `tests/parity.test.ts` | Full-dataset parity: run `data/input.xlsx` through the TypeScript pipeline and compare every row's `bonus_1`, `bonus_2`, `bonus_3` against `data/result.xlsx` columns AE–AG. | Input: `data/input.xlsx` (13 sheets, 31,979 Data rows). Expected: 31,933 result rows with per-row `bonus_1`/`bonus_2`/`bonus_3` matching `data/result.xlsx`. | Traces to: plan.md "Parity gate", port-spec.md §12.

- T-002 | `tests/parity.test.ts` | Parity comparison key: rows are joined on `(idx, customer_code, branch, seasonal_code)` — not on the UUID `id` column which differs between runs. | Input: same as T-001. Expected: every join key in `result.xlsx` finds exactly one TS result row; no unmatched keys. | Traces to: port-spec.md §12 OQ-1, port-spec.md §12.1.

- T-003 | `tests/parity.test.ts` | Matching-detail parity: the total count of matching-detail rows produced by the TS pipeline matches the reference count derived from the bonus sums; each row has `{increaseDoc, decreaseDoc, decreaseDate, amount, tier}`. | Input: same as T-001. Expected: for every result row with `bonus_1 > 0` the sum of matching-detail `amount` where `tier = 'bonus_1'` equals `bonus_1`. Same for `bonus_2`, `bonus_3`. | Traces to: plan.md "Parity gate" ("every matching-detail row"), port-spec.md §8.5, port-spec.md §12 OQ-2.

---

## Parsing — parseNumber

- T-010 | `src/core/parse.test.ts` | `parseNumber(null)` returns `null`. | Input: `null`. Expected: `null`. | Traces to: port-spec.md §2.1.

- T-011 | `src/core/parse.test.ts` | `parseNumber(integer)` returns the integer unchanged. | Input: `96900000`. Expected: `96900000`. | Traces to: port-spec.md §2.1.

- T-012 | `src/core/parse.test.ts` | `parseNumber(double)` rounds using Dart's `.round()` (half away from zero): `2.5 → 3`, `-0.5 → -1`. | Input: `2.5`. Expected: `3`. Input: `-0.5`. Expected: `-1`. | Traces to: port-spec.md §2.1 "rounds half-up".

- T-013 | `src/core/parse.test.ts` | `parseNumber('')` returns `null`. | Input: `''` (empty string). Expected: `null`. | Traces to: port-spec.md §2.1.

- T-014 | `src/core/parse.test.ts` | `parseNumber('1234567.8')` rounds to `1234568`. | Input: `'1234567.8'`. Expected: `1234568`. | Traces to: port-spec.md §2.1 string path.

- T-015 | `src/core/parse.test.ts` | `parseNumber('abc')` returns `null` (non-numeric string). | Input: `'abc'`. Expected: `null`. | Traces to: port-spec.md §2.1.

---

## Parsing — parseDate

- T-020 | `src/core/parse.test.ts` | Excel serial > 59 converts correctly: serial `45248` → epoch-day `19718` (2023-11-18). | Input: `45248` (number). Expected: epoch-day `19718`. Verification: `new Date(19718 * 86400000).toISOString().startsWith('2023-11-18')`. | Traces to: port-spec.md §2.2.

- T-021 | `src/core/parse.test.ts` | Excel serial = 1 converts to 1900-01-01 (serial ≤ 59 path: base + serial+1 days). | Input: `1`. Expected: epoch-day `-25567` (days from epoch to 1900-01-01). | Traces to: port-spec.md §2.2 serial ≤ 59 branch.

- T-022 | `src/core/parse.test.ts` | Excel serial ≤ 0 returns `null`. | Input: `0`. Expected: `null`. | Traces to: port-spec.md §2.2.

- T-023 | `src/core/parse.test.ts` | Text date `'18/12/2023'` (dd/MM/yyyy) parses to 2023-12-18. | Input: `'18/12/2023'`. Expected: epoch-day `19709`. | Traces to: port-spec.md §2.2 string path.

- T-024 | `src/core/parse.test.ts` | Text date `'2023-12-18'` (yyyy-MM-dd) parses correctly. | Input: `'2023-12-18'`. Expected: epoch-day `19709`. | Traces to: port-spec.md §2.2.

- T-025 | `src/core/parse.test.ts` | Unparseable string `'not-a-date'` returns `null`. | Input: `'not-a-date'`. Expected: `null`. | Traces to: port-spec.md §2.2.

- T-026 | `src/core/parse.test.ts` | `parseDate(null)` returns `null`. | Input: `null`. Expected: `null`. | Traces to: port-spec.md §2.2.

---

## Parsing — header detection and empty-row stop

- T-030 | `src/excel/read.test.ts` | Header row is detected as the first row with ≥ 17 non-empty cells (scanning rows 0–29). | Input: a synthetic xlsx where rows 0–2 have < 17 cells, row 3 has 17 non-empty cells, row 4 is the first data row. Expected: parser returns data starting at row 4. | Traces to: port-spec.md §1.1.

- T-031 | `src/excel/read.test.ts` | Empty-row stop: iteration halts when an entirely blank row is encountered. | Input: synthetic xlsx with header at row 0, 3 data rows, then a completely empty row, then 2 more data rows. Expected: only 3 data rows returned. | Traces to: port-spec.md §1.1 "Stop reading when a row is COMPLETELY empty".

---

## Pre-validation messages

- T-040 | `src/core/validate.test.ts` | Pre-validation counts missing document numbers and returns the correct message string. | Input: 3 rows — one with `documentNumber = null`, one with `documentNumber = ''`, one with a valid doc num. Expected: `missingDocNumber = 2`; returned message contains `'2 dòng thiếu số chứng từ'`. | Traces to: port-spec.md §3.

- T-041 | `src/core/validate.test.ts` | Pre-validation detects duplicate document numbers within the same `(customerCode, branch, seasonalCode)` group. | Input: 2 rows with identical `{customerCode:'KHAGAC0001', branch:'A03', seasonalCode:'DONGXUAN2023', documentNumber:'CXVT202/12'}`. Expected: `duplicateDocNumbers = 1`, `duplicateDocs = ['CXVT202/12']`. | Traces to: port-spec.md §3 duplicate detection.

- T-042 | `src/core/validate.test.ts` | "No issues" message emitted when all 5 counters are zero. | Input: 5 valid rows with no missing fields and no duplicates. Expected: `hasIssues = false`, message `'✅ Dữ liệu hợp lệ (5 dòng).'`. | Traces to: port-spec.md §3.

---

## Validation and level matching

- T-050 | `src/core/validate.test.ts` | Row with `paymentPeriod < 0` is marked invalid with message `'Payment period must be >= 0'`. | Input: row `{paymentPeriod: -1, seasonalCode:'DX23', salesMethod:'Bán mặt', documentNumber:'INV001'}`. Expected: `{status:'invalid', message:'Payment period must be >= 0'}`. | Traces to: port-spec.md §4.2.

- T-051 | `src/core/validate.test.ts` | Row with empty `seasonalCode` is marked invalid with `'Missing seasonal_code'`. | Input: row `{paymentPeriod:30, seasonalCode:'', salesMethod:'Bán mặt', documentNumber:'INV001'}`. Expected: `{status:'invalid', message:'Missing seasonal_code'}`. | Traces to: port-spec.md §4.2.

- T-052 | `src/core/validate.test.ts` | Level matching: row with `{seasonalCode:'DX23', salesMethod:'Bán mặt', paymentPeriod:35}` matches a level `{seasonalCode:'DX23', salesMethod:'Bán mặt', paymentPeriod:30}` (35 ≥ 30). Case-insensitive. | Input: row + level as described. Expected: `{status:'valid', levelId: <matched level id>}`. | Traces to: port-spec.md §4.2.

- T-053 | `src/core/validate.test.ts` | No matching level → `status='invalid'`, `message='No matching level config'`. | Input: row `{seasonalCode:'DX23', salesMethod:'Bán mặt', paymentPeriod:5}`, level has `paymentPeriod=30`. Expected: `{status:'invalid', message:'No matching level config'}`. | Traces to: port-spec.md §4.2.

---

## Opening balance

- T-060 | `src/core/buildResults.test.ts` | First row of a `(customerCode, branch, seasonalCode)` group with zero amounts and `status='valid'` becomes `calculateStatus='opening_balance'` with message `'Số dư đầu kỳ'`. | Input: group `(CUST01, B01, DX23)`, row 0 has `increase=0, decrease=0, adjustIncrease=0, adjustDecrease=0`, status valid. Expected: `calculateStatus='opening_balance'`, `calculateMessage='Số dư đầu kỳ'`. | Traces to: port-spec.md §5.3.

- T-061 | `src/core/buildResults.test.ts` | Second zero-amount row in the same group becomes `calculateStatus='invalid'`, `calculateMessage='Không có phát sinh'`. | Input: group `(CUST01, B01, DX23)`, two consecutive zero-amount valid rows. Expected: row 0 → `opening_balance`; row 1 → `calculateStatus='invalid'`, `calculateMessage='Không có phát sinh'`. | Traces to: port-spec.md §5.3.

- T-062 | `src/core/buildResults.test.ts` | `prevGroupKey` is updated for every row (including already-invalid rows), so the group boundary check accounts for invalid rows in between. | Input: 3 rows in original order — `(CUST01,B01,DX23)` valid non-zero, `(CUST02,B01,DX23)` invalid, `(CUST01,B01,DX23)` valid zero-amount. The third row's `isFirstOrGroupChange` is `true` because the previous row had a different group key. Expected: third row → `opening_balance` (not `'Không có phát sinh'`). | Traces to: port-spec.md §5.3 B5.

---

## Payment due dates and holiday shift

- T-070 | `src/core/buildResults.test.ts` | `paymentDueDate` (sort key) = `documentDate + paymentPeriod` days, also computed for type-0 (decrease) rows. | Input: `documentDate=2024-01-01` (epoch-day 19723), `paymentPeriod=30`. Expected: `paymentDueDate` epoch-day `19753` (2024-01-31). | Traces to: port-spec.md §6.1, §13 B4.

- T-071 | `src/core/buildResults.test.ts` | `paymentDueDate1` = `documentDate + level.paymentPeriod1` when `level.paymentDueDate1` is null, then holiday-shifted. | Input: type-1 row, `documentDate=2024-01-15`, `level.paymentPeriod1=20`, `level.paymentDueDate1=null`, no holidays. Expected: `paymentDueDate1` epoch-day `19754` (2024-02-04). | Traces to: port-spec.md §6.2.

- T-072 | `src/core/buildResults.test.ts` | Fixed date in level config takes priority over period-based date. | Input: type-1 row, `documentDate=2024-01-15`, `level.paymentDueDate1=2024-01-31` (fixed), `level.paymentPeriod1=20`. Expected: `paymentDueDate1` = epoch-day for 2024-01-31. | Traces to: port-spec.md §6.2.

- T-073 | `src/core/holidays.test.ts` | `changeDateByHolidays` advances a date past a contiguous holiday block. | Input: `date=2024-02-06` (Tet first day), `holidaySet={2024-02-06, …, 2024-02-19}` (14 days). Expected: result = 2024-02-20 (shifted 14 calendar days). | Traces to: port-spec.md §2.3.

- T-074 | `src/core/holidays.test.ts` | `changeDateByHolidays` does not adjust a date that is not in the holiday set, and does not skip weekends. | Input: `date=2024-01-20` (Saturday), `holidaySet={}`. Expected: result = 2024-01-20 (unchanged). | Traces to: port-spec.md §2.3, §13 B3.

- T-075 | `src/core/holidays.test.ts` | Holiday shift iteration cap: after 1000 iterations the loop stops and returns the current (shifted) date without infinite looping. | Input: a synthetic set of 1001 consecutive dates starting from the input date. Expected: returns `inputDate + 1000 days` (stops at cap). | Traces to: port-spec.md §2.3.

---

## Sort key

- T-080 | `src/core/sort.test.ts` | Rows are sorted `customerCode ASC → branch ASC → seasonalCode ASC → type ASC → paymentDueDate ASC`. | Input: 4 rows differing only in `customerCode`: `'B'`, `'A'`, `'B'`, `'A'`. Expected: order `A, A, B, B`. | Traces to: port-spec.md §7.

- T-081 | `src/core/sort.test.ts` | Type sort: within same group, type=0 (decrease) sorts before type=1 (increase). | Input: 2 rows, same `customerCode/branch/seasonalCode/paymentDueDate`, types `1` and `0`. Expected: type=0 first. | Traces to: port-spec.md §7.

- T-082 | `src/core/sort.test.ts` | Sort key tie on `bonusDecrease`: higher value sorts first (DESC). | Input: 2 type=0 rows, same group and same `paymentDueDate`, `bonusDecrease=100000000` vs `bonusDecrease=50000000`. Expected: the `100000000` row sorts before the `50000000` row. | Traces to: port-spec.md §7.

---

## FIFO — tier 1 / 2 / 3 / none

- T-090 | `src/core/fifo.test.ts` | Tier 1: decrease date ≤ pdd1 → `bonus_1` credited. | Input: group `(CUST01,B01,DX23)` — decrease: `{bonusDec:60000000, documentDate:2024-01-10 (ed 19732)}`, increase: `{bonusInc:100000000, pdd1:2024-01-15 (ed 19737), pdd2:2024-01-20, pdd3:2024-01-25}`. Expected: matching detail `{amount:60000000, tier:'bonus_1'}`, `bonus_1=60000000`, `bonus_2=0`, `bonus_3=0`. | Traces to: port-spec.md §8.5.

- T-091 | `src/core/fifo.test.ts` | Tier 2: decrease date > pdd1 AND ≤ pdd2 → `bonus_2` credited. | Input: same group — decrease: `{bonusDec:50000000, documentDate:2024-01-16 (ed 19738)}`, increase: `{bonusInc:50000000, pdd1:2024-01-15 (ed 19737), pdd2:2024-01-20 (ed 19742), pdd3:2024-01-25}`. Expected: `{amount:50000000, tier:'bonus_2'}`, `bonus_2=50000000`. | Traces to: port-spec.md §8.5.

- T-092 | `src/core/fifo.test.ts` | Tier 3: decrease date > pdd2 AND ≤ pdd3 → `bonus_3` credited. | Input: decrease: `{bonusDec:30000000, documentDate:2024-01-21 (ed 19743)}`, increase: `{bonusInc:30000000, pdd1:ed 19737, pdd2:ed 19742, pdd3:2024-01-25 (ed 19747)}`. Expected: `{amount:30000000, tier:'bonus_3'}`, `bonus_3=30000000`. | Traces to: port-spec.md §8.5.

- T-093 | `src/core/fifo.test.ts` | Tier none: decrease date > pdd3 → no bonus. | Input: decrease: `{bonusDec:20000000, documentDate:2024-01-26 (ed 19748)}`, increase: `{bonusInc:20000000, pdd1–3 as above}`. Expected: matching detail `{tier:'none'}`, `bonus_1=bonus_2=bonus_3=0`. | Traces to: port-spec.md §8.5.

- T-094 | `src/core/fifo.test.ts` | non_bonus decrease (`bonusDec=0, nonBonusDec=40000000`) pushed as `sub_type='non_bonus'`; a bonus increase against it always gets `tier='none'`. | Input: decrease `{bonusDec:0, nonBonusDec:40000000}`, increase `{bonusInc:20000000, pdd1:future}`. Expected: `sub_type` on stack = `'non_bonus'`; matching detail `{tier:'none'}`; `bonus_1=0`. | Traces to: port-spec.md §8.4, §8.5.

---

## FIFO — partial consumption, group reset, nonBonusDecrease discard, reconciliation

- T-100 | `src/core/fifo.test.ts` | Partial consumption: stack item partially consumed by an invoice smaller than the item. | Input: decrease: `{bonusDec:120000000}` pushed first (epoch-day 19732), increase: `{bonusInc:50000000, pdd1:ed 19737}`. Expected: `consumed=50000000`; stack item remaining amount = `70000000`; matching detail `{amount:50000000}`; `totalPushed=120000000`, `totalConsumed≥50000000`. | Traces to: port-spec.md §8.5.

- T-101 | `src/core/fifo.test.ts` | Group reset: when `customerCode` changes, stack is emptied before the new group's rows are processed. | Input: group A `(CUST01,B01,DX23)` — 1 decrease with `bonusDec=100000000`; group B `(CUST02,B01,DX23)` — 1 increase with `bonusInc=200000000, pdd1:future`. Expected: group B increase finds an empty stack; `bonus_1=0`; matching details contain no cross-group rows. | Traces to: port-spec.md §8.2.

- T-102 | `src/core/fifo.test.ts` | `nonBonusDecrease` discard (bug B2): when `bonusDecrease > 0`, `nonBonusDecrease` is silently discarded; `totalPushed` reflects only `bonusDecrease`. | Input: decrease: `{bonusDec:80000000, nonBonusDec:20000000}`. Expected: stack has one item `{amount:80000000, sub_type:'bonus'}`; `totalPushed=80000000` (not 100000000). | Traces to: port-spec.md §8.4, §13 B2.

- T-103 | `src/core/fifo.test.ts` | Reconciliation always-true (bug B1): `recon = (totalPushed === totalConsumed + totalRemaining)` is true by definition since `totalRemaining = totalPushed − totalConsumed`. | Input: any FIFO input producing `totalPushed=200000000`, `totalConsumed=150000000`. Expected: `totalRemaining=50000000`; `recon = (200000000 === 150000000 + 50000000) = true`. | Traces to: port-spec.md §13 B1.

---

## Export layout and formula-injection escaping

- T-110 | `src/excel/write.test.ts` | Cell starting with `=` is written as an explicit String cell with no `<f>` element in the XML. | Input: cell value `'=SUM(A1:A10)'`. Expected: unzip the output xlsx; `sheet1.xml` contains `t="s"` for this cell and no `<f>` child element. | Traces to: plan.md "Export escaping (W2)", docs/tech.md write-excel-file verification.

- T-111 | `src/excel/write.test.ts` | Cell starting with `+` is written as an explicit String, reads back unchanged. | Input: `'+123'`. Expected: round-trip read returns `'+123'` as a string. | Traces to: plan.md "Export escaping (W2)".

- T-112 | `src/excel/write.test.ts` | Cell starting with `-` is written as an explicit String (not negated). | Input: `'-CUST'` (a customer code starting with minus). Expected: reads back as the string `'-CUST'`. | Traces to: plan.md "Export escaping (W2)".

- T-113 | `src/excel/write.test.ts` | Cell starting with `@` is written as explicit String. | Input: `'@SUM'`. Expected: reads back as `'@SUM'` with no formula evaluation. | Traces to: plan.md "Export escaping (W2)".

- T-114 | `src/excel/write.test.ts` | Cell starting with tab `\t` is written as explicit String. | Input: `'\tTAB'`. Expected: reads back as `'\tTAB'`. | Traces to: plan.md "Export escaping (W2)".

- T-115 | `src/excel/write.test.ts` | Cell starting with CR `\r` is written as explicit String. | Input: `'\rCR'`. Expected: reads back as `'\rCR'`. | Traces to: plan.md "Export escaping (W2)".

- T-116 | `src/excel/write.test.ts` | Cell starting with LF `\n` is written as explicit String. | Input: `'\nLF'`. Expected: reads back as `'\nLF'`. | Traces to: plan.md "Export escaping (W2)".

- T-117 | `src/excel/write.test.ts` | Numeric cells are never altered by the escaping rule. | Input: integer `-123456`. Expected: written as a numeric cell (`t` attribute absent or `n`), reads back as `-123456`. | Traces to: plan.md "Export escaping (W2)".

- T-118 | `src/excel/write.test.ts` | Export filename is `CKTT_<period>.xlsx` where period is the run period string; customer names and document numbers are not in the filename. | Input: period `'2024-01'`. Expected: file is named `'CKTT_2024-01.xlsx'`. | Traces to: plan.md "Export escaping (W2)".

---

## Parser limits

- T-120 | `src/excel/limits.test.ts` | File size > 20 MiB is rejected before parsing. | Input: a 21 MiB byte array (Uint8Array with valid PK magic, actual size 21 × 1024 × 1024 bytes). Expected: `ParseError` with text containing `'size'`; no sheets read. | Traces to: plan.md "Parser limits (W1)".

- T-121 | `src/excel/limits.test.ts` | Extension `.xls` is rejected. | Input: a valid small xlsx bytes but filename `'report.xls'`. Expected: `ParseError` with text containing `'xlsx'`. | Traces to: plan.md "Parser limits (W1)".

- T-122 | `src/excel/limits.test.ts` | Missing zip magic (`PK\x03\x04`) is rejected. | Input: a byte array starting with `\xFF\xFE` (not PK magic), ≤ 20 MiB. Expected: `ParseError` with text containing `'format'` or `'magic'`. | Traces to: plan.md "Parser limits (W1)".

- T-123 | `src/excel/limits.test.ts` | Forged central directory (declared uncompressed size > 200 MiB, actual file < 20 MiB) is rejected based on declared size before inflating. | Input: a small but valid zip with one entry whose central directory record declares `originalSize = 210 × 1024 × 1024`. Expected: `ParseError` before any inflation; error mentions `'uncompressed'` or `'size'`. | Traces to: plan.md "Parser limits (W1)", docs/tech.md fflate verification.

- T-124 | `src/excel/limits.test.ts` | Compression ratio > 100:1 is rejected. | Input: a zip where `originalSize / compressedSize > 100` in the central directory. Expected: `ParseError`; no inflation performed. | Traces to: plan.md "Parser limits (W1)".

- T-125 | `src/excel/limits.test.ts` | Workbook with > 20 sheets is rejected. | Input: a synthetic xlsx with 21 `<sheet>` entries in `workbook.xml`. Expected: `ParseError` with text containing `'sheet'`. | Traces to: plan.md "Parser limits (W1)" and decisions.md (cap raised to 20).

- T-126 | `src/excel/limits.test.ts` | Data sheet with > 100,000 data rows is rejected. | Input: a synthetic xlsx where the Data sheet contains 100,001 non-empty rows after the header. Expected: `ParseError` with text containing `'row'`; iteration stopped before reading all rows. | Traces to: plan.md "Parser limits (W1)".

- T-127 | `src/excel/limits.test.ts` | A cell text value > 1000 characters is rejected. | Input: a synthetic xlsx with one Data cell containing a 1001-character string. Expected: `ParseError` with text containing `'cell'`. | Traces to: plan.md "Parser limits (W1)".

- T-128 | `src/excel/limits.test.ts` | An amount value outside `[−Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER]` is rejected. | Input: a cell in the `increase` column containing `1e20` (> `Number.MAX_SAFE_INTEGER = 9007199254740991`). Expected: `ParseError` with text containing `'amount'`. | Traces to: plan.md "Parser limits (W1)".

---

## Gzip chunking round-trip and inflate cap

- T-130 | `src/api/chunks.test.ts` | A round-trip through `compressChunk` / `decompressChunk` restores the original data exactly. | Input: a JSON array of 500 synthetic result objects (each with 10 fields including integer amounts). Expected: `decompress(compress(data))` deep-equals the original array. | Traces to: plan.md "Persistence" (gzip chunking), plan.md "Worker API".

- T-131 | `src/api/chunks.test.ts` | Compressed chunk size stays ≤ 1 MiB (1,048,576 bytes). | Input: a JSON block just large enough that one uncompressed pass would exceed 1 MiB compressed. Expected: the chunker splits into two chunks, each ≤ 1,048,576 bytes compressed. | Traces to: plan.md "Persistence" (≤ 1 MiB compressed per chunk).

- T-132 | `src/api/chunks.test.ts` | Inflate cap: decompression aborts when the running uncompressed byte count exceeds 64 MiB (67,108,864 bytes). | Input: a chunk whose legitimate inflate output is 65 MiB. Expected: `DecompressError` before inflate completes; no memory exhaustion. | Traces to: plan.md "Worker API" (≤ 64 MiB inflate cap).

---

## Worker auth — config rules

- T-140 | `worker/auth.test.ts` | Missing `APP_USER` env var → `POST /api/login` returns 503. | Input: env `{APP_PASSWORD:'ValidPass1234!', SESSION_SECRET:'abcdefghijklmnopqrstuvwxyz123456'}`, no `APP_USER`. Expected: `POST /api/login` → `503`. | Traces to: plan.md "Config rules (fail closed)".

- T-141 | `worker/auth.test.ts` | `APP_USER` equals the placeholder string from `.dev.vars.example` → 503. | Input: `APP_USER=''` (empty placeholder). Expected: `POST /api/login` → `503`. | Traces to: plan.md "Config rules".

- T-142 | `worker/auth.test.ts` | `APP_PASSWORD` < 16 characters → 503. | Input: `APP_PASSWORD='Short1!'` (7 chars). Expected: every `/api/*` request → `503`. | Traces to: plan.md "Config rules".

- T-143 | `worker/auth.test.ts` | `APP_PASSWORD` ≥ 16 chars but only one character class (all lowercase) → 503. | Input: `APP_PASSWORD='abcdefghijklmnop'` (16 chars, only lower). Expected: `503`. | Traces to: plan.md "Config rules" (≥ 3 of 4 classes).

- T-144 | `worker/auth.test.ts` | `SESSION_SECRET` < 32 characters → 503. | Input: `SESSION_SECRET='short_secret_123'` (16 chars). Expected: `503`. | Traces to: plan.md "Config rules".

- T-145 | `worker/auth.test.ts` | `SESSION_SECRET` = 32 chars of a single repeated letter → 503 (< 12 distinct characters). | Input: `SESSION_SECRET='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'` (32 × `a`). Expected: `503`. | Traces to: plan.md "Config rules" (≥ 12 distinct characters).

- T-146 | `worker/auth.test.ts` | `SESSION_SECRET` equals `APP_PASSWORD` → 503. | Input: both set to `'ValidPass1234!XY'`. Expected: `503`. | Traces to: plan.md "Config rules".

- T-147 | `worker/auth.test.ts` | `DEV_INSECURE_COOKIE=1` on a non-localhost host (e.g., `example.com`) → 503. | Input: valid secrets, `DEV_INSECURE_COOKIE=1`, request `Host: example.com`. Expected: `503` on every `/api/*` request. | Traces to: plan.md "Config rules".

- T-148 | `worker/auth.test.ts` | Missing rate-limit binding (`LOGIN_IP_LIMIT` absent or throws) → 503 on login. | Input: valid secrets, no rate-limit binding injected. Expected: `POST /api/login` → `503`. | Traces to: plan.md "Config rules".

---

## Worker auth — cookie checks and login/logout/me

- T-150 | `worker/auth.test.ts` | Correct username + password → `204`, `Set-Cookie` header with `__Host-session` containing `Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800`. | Input: `{username:'admin', password:'ValidPass1234!XY'}` matching configured `APP_USER/APP_PASSWORD`. Expected: `204`; cookie name `__Host-session`; attributes verified with substring search. | Traces to: plan.md "Session".

- T-151 | `worker/auth.test.ts` | Wrong username returns same `401` and same generic message as wrong password. | Input: `{username:'wrong', password:'ValidPass1234!XY'}` vs `{username:'admin', password:'wrong'}`. Expected: both return `401` with identical response body. | Traces to: plan.md "Session" (generic failure message).

- T-152 | `worker/auth.test.ts` | Missing fields in login body → `401`. | Input: `{}` (empty body). Expected: `401`. | Traces to: plan.md "Session".

- T-153 | `worker/auth.test.ts` | Cookie with a wrong-length HMAC signature → `401`. | Input: a crafted cookie where the signature part has 10 hex chars instead of the correct 64 (`SHA-256` output). Expected: `GET /api/runs` with this cookie → `401`. | Traces to: plan.md "Session".

- T-154 | `worker/auth.test.ts` | Cookie signed with a different `SESSION_SECRET` → `401`. | Input: a valid cookie produced with `SECRET_A`; server uses `SECRET_B`. Expected: `401`. | Traces to: plan.md "Session".

- T-155 | `worker/auth.test.ts` | Expired cookie (`exp` in the past) → `401`. | Input: cookie with `exp = Date.now()/1000 − 1`. Expected: `401`. | Traces to: plan.md "Session".

- T-156 | `worker/auth.test.ts` | Cookie with `iat` in the future → `401`. | Input: cookie with `iat = Date.now()/1000 + 3600`. Expected: `401`. | Traces to: plan.md "Session".

- T-157 | `worker/auth.test.ts` | `POST /api/logout` clears the session cookie (sets `Max-Age=0`). | Input: a valid session cookie. Expected: `200` or `204`; `Set-Cookie` with `Max-Age=0` for the session cookie. | Traces to: plan.md "Worker API".

---

## Worker auth — login rate limit and D1 failed-login window

- T-160 | `worker/auth.test.ts` | Login rate limit (per-IP): after the IP limit fires, `POST /api/login` returns `429`. | Input: `LOGIN_IP_LIMIT` mock set to `{success:false}` for the test key. Expected: `429` without checking credentials. | Traces to: plan.md "Session" (rate limited per IP).

- T-161 | `worker/auth.test.ts` | D1 failed-login window: after 20 failures in a 15-minute window (window = `floor(now/900)`), subsequent login attempts in the same window return `429` without checking credentials. | Input: D1 `login_failures` row `{window: currentWindow, count: 20}` already present. Expected: `POST /api/login` with correct credentials → `429`. | Traces to: plan.md "Session" (20 failures → 429).

- T-162 | `worker/auth.test.ts` | Failure counter stops incrementing at 20: a `count=20` row is not updated further. | Input: D1 row `{window: W, count: 20}`; call login with wrong password. Expected: D1 row still `count=20` after the call; response is `429`. | Traces to: plan.md "Session" (counter stops at 20).

- T-163 | `worker/auth.test.ts` | D1 error on failed-login check → `503` (fail closed). | Input: D1 mock throws on the `login_failures` read. Expected: `POST /api/login` → `503`. | Traces to: plan.md "Session" (D1 errors on the check → 503).

---

## Worker auth — Origin checks and router order

- T-170 | `worker/auth.test.ts` | `Origin: null` on a mutating request → `403`. | Input: `POST /api/login` with `Origin: null`. Expected: `403`. | Traces to: plan.md "Router order" (missing or null Origin rejected).

- T-171 | `worker/auth.test.ts` | Missing `Origin` header on a mutating request → `403`. | Input: `POST /api/login` with no `Origin` header. Expected: `403`. | Traces to: plan.md "Router order".

- T-172 | `worker/auth.test.ts` | Router order: config 503 beats session 401. | Input: missing `APP_USER` env (config invalid); request `GET /api/runs` without a cookie. Expected: `503` (not `401`). | Traces to: plan.md "Router order" (config → session → Origin).

- T-173 | `worker/auth.test.ts` | Router order: session check on unknown `/api/unknown` path returns `401` before `404`. | Input: valid config, no session cookie, `GET /api/unknown`. Expected: `401`. | Traces to: plan.md "Router order" (unknown paths get 401 before 404).

- T-174 | `worker/auth.test.ts` | Trailing slash `/api/runs/` is rejected. | Input: `GET /api/runs/`. Expected: `401` (no cookie) but accepted only after the trailing-slash rejection guard runs; a request with trailing slash should not match a valid route. | Traces to: plan.md "Router order" (trailing slash rejected before routing).

- T-175 | `worker/auth.test.ts` | Path with `..` segments (e.g., `/api/runs/../runs`) is rejected. | Input: `GET /api/runs/../runs`. Expected: `400` or `401`; path not routed to the runs handler. | Traces to: plan.md "Router order".

- T-176 | `worker/auth.test.ts` | Other HTTP methods on `/api/login` (e.g., `GET /api/login`) return `401`. | Input: `GET /api/login` with no cookie. Expected: `401`. | Traces to: plan.md "Router order" (other methods on login/logout/me get 401 first).

---

## Worker data routes

- T-180 | `worker/runs.test.ts` | `GET /api/runs` without a session cookie → `401`. | Input: request with no cookie. Expected: `401`. | Traces to: plan.md "Worker API" (all data routes require valid session).

- T-181 | `worker/runs.test.ts` | `POST /api/runs` with `name` > 100 characters → `400`. | Input: valid session, `{name: 'x'.repeat(101), period:'2024-01'}`. Expected: `400`. | Traces to: plan.md "Worker API" (name ≤ 100 characters).

- T-182 | `worker/runs.test.ts` | `PUT /api/runs/:id/chunks/:kind/:seq` with `seq` > 1000 → `400`. | Input: valid session, `:seq=1001`. Expected: `400`. | Traces to: plan.md "Worker API" (seq ≤ 1000).

- T-183 | `worker/runs.test.ts` | Chunk body > 1.5 MiB is rejected with `413` (streamed byte count). | Input: valid session; body is 1,572,865 bytes of `0x1f 0x8b …` gzip data streamed byte-by-byte. Expected: `413` once byte count exceeds 1,572,864 (1.5 MiB). | Traces to: plan.md "Worker API" (body ≤ 1.5 MiB per chunk).

- T-184 | `worker/runs.test.ts` | Chunk body that does not start with gzip magic bytes `1f 8b` → `400`. | Input: valid session; body starts with `00 00`. Expected: `400`. | Traces to: plan.md "Worker API" (each chunk starts with gzip magic).

- T-185 | `worker/runs.test.ts` | `period` not matching `^\d{4}-(0[1-9]|1[0-2])$` → `400`. | Input: `{period:'2024-13'}`. Expected: `400`. | Traces to: plan.md "Worker API".

- T-186 | `worker/runs.test.ts` | Incomplete run (not yet `POST /api/runs/:id/complete`) is hidden from `GET /api/runs`. | Input: create a run, upload one chunk, do NOT call complete. Expected: `GET /api/runs` returns a list that does not include the incomplete run. | Traces to: plan.md "Worker API" (run invisible until complete succeeds).

- T-187 | `worker/runs.test.ts` | `DELETE /api/runs/:id` removes the run row and all its `run_chunks` rows. | Input: a completed run with 3 chunk rows. Expected: after DELETE, `GET /api/runs/:id` returns `404`; D1 `run_chunks` count for that `run_id` = 0. | Traces to: plan.md "Worker API".

- T-188 | `worker/runs.test.ts` | Forced D1 failure on a data route → `500` with a generic error body (no row content). | Input: D1 mock throws `Error('D1_ERROR')` on a SELECT; `GET /api/runs`. Expected: `500`; response body does not contain `'D1_ERROR'` or any customer data. | Traces to: plan.md "Worker API" (forced D1 failure → generic 500).

- T-189 | `worker/runs.test.ts` | Every API response includes `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`. | Input: any authenticated `GET /api/runs` call. Expected: both headers present on the response. | Traces to: plan.md "Worker API".

- T-190 | `worker/runs.test.ts` | A full 32,000-row import stores ≤ 50 D1 rows total (1 `runs` row + at most 49 `run_chunks` rows). | Input: simulate uploading chunks equivalent to 32,000 results + matching details. Expected: D1 row-write counter (injected via test adapter) ≤ 50 at the end of `complete`. | Traces to: plan.md "Persistence" (≤ 50 D1 rows per run), tasks.md Group 3 Worker API task.

---

## UI component tests

- T-200 | `src/ui/Login.test.tsx` | Login form: successful credentials show no error; the app moves to the `initial` state. | Input: mock `POST /api/login` returns `204`. Expected: no error element rendered; `AppState` transitions to `initial`. | Traces to: tasks.md Group 4 Dashboard UI, plan.md "Test Strategy".

- T-201 | `src/ui/Login.test.tsx` | Login failure: a `401` from `POST /api/login` renders a generic error message (not "wrong password"). | Input: mock returns `401 {message:'Unauthorized'}`. Expected: an error element appears with text that is not password-specific; password field value is cleared. | Traces to: plan.md "Session" (generic failure message), tasks.md Group 4.

- T-202 | `src/ui/Dashboard.test.tsx` | A `401` from any data API call redirects the user back to the login screen. | Input: authenticated state; mock `GET /api/runs` returns `401`. Expected: `AppState` transitions to login; login form is rendered. | Traces to: tasks.md Group 4, plan.md "Worker API".

- T-203 | `src/ui/Dashboard.test.tsx` | Logout button calls `POST /api/logout` and returns the UI to the login screen. | Input: authenticated `initial` state; click logout. Expected: `POST /api/logout` called; `AppState` transitions to login. | Traces to: tasks.md Group 4.

- T-204 | `src/ui/Dashboard.test.tsx` | Each `AppState` renders the correct primary element: `initial` → file-open button; `processing` → progress indicator; `preview` → summary cards; `exported` → export-success illustration; `error` → error panel. | Input: render component with each state prop. Expected: respective element present in DOM; no cross-state elements visible. | Traces to: plan.md "Scope of v1", tasks.md Group 4.

- T-205 | `src/ui/Dashboard.test.tsx` | "Delete run" removes a single run from the list; "Delete all data" clears the entire list. | Input: mock `DELETE /api/runs/:id` and `DELETE /api/runs` both return `204`; run list has 2 entries. Expected: after "Delete run" → list has 1 entry; after "Delete all" → list is empty. | Traces to: plan.md "Scope of v1" (required Delete run/all), tasks.md Group 4.

- T-206 | `src/ui/Dashboard.test.tsx` | The D1 storage banner is rendered and contains the warning that "history is stored in D1 (not encrypted by the app)" and that "Cloudflare may keep point-in-time copies for 7 days after deletion". | Input: authenticated `initial` state. Expected: banner element present; text matches the two required phrases. | Traces to: plan.md "Security controls (W5)".

- T-207 | `src/ui/Dashboard.test.tsx` | Parse errors from the Web Worker are shown as truncated text (≤ some display limit) with no raw HTML. | Input: worker posts an error message of 2000 characters. Expected: rendered error text is ≤ 500 characters; no `<script>` or HTML tags visible in the DOM. | Traces to: plan.md "Security controls" S5.

---

## Performance

- T-210 | `tests/perf.test.ts` | Full 32,000-row import and FIFO calculation completes in a Web Worker; the main thread is never blocked for > 100 ms during the run. | Input: `data/input.xlsx`. Measurement: inject a scheduler-yield probe (`setTimeout(0)`) in the main thread at 10 ms intervals and record whether any interval is stretched > 100 ms while the worker runs. Expected: no main-thread interval exceeds 100 ms; total wall-clock time is recorded in `docs/port-spec.md`. | Traces to: plan.md "Performance check".

---

## Secret hygiene

- T-220 | `tests/secret-hygiene.test.ts` | The built `dist/` directory does not contain the literal secret names (`APP_USER`, `APP_PASSWORD`, `SESSION_SECRET`) as values, nor the placeholder strings from `.dev.vars.example`. | Input: run `npm run build`; then `grep -r 'APP_USER\|APP_PASSWORD\|SESSION_SECRET' dist/`. Expected: zero matches (variable names appearing in dead-code comments do not count; values must not appear). | Traces to: plan.md "Security controls (W5)", plan.md "Test Strategy" (grep dist/ for secret names).

---

## Post-deploy smoke tests

- T-230 | `docs/runbooks/deploy.md` | `npx wrangler deploy --dry-run` succeeds and lists `DB` and `ASSETS` bindings before any live deploy. | Input: local build artefacts, `wrangler.jsonc` with a pinned `database_id`. Expected: exit 0; stdout contains `DB` and `ASSETS`. | Traces to: plan.md "Post-deploy smoke test".

- T-231 | `docs/runbooks/deploy.md` | After deploy: `GET /api/runs` without a cookie returns `401`. | Input: live deployment URL, no cookie. Expected: HTTP `401`. | Traces to: plan.md "Post-deploy smoke test".

- T-232 | `docs/runbooks/deploy.md` | After deploy: a wrong password returns `401`. | Input: `POST /api/login` with correct username, wrong password. Expected: `401` with the same body as a wrong username. | Traces to: plan.md "Post-deploy smoke test".

- T-233 | `docs/runbooks/deploy.md` | After deploy: correct credentials → `204`, response `Set-Cookie` includes `Secure; HttpOnly; SameSite=Strict`. | Input: `POST /api/login` with the configured `APP_USER`/`APP_PASSWORD`. Expected: `204`; `Set-Cookie` header present and contains all three attributes. | Traces to: plan.md "Post-deploy smoke test".

- T-234 | `docs/runbooks/deploy.md` | After deploy: create → upload chunk → complete → list → open → delete round trip succeeds. | Input: use the cookie from T-233. Expected: each step returns `2xx`; list shows the run; open returns summary; delete removes it from the list. | Traces to: plan.md "Post-deploy smoke test".

- T-235 | `docs/runbooks/deploy.md` | After deploy: `curl -I <url>` for the root page shows all headers from the plan including `Content-Security-Policy`, `Strict-Transport-Security`, and `X-Content-Type-Options`. | Input: `curl -I https://<workers-dev-subdomain>.workers.dev/`. Expected: all required headers present. | Traces to: plan.md "Headers (W3)".

---

## Fixtures

The following fixture data is **generated in test code** (not read from `data/`):

- Synthetic xlsx bytes: hand-assembled by tests in `src/excel/limits.test.ts` using `fflate` to construct valid or deliberately malformed zip structures for the parser-limit tests (T-120 through T-128). No customer data involved.
- Synthetic FIFO inputs: plain TypeScript objects constructed inline in `src/core/fifo.test.ts` and `src/core/sort.test.ts` with small integer amounts (e.g., `60000000`, `50000000`) and synthetic epoch-day dates. These match the values listed in T-090 through T-103.
- Worker test database: `worker/auth.test.ts` and `worker/runs.test.ts` use the Node `node:sqlite` D1 adapter (from `docs/tech.md`) initialised per test with the real migration SQL from `worker/migrations/0001_init.sql`. The adapter is **not** `fake-indexeddb`.
- Fake secrets: test fixtures use values such as `APP_USER='testuser'`, `APP_PASSWORD='TestPassword1234!!'` (16 chars, mixed classes), `SESSION_SECRET='ABCDEFGHIJKLMNOPQRSTUVWXYZ123456ab'` (34 chars, ≥ 12 distinct). These are chosen to pass config rules so the Worker initialises; they are unlike real secrets and cannot be guessed from the source.

The following fixture data is **read from `data/`** (never copied or echoed into test artifacts):

- `data/input.xlsx` — read by `tests/parity.test.ts` (T-001 through T-003) and `tests/perf.test.ts` (T-210) at test runtime. Never checked into generated snapshots.
- `data/result.xlsx` — read by `tests/parity.test.ts` as the ground truth. The parity test reads bonus columns only; it never writes row content to any output file.

---

## Open questions

- OQ-1 (from port-spec.md §14): For the matching-detail parity check in T-003, the reference `data/result.xlsx` does not contain a matching-details tab. The test derives correctness from the invariant that `SUM(matching_detail.amount where tier='bonus_N') = bonus_N per result row`. If a separate reference matching-detail CSV is generated from the Dart pipeline, update T-003 to do a row-by-row comparison instead.

- OQ-2 (from port-spec.md §14 OQ-4): The reference file was produced on a Vietnamese machine (UTC+7). T-001 assumes the TS port uses epoch-day integers throughout (calendar-day-agnostic). If any date field in `result.xlsx` stores a time-zone-sensitive value that cannot be normalised to epoch-day, the parity assertion must be run with `TZ=Asia/Ho_Chi_Minh` and this open question resolved before T-001 can pass in CI.

- OQ-3: T-174 (trailing slash) specifies the expected status as `401` (session check fires first), but the plan says paths with trailing slashes are "rejected before routing". Confirm whether the rejection returns `400` (malformed path) or `401` (session check still runs). Update the test once confirmed.
