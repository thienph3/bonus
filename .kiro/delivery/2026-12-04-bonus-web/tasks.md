# Tasks: Bonus web (replace Flutter app)

Plan: `.kiro/delivery/2026-12-04-bonus-web/plan.md`
Backup (done): branch `backup/flutter-app-2025-12-04`, tag `flutter-final` at `0c610d7`.
Reference setup: `../phamhuuthien`. Reference logic: `docs/LOGIC_CALCULATE.md`, `debt_matching/lib/data/services/*`.

Stop rule for every task: if Verify fails twice for the same reason, mark `[!]` with the error and stop; do not keep editing.
Common constraints: exact-pinned dependencies (≥ 7 days old), Node from `.nvmrc`, ≤ 150 LOC per file, ≤ 4 params per
function, integer VND, no `console` output of row content, no network calls with ledger data.

## Group 1: Research and test skeletons
- [x] Research and document SDK/framework APIs | `docs/tech.md`
  - **Context**: the Excel library choice drives parser limits, escaping and CSP; plan Risks and security cycle 2 (S9, S10, S12).
  - **Files**: write `docs/tech.md`; read `../phamhuuthien/{package.json,wrangler.jsonc,vite.config.ts,tsconfig.json,docs/tech.md}`.
  - **Accept**: `docs/tech.md` has, for each of React, MUI, Vite, Vitest, TypeScript, wrangler and the chosen Excel library and D1: exact version (≥ 7 days old), import paths, signatures, source URL, date. For the Excel library
    it states: pure JS (no WebAssembly) or not; whether zip sizes can be checked/counted while inflating; whether it can
    write an explicit string cell with `quotePrefix`; how dates and numbers are read. It also records whether
    `public/_headers` is honoured with `not_found_handling = single-page-application` and `run_worker_first: ["/api/*"]`,
    and that a Web Worker bundle loads under the plan's CSP. D1: binding API (`prepare/bind/batch`, binding an
    `ArrayBuffer` to a BLOB column), limits and the Free-plan daily write cap, migrations, test adapter. Rate-limit binding
    (copy the verified shape from `../phamhuuthien/docs/tech.md`). Browser: `CompressionStream('gzip')`, `crypto.subtle.digest`,
    `crypto.getRandomValues`. Worker: Web Crypto HMAC-SHA256 sign/verify and `crypto.subtle.timingSafeEqual` (or the verified constant-time alternative), `Set-Cookie` attributes and the `__Host-` prefix rules, Worker secrets (`wrangler secret put`, `.dev.vars` for local dev, how tests inject env). Chosen test tools for Worker + D1.
  - **Verify**: each documented pattern has a source URL or a command output from a throwaway script run in `mktemp -d`.
  - **Constraints**: do not touch repo files other than `docs/tech.md`; do not infer an API from its name (`doc-research`).
- [x] Write a port spec from the Dart code | `docs/port-spec.md`
  - **Context**: the TS port must match Dart behaviour exactly; a written spec stops implementers guessing.
  - **Files**: read `debt_matching/lib/data/services/{import_parser,import_service,pre_validation_service,calculate_validator,calculate_result_builder,calculate_service,calculate_fifo,export_builder,export_service,template_service}.dart`, `docs/LOGIC_CALCULATE.md`, `docs/DATABASE_SCHEMA.md`, `debt_matching/lib/core/utils/*` (holidays, dates); write `docs/port-spec.md`.
  - **Accept**: spec lists column mapping A-Q for Data and the Level/holiday sheets, validation rules and messages, type
    rules (incl. opening_balance), due-date and holiday-shift rules, exact sort key, FIFO rules, and export sheet layouts.
    Every rule cites the Dart file and function.
  - **Verify**: `grep -c "\.dart" docs/port-spec.md` is ≥ 15 and a reviewer can find each rule in the cited file.
  - **Constraints**: describe behaviour only; do not change Dart code; record anything that looks like a bug in `.kiro/delivery/2026-12-04-bonus-web/decisions.md` instead of fixing it.
