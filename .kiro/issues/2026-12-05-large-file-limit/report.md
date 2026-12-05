# Issue: A 35.68 MB workbook is rejected ("size" limit)

## Summary
The owner's real workbook (35.68 MB) is refused by the upload limit (20 MiB). Similar files also exceed the 200 MiB inflated cap and the
100,000-row cap.

## Impact
Blocking for real data sizes. Raising the caps naively is unsafe: parsing is memory-bound in the browser.

## Reproduction
Synthetic copy of `data/input.xlsx` with the Data rows repeated about 3.65 times, all 47 columns and 13 sheets kept (/tmp/big/make36.py):
35.5 MB, 116,672 data rows, 393 MB inflated. Upload → "Lỗi giới hạn tệp: size".

## Investigation
Measured in Node 22 with limits bypassed (tests/scratch-big*.test.ts, not committed):
- Current reader: 6.7 s, peak RSS about 3.5 GB (heap 3.1 GB) for the 35 MB file; 1.27 GB for the 10.7 MB sample. read-excel-file inflates and parses
  the whole Data sheet three times (one `readSheet` per sheet), and the Data sheet XML is 75 % columns R-AU (843k formula cells per 32k rows) that
  the app never reads (it uses A-Q).
- Browser V8 heaps are capped around 4 GB (pointer compression), so a 35 MB file would be close to crashing the tab, and anything larger would.
- Prototype: stream-inflate the Data sheet once, keep only cells A-Q per row (first 30 rows untouched for header detection; a row with data only
  beyond Q keeps one cell so "completely empty row" stays exact), rebuild a small workbook with only the needed parts → 4.6 s, peak RSS 1.67 GB
  for the 35 MB file; 1.5 s / 0.61 GB for the sample.
