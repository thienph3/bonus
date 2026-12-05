# Security Review: Large workbook support

## Cycle 1 — 2026-12-05
Reviewing: src/excel/limits.ts, slimRows.ts, slim.ts, read.ts, limitMessage.ts, src/worker/pipeline.worker.ts

### Critical
None.

### Warning
- [src/excel/slimRows.ts:18,29] CELL regex `/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g` is quadratic on a crafted row of unterminated `<c` openers (up to
  MAX_ROW_CHARS 8 Mi chars), hanging the worker within all limits. Use a linear indexOf scanner, lower MAX_ROW_CHARS, test a 1 MiB crafted row.
- [src/excel/slim.ts:68-72, limits.ts:12-14] Non-Data parts (sharedStrings, styles, config sheets) are inflated whole, now up to 1 GiB; a config sheet
  pointing at the Data part bypasses slimming. Per-part inflated cap enforced while inflating, exclude/validate the Data path, row cap for config
  sheets, accurate comment.

### Suggestion
- Measure a worst case for MAX_SLIM_XML; count rows in RowFilter and fail early; confirm streaming chunk sizes (whole-file push may yield one huge
  chunk); match `<row ` / `<row>` precisely. Path resolution, error messages and server exposure: no issue.

### Verdict: FAIL

## Cycle 2 — 2026-12-05
Reviewing: src/excel/slimRows.ts, zipStream.ts, slim.ts, read.ts, limitMessage.ts, slim.security.test.ts

Cycle-1 warnings resolved: linear `splitCells` (slimRows.ts:30-50), 1 Mi-char row buffer, row-element cap; non-Data parts capped while inflating
(zipStream.ts:29-34), distinct sheet parts enforced (slim.ts:69-71), config sheets ≤ 10k rows.

### Critical
None.

### Warning
- [src/excel/slim.ts:42-49 `sheetPaths`, :35 `supportParts`] workbook.xml and rels (up to 128 MiB) scanned with backtracking regexes
  (`<sheet\b[^>]*\bname="…"[^>]*>`, `<Relationship\b[^>]*>`): quadratic on many unterminated openers. Use indexOf scanning with attribute regexes on
  bounded tag slices, cap workbook files at about 4 MiB, test 1 MiB of unterminated tags under 1 s.

### Suggestion
- 1 MiB slices can inflate into one huge chunk (string limit RangeError outside the LimitError mapping): smaller slices or wrap `uz.push`.
- Part caps (128 MiB) are not backed by browser measurements; lower for config sheets and styles, size shared strings from a measured case.
- zipSync copy is linear and already in the measured RSS; product caps (64 MiB, 200k rows, 400k row elements) fit the 56.8 MB measurement.

### Verdict: FAIL

## Cycle 3 — 2026-12-05
Reviewing: src/excel/workbookMeta.ts, slim.ts, zipStream.ts, limits.ts, slim.security.test.ts

Cycle-2 warning resolved: `tags()` (workbookMeta.ts:7-20) scans with indexOf in O(n), stops on an unterminated opener, skips tags over 64 KiB;
`attr()` runs on one bounded tag; workbook files capped at 4 MiB while inflating (slim.ts:20-21, 47-48, 63). Cycle-2 suggestions applied: 64 KiB
slices, `uz.push` wrapped into LimitError, per-part caps above the sample sizes.

### Critical
None.

### Warning
None. No super-linear or unbounded path for crafted input inside the caps (Data ≤ 1 GiB raw / 256 Mi chars slimmed; other parts capped per
entry; aggregate real inflated bytes ≤ 1 GiB via countInflated).

### Suggestion
- Duplicate entry names reset the per-entry cap in `collect()` (applied after this review: duplicates are refused with LimitError('format')).
- `checkSheets` unzips workbook.xml without the 4 MiB cap (bounded by declared sizes); `attr()` rebuilds its RegExp per call; peak memory at the
  256 Mi-char Data cap is the known ceiling; `\sname=` could match inside another attribute value (sheet choice only).

### Verdict: PASS