- [x] Create golden fixtures and failing test skeletons | `tests/` (created in Group 2)
  - **Context**: test-first; the parity test is the acceptance test of the whole port.
  - **Files**: read `data/input.xlsx`, `data/result.xlsx`, `data/template.xlsx`; write `.kiro/delivery/2026-12-04-bonus-web/test-plan.md` listing every test with its expected input/output (parity, per-limit failing inputs, escaping per leading char, due dates, holidays, FIFO partial consumption, group reset, reconciliation, Delete all data).
  - **Accept**: test-plan covers every Test Strategy bullet in `plan.md`, each with a concrete example.
  - **Verify**: `grep -c "^- " .kiro/delivery/2026-12-04-bonus-web/test-plan.md` ≥ 25.
  - **Constraints**: no code in this task; do not copy customer data into any file outside `data/`.

## Group 2: Restructure and scaffold
- [x] Replace the Flutter tree with the Vite + React + TS + MUI scaffold | repo root
  - **Context**: web replaces the app; everything removed stays recoverable from `flutter-final`.
  - **Files**: `git mv` `assets/*` illustrations into `src/assets/`, `debt_matching/assets/template.xlsx` into `public/`; delete `debt_matching/`, `assets/`, `prompts/`; create `.nvmrc`, `package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/{core,worker,api,excel,ui}/`, `worker/`, `.gitignore` (add `node_modules/`, `dist/`, `.wrangler/`). Mirror `../phamhuuthien` conventions; versions from `docs/tech.md`.
  - **Accept**: `npm ci && npm run build && npm test` succeed on an empty app showing the MUI theme; `git ls-tree -r flutter-final --name-only | grep -c debt_matching` still > 0 (backup intact); `data/` and `docs/` untouched.
  - **Verify**: `npm ci && npm run build && npm test`; `git tag -l flutter-final`.
  - **Constraints**: do not delete `data/`, `docs/`, `.kiro/`; do not force-push or rewrite history; do not add dependencies beyond `docs/tech.md`. Confirm `git branch --list 'backup/*'` exists before deleting anything.

## Group 3: Core logic (parallel; disjoint files)
- [x] Types, dates, holidays, validation, result builder | `src/core/{types,dates,holidays,validate,buildResults}.ts` + tests
  - **Context**: port Dart rules for due dates and validation without time-zone drift.
  - **Files**: `src/core/*`; read `docs/port-spec.md`; tests in `src/core/*.test.ts`.
  - **Accept**: `npx vitest run src/core` passes; dates are epoch-day integers; holiday shift matches the Dart iteration cap (1000); `Map` for group keys; amounts rejected if non-finite or > `Number.MAX_SAFE_INTEGER`.
  - **Verify**: `npx vitest run src/core && npx tsc --noEmit`.
  - **Constraints**: pure functions only (no DOM, no IndexedDB); do not touch `sort`/`fifo` files.
- [x] Sort and FIFO | `src/core/{sort,fifo}.ts` + tests
  - **Context**: the matching engine; must reproduce `computeFifo` and `_getSortedValidResults` exactly.
  - **Files**: `src/core/sort.ts`, `src/core/fifo.ts`, tests; read `calculate_fifo.dart`, `calculate_service.dart`, `docs/port-spec.md`.
  - **Accept**: tests cover partial consumption, group reset, bonus vs non_bonus items, tier 1/2/3/none, reconciliation `pushed = consumed + remaining`; `npx vitest run src/core/fifo src/core/sort` passes.
  - **Verify**: `npx vitest run src/core && npx tsc --noEmit`.
  - **Constraints**: keep decrease rows' `paymentDueDate` in the sort key (plan "Known behaviour"); no fix of suspected bugs.
- [x] Excel read/write with limits and escaping | `src/excel/*` + tests
  - **Context**: the untrusted-input boundary and the formula-injection boundary (plan "Security controls").
  - **Files**: `src/excel/{read,write,limits,escape}.ts`, tests; read `docs/tech.md`, `data/template.xlsx`.
  - **Accept**: every parser limit in the plan has a failing-input test (size, extension, magic bytes, ratio incl. a forged central directory, sheets, rows, cell length, bad amount); actual inflated bytes are counted; escaping tested for `= + - @ \t \r \n`; numbers unchanged; export name is `CKTT_<period>.xlsx`; the library is imported only here.
  - **Verify**: `npx vitest run src/excel && npx tsc --noEmit`.
  - **Constraints**: never emit a formula-type cell from data; only the library named in `docs/tech.md`; no network access.
