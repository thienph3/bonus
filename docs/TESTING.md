# TESTING — Vitest

## Quick Start

```bash
npm test                           # Tất cả tests (397 tests)
npm test -- tests/parity.test     # Parity test: TS vs Dart app
npm test -- tests/core            # Core pipeline tests
npm test -- one-file.test         # Chỉ một file
```

## Test Organization

| Suite | Tests | Focus |
|-------|-------|-------|
| **parity.test.ts** | 1 | Input `data/input.xlsx` → TS pipeline → so sánh với Dart app (`data/dart_reference.json.gz`). Exact parity: 31,965 rows, 26,377 matching detail rows, bonus_1/2/3 từng dòng. |
| **round-trip.test.ts** | 2 | Import → calculate → open from D1 → verify results match in-memory pipeline. |
| **main-thread.test.ts** | 1 | Kiểm tra `src/ui/` không import `src/core/` hoặc Excel libraries (heavy work ở Web Worker). |
| **core/parse.test.ts** | 15 | parseNumber (null, int, double round, string, empty), parseDate (DateTime, Excel serial, formats), changeDateByHolidays |
| **core/dates.test.ts** | 8 | Epoch-day arithmetic, holiday shifts, payment-due-date calculation |
| **core/validate.test.ts** | 8 | Required fields, level matching (case-insensitive), error messages (Vietnamese) |
| **core/sort.test.ts** | 3 | Sort key: customer → branch → seasonal → type → paymentDueDate → amounts DESC; dartSort (Dart's unstable sort) behavior |
| **core/fifo.test.ts** | 9 | FIFO consumption, bonus_1/2/3 assignment, tier boundaries, reconciliation (pushed = consumed + remaining), group resets |
| **core/buildResults.test.ts** | 7 | Result rows, bonus calculation, edge cases (zero amounts, missing levels) |
| **core/holidays.test.ts** | 4 | Holiday date adjustment, epoch-day arithmetic |
| **core/rates.test.ts** | 20+ | Rates parsing (header, wildcards, case/space, invalid/duplicate/out-of-range/non-numeric rows, absent sheet, capping), precedence lookup (O(1) Map), rounding (half away from zero), equality with Flutter formula for single `*,*` row, rows without rate counted, `computeCustomerFinals` identity grouping |
| **core/merge.test.ts** | 10+ | applyMerges: empty list, single/multiple merges per field, case-insensitive + trimmed matching, FIFO group merging, identity preservation, without merges parity green |
| **core/issues.test.ts** | 15+ | buildIssueRows: missing required fields, no level (exact pair vs period mismatch), look-alike spellings with canonical suggestion, rows without rate, counts match overview |
| **core/profile.test.ts** | 10 | profileData: distinct value counts, field stats, look-alike detection, empty field counts, level coverage prediction, rates found, pairs without rate, quality score |
| **core/trace.test.ts** | 11 | traceCustomer: replay FIFO per group, stack snapshots, matches, tier reasons; every row of input.xlsx reproduces pipeline bonus_1/2/3 |
| **core/trace.large.test.ts** | 10 | trace.test on large customer (1000+ rows per group) |
| **excel/parse.test.ts** | 6 | read-excel-file: header detection, sheet selection, cell types (string, number, Date, null), nullable/default fields |
| **excel/write.test.ts** | 10+ | write-excel-file: export escaping (cells starting with `=`, `+`, `-`, `@`), 3–4 sheets (Summary, Result, Matching Detail, Merges), Summary/Result final_bonus_* and rate_* columns with rates, Merges sheet when confirmed, no formulas written |
| **excel/read.test.ts** | 6 | readWorkbook on data/input.xlsx: row counts, sheet detection |
| **excel/limits.test.ts** | 9 | Upload size ≤20 MiB, uncompressed ≤200 MiB, ratio ≤100:1, sheets ≤20, rows ≤100k, cell text ≤1000 |
| **api/client.test.ts** | 19 | Fetch wrapper, gzip chunking (PUT upload), error handling (ApiError), JSON size cap 64 KiB, chunk size cap 1.5 MiB |
| **api/chunks.test.ts** | 7 | Chunk API (PUT, GET, combine) |
| **worker/auth.test.ts** | 20 | Config rules (password ≥16 chars, 3 classes; session secret ≥32, ≥12 distinct), login success/fail, session verify, rate limits |
| **worker/auth-routing.test.ts** | 8 | Routing: 401 without cookie, 403 bad Origin, bad_path uses verified session for 400/401 |
| **worker/runs.test.ts** | 15 | CRUD: list, create, PUT chunks, GET chunks, complete, delete, 32k-row run writes ≤50 D1 rows |
| **worker/runs-util.test.ts** | 10 | Chunk storage (base64 TEXT, gzip magic), JSON cap 64 KiB, run cap 20 MiB, database cap 300 MB |
| **worker/protocol.test.ts** | 7 | Message types: parse → parsed (overview), calculate → done, errors (no_data) |
| **ui/overview/Overview.test.tsx** | 8 | OverviewView, OverviewSummary, OverviewFields, OverviewLevels rendering |
| **ui/debug/Debug.test.tsx** | 7 | DebugPanel, customer search (Autocomplete), trace rendering |
| **ui/debug/PageClamp.test.tsx** | 5 | Pagination: 10 steps per page, correct page bounds |
| **ui/debug/StepBound.test.tsx** | 4 | Snapshot size limits (≤50 stack items, ≤50 matches, etc.) |
| **ui/debug/TraceBound.test.tsx** | 3 | Trace incomplete flag, missing sortedIdx detection |
| **ui/hooks/useUnsavedGuard.test.ts** | 8 | Unsaved warning, beforeunload listener, guardAction dialog |
| **ui/viMessages.test.ts** | 3 | Vietnamese message formatting |
| **ui/clip.test.ts** | 1 | Clipboard utility |
| **Other ui/components** | 50+ | Dashboard, WorkerFlow, SummaryCards, PreviewView, SaveRunDialog, Shortcuts, RunSelector, ColumnGuideDialog, WarningsPanel, Login, App, etc. |

## Parity Test

```bash
npm test -- tests/parity.test
```

Compares TS port vs Dart reference (`data/dart_reference.json.gz`):
- **Input**: `data/input.xlsx` (31,965 rows)
- **Reference**: Dart app output (tag `flutter-final`) on the same file
- **Checks**:
  - Per-record: `bonus_1`, `bonus_2`, `bonus_3`, `type`, `paymentDueDate`, totals
  - Per-match: `increaseDocNumber`, `decreaseDocNumber`, `amountMatched`, `bonusTier`
  - Totals: `totalConsumed`, `totalRemaining`, `totalPushed`, reconciliation

**Expected**: 0 differences.

**If differences found**: Check `.kiro/delivery/2026-12-04-bonus-web/decisions.md` ("Parity reference is the Dart app..."); likely a known library difference. The TS port's `read-excel-file` reads more rows than Dart's `spreadsheet_decoder` by default. This is recorded in `docs/port-spec.md` §15.

## Regenerating Parity Reference

Only if `data/input.xlsx` changes:

```bash
# Temporarily check out flutter-final, run Dart app, dump output
# (see scripts/dart-reference/README.md for the full procedure)
```

## Running One File

```bash
npm test -- tests/core/fifo.test
npm test -- tests/worker/auth.test
npm test -- tests/excel/write.test
```

## Test Fixtures

Minimal test data:

```
tests/fixtures/
  empty.xlsx          Chỉ header, no data
  edge-cases.xlsx     Invalid records, duplicates, zero amounts
```

Regenerate if needed:

```bash
node tests/generate-fixtures.js
```

## Notes

### Main-thread guard

`tests/main-thread.test.ts` runs `tsc --noEmit` and checks that `src/ui/**` does not import from `src/core/` (pipeline), `src/excel/` (read-excel-file, write-excel-file), or `src/worker/` (Web Worker messages). This ensures heavy work stays off the main thread.

### Database (D1) adapter

Worker tests use a D1-shaped adapter (`worker/testDb.ts`) backed by Node's built-in SQLite (`node:sqlite`). Tests run real SQL, not mocks, so they catch query issues early.

### Environment

Tests run in Node 22.23.1 (see `.nvmrc`). Vitest 5.1.2, jsdom 31.0.1 for DOM tests.

## CI

```yaml
- run: npm ci
- run: npm run typecheck
- run: npm audit --omit=dev
- run: npm test
```

Expected: All 397 tests pass, `tsc` clean, `npm audit` = 0 vulnerabilities.
