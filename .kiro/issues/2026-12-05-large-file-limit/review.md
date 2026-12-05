# Review: Large workbook support

## Cycle 1 — 2026-12-05
Reviewing: src/excel/limits.ts, slimRows.ts, slim.ts, read.ts, limitMessage.ts, src/worker/pipeline.worker.ts and tests

### Critical
(none)

### Warning
- [src/excel/slimRows.ts:25-28] Emptiness judged by `/<v>|<is>/`, but the reader treats `<v></v>` or a blank shared string as empty: a row whose A-Q
  cells are blank-but-present could drop real data beyond Q and stop the import early. Judge by content; keep untouched when unsure (`t="s"`).
- [src/excel/slimRows.ts:17-19] `<row>` without `r` gets rowNo 0 and skips the "≤ 30 untouched" rule; treat as untouched.
- [tests] Untested: single-quoted attributes, row without r, empty `<v></v>`, absolute / `./` / `../` Targets, listed-but-missing Data part, mixed r-less
  cells, `<rowBreaks>` after sheetData; no end-to-end test through readWorkbook with columns beyond Q.

### Suggestion
- Normalise `.`/`..` in Targets; resolve sharedStrings/styles from rels; cap RowFilter.buf; avoid rescans for huge rows; MAX_SLIM_XML counts characters;
  sharedStrings parsed three times (CPU only); decimal case in limitMessage test.

### Tests
- [x] All tests passing
- [ ] Test coverage adequate for changes

### Verdict: FAIL

## Cycle 2 — 2026-12-05
Reviewing: src/excel/slimRows.ts, slim.ts, slimRows.test.ts, slim.test.ts

All three cycle-1 warnings resolved: `surelyNonEmpty` (slimRows.ts:22-27) and untouched rows unless an A-Q cell is surely non-empty (:38); rows
without `r` or numbered ≤ 30 untouched (:31); edge-case tests and a real-file equivalence test through the reader (slim.test.ts). Cycle-1
suggestions addressed (Target normalisation, shared strings/styles from rels, row buffer cap, characters wording).

### Critical
(none)

### Warning
(none)

### Suggestion
- Accept single-quoted `t='s'` (applied after this review); a complete over-cap row in one chunk is processed (chunks are bounded); the zip directory is
  scanned three times (CPU only).

### Tests
- [x] All tests passing
- [x] Test coverage adequate for changes

### Verdict: PASS