- [x] Worker login and session (fail closed) | `worker/auth.ts`, `worker/auth.test.ts`, `.dev.vars.example`, `.gitignore`
  - **Context**: single-user login with secrets from env (plan "Simple single-user login", "Session").
  - **Files**: `worker/auth.ts` (config check, D1 failed-login window using the `login_failures(window INTEGER PRIMARY KEY, count INTEGER)` table created by `worker/migrations/0001_init.sql`, constant-time credential compare, sign/verify cookie, login/logout/me handlers), tests, `.dev.vars.example` (placeholders only: `APP_USER=`, `APP_PASSWORD=`, `SESSION_SECRET=`, `DEV_INSECURE_COOKIE=`), add `.dev.vars`, `.env` and `.env.*` to `.gitignore`; read `docs/tech.md`.
  - **Accept**: tests in the plan's "Worker tests" for auth pass: every config rule in the plan violated → 503; right credentials → 204 + exact cookie attributes; wrong user, wrong password, missing fields → identical 401; tampered, foreign-signature and expired cookies → 401; logout clears; login rate limit → 429; `.dev.vars` and `.env` are ignored by git (`git check-ignore .dev.vars .env` succeeds); every config rule in the plan has a failing test (placeholder, short or low-diversity password, short or equal-to-password session secret, missing or throwing rate-limit binding); the cookie checks in "Session" (exact-payload HMAC, `sub`, `exp`, `iat`, `Max-Age`, wrong-length signature) and the D1 failed-login window (20 failures → 429) are tested; `Origin: null` → 403; the failure counter stops at 20 and a D1 error on it → 503; `DEV_INSECURE_COOKIE` on a non-localhost host → 503; a 32-character run of one letter as `SESSION_SECRET` → 503; unauthenticated mutation with a bad Origin → 401 (order config → session → Origin); other methods on login/logout/me → 401; trailing slash and `..` paths rejected.
  - **Verify**: `npx vitest run worker/auth && npx tsc --noEmit && git check-ignore .dev.vars .env`.
  - **Constraints**: never log or return the password, username or secret; compare SHA-256 digests of both user and password even if the user is wrong; verify the cookie with `crypto.subtle.verify`; the dev cookie name only when `DEV_INSECURE_COOKIE=1`; secrets only from `env`; no password hash in D1; no new dependency beyond `docs/tech.md`.
- [x] Worker API on D1 | `worker/{index,runs,limits}.ts`, `worker/migrations/0001_init.sql`
  - **Context**: the Worker is the storage API in front of D1; every data route is behind the session check (plan "Worker API").
  - **Files**: `worker/index.ts` (router; calls `auth.ts` before every data route), `worker/runs.ts`, `worker/limits.ts`, `worker/migrations/0001_init.sql` (tables `runs`, `run_chunks`, `login_failures(window INTEGER PRIMARY KEY, count INTEGER)`, indexes), tests `worker/*.test.ts`; read `docs/tech.md`.
  - **Accept**: every endpoint and cap in the plan works; the plan's "Worker tests" for data routes pass (401 without a valid cookie on every data route, Origin check incl. missing `Origin`, id/kind/seq/period validation, streamed-body 413, run/chunk/byte caps, incomplete runs hidden, delete removes chunks, forced D1 failure → generic 500, `no-store` + `nosniff`, a 32k-row run writes ≤ 50 D1 rows).
  - **Verify**: `npx vitest run worker && npx tsc --noEmit`.
  - **Constraints**: parameterized SQL only; no CORS headers; no new dependency beyond `docs/tech.md`; do not run migrations against a real database; add a `SHORTCUT:` comment on the read-then-write byte cap in `runs.ts` (racy, single user). Depends on `auth.ts` exports; agree on its function names first (single file contract, listed at the top of `worker/auth.ts`).
- [x] Browser API client with gzip chunking | `src/api/*` + tests
  - **Context**: upload/download runs as a few compressed chunks to stay under D1 write caps.
  - **Files**: `src/api/{client,chunks}.ts`, tests; read the plan "Persistence" and "Worker API".
  - **Accept**: chunks ≤ 1 MiB compressed; round trip of the parity dataset restores identical results; inflated size per chunk capped at 64 MiB; sends requests with `credentials: 'same-origin'`, exposes `login/logout/me`, and treats a 401 as "logged out"; a failed upload deletes the partial run; `deleteAll()` and `deleteRun()` exist; no `console` of row content; no `localStorage` for ledger data.
  - **Verify**: `npx vitest run src/api && npx tsc --noEmit`.
  - **Constraints**: only `fetch` to same-origin `/api/*`; no third-party hosts; no `localStorage`/`sessionStorage` for ledger data or credentials.

