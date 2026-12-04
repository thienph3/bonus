# TESTING — Vitest

## Quick Start

```bash
npm test                           # Tất cả tests (280 tests)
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
| **core/validate.test.ts** | 10 | Required fields, level matching (case-insensitive), error messages (Vietnamese) |
| **core/sort.test.ts** | 8 | Sort key: customer → branch → seasonal → type → paymentDueDate → amounts DESC; dartSort (Dart's unstable sort) behavior |
| **core/fifo.test.ts** | 20 | FIFO consumption, bonus_1/2/3 assignment, tier boundaries, reconciliation (pushed = consumed + remaining), group resets |
| **core/export-rows.test.ts** | 6 | Result rows, bonus calculation, edge cases (zero amounts, missing levels) |
| **excel/parse.test.ts** | 8 | read-excel-file: header detection, sheet selection, cell types (string, number, Date, null), nullable/default fields |
| **excel/write.test.ts** | 10 | write-excel-file: export escaping (cells starting with `=`, `+`, `-`, `@`), 3 sheets (Summary, Result, Matching Detail), no formulas written |
| **excel/limits.test.ts** | 6 | Upload size ≤20 MiB, uncompressed ≤200 MiB, ratio ≤100:1, sheets ≤20, rows ≤100k, cell text ≤1000 |
| **api/client.test.ts** | 10 | Fetch wrapper, gzip chunking (PUT upload), error handling (ApiError), JSON size cap 64 KiB, chunk size cap 1.5 MiB |
| **worker/auth.test.ts** | 20 | Config rules (password ≥16 chars, 3 classes; session secret ≥32, ≥12 distinct), login success/fail, session verify, rate limits |
| **worker/auth-routing.test.ts** | 8 | Routing: 401 without cookie, 403 bad Origin, bad_path uses verified session for 400/401 |
| **worker/runs.test.ts** | 15 | CRUD: list, create, PUT chunks, GET chunks, complete, delete, 32k-row run writes ≤50 D1 rows |
| **worker/runs-util.test.ts** | 10 | Chunk storage (base64 TEXT, gzip magic), JSON cap 64 KiB, run cap 20 MiB, database cap 300 MB |
| **security/*.test.ts** | 20 | Parser limits, export escaping, CSP headers, no secrets in bundle |
| **perf/*.test.ts** | 2 | 32k-row import completes without blocking main thread >100 ms |
| **Other** | 90+ | ui/ hooks, components, state machine, D1 adapter, misc |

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

Expected: All 280 tests pass, `tsc` clean, `npm audit` = 0 vulnerabilities.
