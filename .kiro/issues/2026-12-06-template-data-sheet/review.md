# Review: Template data sheet

## Cycle 1 — 2026-12-06
Reviewing: public/template.xlsx (via template-dump.txt), data/template.xlsx, docs/RUN_GUIDE.md, tests/template.test.ts.
Reviewer: quality-reviewer (read-only; recorded by the orchestrator).

### Critical
- None.

### Warning
- None.

### Suggestion
- [tests/template.test.ts] Add an exact-row assertion (CT/01 amounts, payment period, endAmount), last endAmount 0, no null endAmount. — applied.
- [Data row 2] Opening-balance date 1900-01-01 looks odd; use a date before the first transaction. — applied (2023-10-01).
- [Data columns N, P] Add a sample customer name. — applied (N); P (`Mã`) left empty, optional.
- [src/ui/ColumnGuideDialog.tsx:21-37] Dialog names differ from the real header text; order A–Q matches. Pre-existing, not changed.
- [docs/RUN_GUIDE.md] "3 sheet" vs "4 sheet" wording and stale test count. Pre-existing, not changed.
- [data/template.xlsx] Byte copy can drift; delete or assert equality. — applied (equality test).

### Verified
- Root cause addressed: sheet `Data` first, 17 headers in parseDataRow order on row 1; running balance recomputed and correct; SDDK/0 is a valid
  opening balance with a matching level; other sheets unchanged.

### Tests
- [x] All tests passing — after applying suggestions: tsc clean, vitest 79 files / 639 tests, parity unchanged.
- [x] Test coverage adequate for the fix.

### Verdict: PASS