## Group 4: Pipeline, worker, UI
- [x] Pipeline + Web Worker + parity test | `src/worker/*`, `src/core/pipeline.ts`, `tests/parity.test.ts`
  - **Context**: wire parse → validate → build → sort → FIFO → totals; run it off the main thread; prove it equals the Dart output.
  - **Files**: `src/core/pipeline.ts`, `src/worker/pipeline.worker.ts`, `tests/parity.test.ts`; read `data/input.xlsx`, `data/result.xlsx`.
  - **Accept**: parity test compares every row and every matching-detail row with the Dart app's output `data/dart_reference.json.gz` with zero differences (see decisions.md: `result.xlsx` is from an older Python version and is not the reference); the worker posts progress; 32k-row run time recorded in `docs/port-spec.md` and the main thread is never blocked > 100 ms (measured in a browser or Playwright-free timing harness described in the test-plan).
  - **Verify**: `npx vitest run tests/parity.test.ts && npm run build`.
  - **Constraints**: if parity fails, fix the port, never the expected file; if the Dart output looks wrong, log it in `decisions.md` and keep parity.
  - **Resolved**: parity reached against the Dart app output (`data/dart_reference.json.gz`); see decisions.md "Parity reference is the Dart app".
- [x] Dashboard UI | `src/ui/*`, `src/App.tsx`, `src/main.tsx`
  - **Context**: the single-screen state machine `initial → processing → preview → exported → error` and v1 scope in the plan.
  - **Files**: `src/ui/**`, reuse illustrations from `src/assets/`; read `debt_matching/lib/presentation/dashboard/**` for layout and Vietnamese copy.
  - **Accept**: open file (button + Ctrl+O), progress, preview (summary cards, warnings with opening_balance shown separately, top records, reconciliation), export (Ctrl+E), period list/open/delete, column-guide dialog, template download, light/dark theme, **Delete run** and **Delete all runs**, a login page (username + password; generic error; password field `type=password` with `autocomplete=current-password`; no credentials kept in app state after submit), a logout button, a banner recommending sample data until Access/MFA is added, and a notice that history is stored in D1 (not encrypted by the app) with point-in-time copies kept up to 7 days after deletion; component tests for login success/failure, 401 → back to login, and logout; parse errors shown as truncated text; no `dangerouslySetInnerHTML`; component tests for each state and for Delete all data.
  - **Verify**: `npx vitest run src/ui && npx tsc --noEmit && npm run build`.
  - **Constraints**: depends on the worker message contract defined in `src/worker/messages.ts` (create it first in this group, share with the task above); no new dependencies beyond `docs/tech.md`.

## Group 5: Cloudflare config
- [x] wrangler config, headers, deploy runbook | `wrangler.jsonc`, `public/_headers`, `docs/runbooks/deploy.md`
  - **Context**: deploy like `../phamhuuthien` with a single-user login (plan "Cloudflare").
  - **Files**: `wrangler.jsonc` (`name`, `compatibility_date`, `build.command`, `main: worker/index.ts`, `assets` with SPA fallback and `run_worker_first: ["/api/*"]`, `preview_urls: false`, `observability` off, D1 binding `DB`, `ratelimits` for login and API; no secrets), `public/_headers` (exact headers from the plan), `docs/runbooks/deploy.md` (Git-connected deploy; creating the D1 database and applying migrations; generating values (`openssl rand -base64 18` for the password, `openssl rand -base64 32` for `SESSION_SECRET`), setting secrets with `npx wrangler secret put APP_USER|APP_PASSWORD|SESSION_SECRET` as runtime secrets (never Workers Builds build variables) and `.dev.vars` for local dev; regenerate-until-valid note for the password, recovery from a failed-login lock (wait 15 minutes or clear `login_failures`), rotating the password and `SESSION_SECRET` together (rotating the secret is the only revocation and signs everyone out); smoke tests from the plan; rollback; "add Access/MFA before real ledgers").
  - **Accept**: `npm run build && npx wrangler deploy --dry-run` succeeds and lists the `DB` and `ASSETS` bindings and the rate limits; `dist/_headers` has every header from the plan; built bundle has no external URLs and no secret names' values; no production source maps; a pre-deploy check fails if `database_id` is still a placeholder.
  - **Verify**: `npm run build && npx wrangler deploy --dry-run && grep -c "Content-Security-Policy" dist/_headers`.
  - **Constraints**: do NOT run `wrangler deploy`, `wrangler secret put`, `wrangler d1 create` or `wrangler d1 migrations apply --remote`; no secrets in any file; leave `database_id` as a marked placeholder until the owner provisions it.

