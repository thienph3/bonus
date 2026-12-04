# Project Steering — CKTT Bonus web

The Flutter/Windows app was replaced by a web app on 2026-12-04. The Flutter code is kept at tag `flutter-final`
(branch `backup/flutter-app-2025-12-04`). Plan: `.kiro/delivery/2026-12-04-bonus-web/`.

## Code Constraints

- **Max 150 LOC per source file**, tests may go to 200; split into focused files if exceeding
- **No file > 200 LOC** including imports and comments
- **Max 4 parameters** per function; pass an options object if more
- **Keep the Dart behaviour.** `src/core/` reproduces the Dart app exactly (`tests/parity.test.ts` against
  `data/dart_reference.json.gz`). Any change to calculation results is a business decision, not a refactor.

## Architecture

```
src/
  core/      pure calculation pipeline (parse, validate, buildResults, dartSort, sort, fifo, pipeline); no DOM
  excel/     the only code that imports read-excel-file / write-excel-file / fflate; parser limits, export escaping
  worker/    Web Worker: import + calculate + export off the main thread; typed messages in messages.ts
  api/       browser client for /api/* (gzip chunking, ApiError); shared response types in types.ts
  ui/        React + MUI single screen (hooks/ for worker and runs state)
worker/      Cloudflare Worker: auth (login, session, config rules), runs API on D1, migrations/
tests/       parity, round trip, perf, main-thread guard
```

### Design Rules

- **Heavy work never runs on the main thread**: parsing, calculating and building the export happen in the Web Worker.
  `tests/main-thread.test.ts` enforces that `src/ui` does not import the pipeline or the Excel libraries.
- **Dates are epoch-days, money is integer VND.** No `Date` arithmetic, no floating point in matching.
- **Sorting that affects results uses `dartSort`** (Dart's unstable algorithm), never `Array.prototype.sort`.
- **D1 stores a run as a few gzip+base64 chunks** (`results`, `matching`, `meta`), not one row per record, to stay under
  the Free-plan write limit. All SQL is parameterized.
- **The Worker fails closed**: missing or weak secrets, missing rate-limit bindings or D1 errors on login return 503.
- **No row content in logs, errors or responses.**

## UI Conventions

- **MUI** with the theme in `src/theme`; light and dark via `useColorScheme`
- **Single-screen** layout; the AppState `initial → processing → preview → exported → error` drives content
- **Numbers**: `Intl.NumberFormat('vi-VN')`
- **Language**: UI text in Vietnamese, code/comments in English
- **Destructive actions**: always confirm in a dialog
- **Errors**: Vietnamese messages for the user, never cell content

## Naming

- Files: `camelCase.ts`, components `PascalCase.tsx`, tests `<name>.test.ts(x)`
- Types and components: `PascalCase`; variables and functions: `camelCase`
- D1 tables and columns: `snake_case`

## Dependencies (exact pins, see docs/tech.md)

- React 19, MUI 9, Vite 8, Vitest 5, TypeScript 5.9, wrangler 4
- Excel: `read-excel-file`, `write-excel-file`, `fflate`
- Node from `.nvmrc` (22.23.1)
