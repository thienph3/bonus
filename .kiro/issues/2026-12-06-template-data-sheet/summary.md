# Resolution: Downloadable template cannot be uploaded

## Root Cause
`public/template.xlsx` was copied unchanged from an old asset at the web port (`9cddf63`). Its data sheet was named `main_data` with 16
English-header columns (no STT), while the reader (and the Flutter app before it) reads sheet `Data` with a 17-column header A–Q. No test
uploaded the template.

## Fix Applied
- `public/template.xlsx`: sheet `Data` (first sheet) with the real 17 headers from `data/input.xlsx`, STT column, `Số dư cuối kỳ` as computed
  values (running balance per customer + seasonal code) instead of uncached formulas, dd/mm/yyyy dates, sample customer name; opening-balance
  row given document number `SDDK`, payment period 0, date 2023-10-01 so it is a valid opening balance. `level_config`, `holiday_config`,
  `bonus_rates` unchanged.
- `data/template.xlsx`: replaced by the same file (was a stale unused copy).
- `docs/RUN_GUIDE.md`: file list points to `public/template.xlsx`.

## Prevention
- `tests/template.test.ts` (4 tests) reads the served template with the real reader: every sheet parses, columns map without shift (exact
  CT/01 row, no null balance, last balance 0), the pipeline has 0 invalid rows and 1 opening balance with a non-zero final amount, and
  `data/template.xlsx` is byte-identical to `public/template.xlsx`. It failed before the fix with `SheetNotFoundError: Sheet not found: Data`.

## Status
RESOLVED