## Fix Group 1: Address review cycle 1
Contract decided by the orchestrator (both tasks code against it):
- D1 chunk kinds become `results`, `matching`, `meta` (migration 0001 is not deployed yet, so edit it in place). `meta` holds one gzip JSON
  object `{ warnings, summaryRows, validationMessage, totals }`. The `summary` sent to `/complete` is **flat**: `{ rows, customers, totalBonus, bonus1,
  bonus2, bonus3, pushed, consumed, remaining }` (numbers only), used by the run list.
- Shared response types live in `src/api/types.ts` and are imported by `worker/runs.ts` (type-only import): `RunInfo = { id, name, period, createdAt
  (epoch ms), summary, chunks: { results, matching, meta } }`. The Worker returns exactly that shape for list and get.
- `src/api/client.ts` throws `ApiError { status, code }` for every non-2xx (and `UnauthorizedError` for 401).
- Export and stored results need the input columns: `PipelineRow` gains the MainRow input fields used by port-spec §10.1.

- [x] Fix the API contract, Worker caps and client errors | `worker/*`, `worker/migrations/0001_init.sql`, `src/api/*`
  - **Context**: review cycle 1 Criticals 1-3 and the Worker warnings.
  - **Files**: `worker/{runs,limits,index}.ts` (split `runs.ts` ≤ 150 LOC), migration, `src/api/{types,client,chunks}.ts`, tests split so no file > 200 LOC (`worker/auth.test.ts`, `worker/runs.test.ts`, `src/api/client.test.ts`).
  - **Accept**: contract above; `MAX_CHUNK_BYTES` such that base64 ≤ 1,900,000 bytes; body cap enforced on streamed bytes (Content-Length pre-check + counting reader; test without Content-Length); `complete` requires seqs exactly 0..n-1 per kind; stale uploads cleaned before the run-count check and only complete runs count; tests for every cap, count/seq mismatch, 415, 409 not_uploading, bad id/kind, complete → list → get → chunk bytes, realistic summary/meta; a **client↔Worker round-trip test** (fetch routed to `worker.fetch` with `testDb`) on the parity dataset (`data/input.xlsx`) that saves and reopens a run and gets identical rows, matching and meta; ≤ 50 D1 rows written for that run; client tests for 409/413/500 on create, chunk, complete, delete.
  - **Verify**: `npx vitest run worker src/api tests && npx tsc --noEmit`.
  - **Constraints**: keep auth behaviour; no new dependencies; files ≤ 150 LOC (tests ≤ 200); stop rule.
- [x] Fix export columns, run selector, worker errors and UI tests | `src/core/pipeline.ts`, `src/ui/*`, `src/worker/*`, `src/excel/write.ts`
  - **Context**: review cycle 1 Criticals 4-5 and the UI warnings; main-thread rule (plan T-210).
  - **Files**: `src/core/pipeline.ts` (carry input fields), `src/ui/**`, `src/worker/{messages,pipeline.worker}.ts`, `src/excel/{write,escape}.ts`, tests.
  - **Accept**: Result sheet input columns filled (export test against `data/input.xlsx` values); export workbook is built **in the Web Worker** (new message pair) so neither import nor export runs heavy work on the main thread, and a test asserts `src/ui/**` never imports `src/core/pipeline`, `src/excel/read` or `src/excel/write` at runtime; run list with an explicit Open action (the only run can be opened, delete targets the chosen run); worker `onerror`/`onmessageerror` and file read errors → error state; open/save/delete errors shown in Vietnamese; Ctrl/Cmd+O and Ctrl/Cmd+E; tests for file → worker → preview, save, open saved run, shortcuts, export download, opening_balance in WarningsPanel, worker error; uses `src/api/types.ts` and `ApiError` from the other task (coordinate by reading them; if absent, wait/stop and report).
  - **Verify**: `npx vitest run && npx tsc --noEmit && npm run build`.
  - **Constraints**: depends on the API task's `src/api/types.ts` and `client.ts`; no new dependencies; files ≤ 150 LOC (tests ≤ 200); stop rule.
