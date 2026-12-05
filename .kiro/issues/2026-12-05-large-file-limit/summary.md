# Resolution: A 35.68 MB workbook is rejected

## Root Cause
The parser limits (20 MiB file, 200 MiB inflated, 100k rows) were set before real file sizes were known. Parsing memory was the real constraint:
read-excel-file parsed the whole Data sheet three times, and 75 % of that XML is columns R-AU that the app never reads.

## Fix Applied
- `src/excel/slim.ts`, `slimRows.ts`, `zipStream.ts`: one streaming pass builds a small workbook with only the needed parts; the Data sheet keeps only
  columns A-Q (exact: rows ≤ 30, rows not surely non-empty in A-Q, and malformed rows stay untouched). Linear scanner (no backtracking regex), per-part
  inflated cap 128 MiB, 1 Mi chars per row, 400k row elements, 256 Mi chars of slimmed Data, distinct sheet parts.
- `src/excel/limits.ts`: 64 MiB file, 1 GiB inflated (streamed), 200k rows; ratio 100:1, 20 sheets, 1,000-char cells unchanged.
  `read.ts`: one sheet at a time on the slimmed workbook; config sheets ≤ 10k rows.
- `src/excel/limitMessage.ts`: Vietnamese messages with the limit and file size.

## Prevention
- `src/excel/largeFile.test.ts` (red first), `slimRows.test.ts`, `slim.test.ts` (equivalence on the real file), `slim.security.test.ts` (crafted rows
  run in linear time, part cap, aliasing, row-element cap), `limitMessage.test.ts`; parity and round-trip tests unchanged and green.
- Measured in Edge: 35.5 MB / 116,672 rows (parse 7 s, save 5 s) and 56.8 MB / 188,593 rows near the caps (parse 12 s, save 8 s), no errors.
- Docs: LOGIC_CALCULATE and RUN_GUIDE list the limits and the measurements.

## Status
RESOLVED