- [x] Docs, steering and leftovers | `plan.md`, `docs/port-spec.md`, `.kiro/steering.md`, leftovers
  - **Context**: stale references to `result.xlsx` as the reference; Flutter-era steering; small suggestions.
  - **Accept**: plan/port-spec describe `data/dart_reference.json.gz` as the parity reference; resolved open questions closed; steering describes the web architecture; `.gitkeep` leftovers removed.
  - **Verify**: `grep -n "result.xlsx" .kiro/delivery/2026-12-04-bonus-web/plan.md docs/port-spec.md` only shows "not the reference" context.
  - **Constraints**: orchestrator task; stop rule.

## Fix Group 2: Address review cycle 2 (last allowed cycle follows)
- [x] UI: runs loop, export of opened runs, real useWorker tests, guard | `src/ui/**`, `tests/main-thread.test.ts`, `tests/roundtrip.test.ts`
  - **Context**: review cycle 2 Critical and UI warnings, plus UI suggestions, so cycle 3 can pass.
  - **Accept**: `useRuns` keeps callbacks in a ref, `loadRuns` stable, a test with `mockImplementation(async () => [])` asserts one `listRuns` call after mount; `loadRuns` errors other than 401 show the Vietnamese message; Worker created lazily by a shared `getWorker()` for run and export, export of an opened run works (test); tests of the real `useWorker` with a fake `Worker` class (onerror, onmessageerror, arrayBuffer failure, export_done → download with `CKTT_<period>.xlsx`, export_error → message, export before any run); Dashboard-level tests: open run → preview rendered from stored data, save error message; "Lưu kỳ" hidden for an opened run; `URL.revokeObjectURL` in a `setTimeout`; export period for an unsaved run is taken from the data (latest document month) instead of the current UTC month, or asked in the export flow; `flatSummary` exported from a small module and used by `tests/roundtrip.test.ts`; guard matches any `(../)+` depth, `import(` and multi-line imports, with test cases that must be flagged; add a `SHORTCUT:` comment where save/open still do JSON/gzip work on the main thread, naming the ceiling (about 32k rows) and the upgrade path (move to the Web Worker).
  - **Verify**: `npx vitest run && npx tsc --noEmit && npm run build`.
  - **Constraints**: do not edit `worker/**` or `src/api/**`; files ≤ 150 LOC (tests ≤ 200); no new dependencies; stop rule.
- [x] Worker: missing edge-case tests and small hardening | `worker/**`, `src/api/client.test.ts`, `plan.md` text
  - **Context**: review cycle 2 Worker warning and suggestions.
  - **Accept**: tests for bad id and bad kind on chunk routes (400), stale uploading run older than 1 h not counted toward `too_many_uploading` and its chunks removed, `complete` with nested/invalid summary (400 bad_summary), declared count > uploaded (409/400); `getChunk` only for complete runs (test); `complete` UPDATE has `AND status='uploading'` (test a second complete → 409); drop or maintain `runs.bytes` consistently; `readJson` checks Content-Length before reading; shared test helpers (`mkReq`, `fakeGzip`) moved into `worker/testEnv.ts`; client test for `complete` 409 with the cleanup DELETE; plan.md structure lists `runs-*.ts` and persistence text matches 1.4 MB raw chunks and the three kinds.
  - **Verify**: `npx vitest run worker src/api tests && npx tsc --noEmit`.
  - **Constraints**: do not edit `src/ui/**`; keep the API contract; files ≤ 150 LOC (tests ≤ 200); stop rule.

## Fix Group 3: Address review cycle 3 (owner Budget override for cycle 4)
- [x] Missing tests and small fixes from cycle 3 | `src/ui/**`, `worker/**`, `tests/main-thread.test.ts`
  - **Context**: review cycle 3 Warnings (missing tests) and Suggestions.
  - **Accept**: tests for the export period of an unsaved run (latest document month as `YYYY-MM`, a month-boundary date, fallback when no row has a date) by exporting `deriveExportPeriod` or asserting the posted `period`; Worker tests for the 64 KiB JSON cap (`Content-Length: 70000` → 413 `too_large`, body over 64 KiB with no or a lying Content-Length → 413) on `POST /api/runs` and `/complete`; `readJson` rejects non-object bodies (`null`, arrays, numbers) with 400 `bad_json` (test); Ctrl/Cmd+E ignored unless a preview is shown (test); `workerRef` reset on Worker `onerror` (test that the next export creates a new Worker); main-thread guard also matches `export … from` (test); a Dashboard/AppShell-level test asserting `listRuns` is called once after mount; no `as any` in `WorkerFlow.test.tsx`.
  - **Verify**: `npx vitest run && npx tsc --noEmit && npm run build`.
  - **Constraints**: keep the API contract; files ≤ 150 LOC (tests ≤ 200); no new dependencies; stop rule.

## Group 6: Review gate
- [x] Code review of all implementation groups | `.kiro/delivery/2026-12-04-bonus-web/review.md`
  - **Accept**: reviewer wrote findings with verdict PASS; zero critical, zero warnings; `npm ci && npm test && npm run build` pass.
  - **Verify**: `bash ~/.kiro/tools/check-review-verdict.sh .kiro/delivery/2026-12-04-bonus-web/review.md`
  - **Constraints**: do not proceed until PASS. Three cycles maximum; exit 3 means stop and escalate. Never wrap in `/goal`.

## Group 7: Security review gate
- [x] Security review of all implementation groups | `.kiro/delivery/2026-12-04-bonus-web/security-review.md`
  - **Accept**: `security-reviewer` verdict PASS; zero critical, zero warnings; covers parser limits, escaping, CSP/headers, login/session (fail-closed config, cookie attributes, timing, rate limit), Origin checks, SQL parameterization, API caps and rate limits, secret handling (`.dev.vars`, bundle, logs), Delete run/all, `npm audit`.
  - **Verify**: `bash ~/.kiro/tools/check-review-verdict.sh .kiro/delivery/2026-12-04-bonus-web/security-review.md`
  - **Constraints**: runs only after Group 6 PASS; sequential. Three cycles maximum. Never wrap in `/goal`.

## Fix Group 4: Address security review cycle 1
- [x] Security fixes and missing security tests | `worker/**`, `.gitignore`, `wrangler.jsonc`, `src/excel/read.ts`, `tests/headers.test.ts`
  - **Context**: security-review.md cycle 1 W8-W10 and suggestions S39-S48.
  - **Accept**: W8 login rejects a missing, non-integer or > 1024 Content-Length and reads the body with a counting reader (reuse the `readBinaryBody` pattern), test with an oversize and a chunked body; W9 `ipKey` expands IPv6 to 8 groups before taking the /64 and treats `::ffff:a.b.c.d` as IPv4, tests (`2001:db8::1` and `2001:db8::2` same key, full form, IPv4, mapped IPv4) through `CF-Connecting-IP`; W10 every listed control has a test; S39 IP and global login rate limits checked before the D1 failure read (tests still pass for the window); S40 streamed counting in `readJson`; S41 exact media type (split at `;`, trim, lower-case) for JSON and octet-stream routes and `application/json` required on login; S42 `validSeq` uses `/^\d{1,3}$/` within 0..999; S43 1,000-character cap for level and holiday cells; S44 `.gitignore` adds `.dev.vars.*` with `!.dev.vars.example`; S45 both compares always run (no short-circuit); S46 `build.command` runs `npm run build && npm run predeploy:check` only if the placeholder check would not break `wrangler deploy --dry-run` locally, otherwise document the CI step in the runbook; S47 `tests/headers.test.ts` parses `public/_headers` and pins every header value; S48 `bad_path` returns 401 unless the session is valid, then 400 (align code, test and decisions.md).
  - **Verify**: `npx vitest run && npx tsc --noEmit && npm run build && npx wrangler deploy --dry-run`.
  - **Constraints**: keep all existing behaviour and tests otherwise; files ≤ 150 LOC (tests ≤ 200); no new dependencies; stop rule.

## Group 8: Documentation update
- [x] Update documentation for plan changes | `README.md`, `docs/`
  - **Accept**: README describes the web app (purpose, workflow, develop/build/test, structure, Cloudflare deploy with D1, the login and secrets setup, link to the backup branch/tag); `docs/RUN_GUIDE.md`, `docs/TESTING.md`, `docs/DATABASE_SCHEMA.md` (now D1 `runs` + `run_chunks`), `docs/LOGIC_CALCULATE.md` (file paths) updated; no Flutter commands left; deferred v2 features listed.
  - **Verify**: `grep -rEn "flutter|debt_matching|Isolate|Drift|IndexedDB" README.md docs/ || true` shows only intentional references to the backup; `grep -r 'TODO\|FIXME\|PLACEHOLDER' README.md docs/ || true` is empty.
  - **Constraints**: do not document descoped or `[!]` features; Vietnamese for user-facing app copy and existing docs language.
