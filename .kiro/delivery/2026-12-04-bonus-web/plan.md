---
depth: standard
---
# Bonus web: replace the Flutter app with a Cloudflare-hosted web app

## Context
CKTT (chiết khấu thanh toán đúng hạn) is a Flutter/Windows desktop app: import a TK 131 ledger from Excel, FIFO-match
payments against sales, compute 3-tier bonus-eligible amounts, export Excel. Owner wants it on the web, hosted on
Cloudflare the same way `../phamhuuthien` is (Vite + React + TS + MUI, one Worker serving static assets, deploy from Git
with `npx wrangler deploy`). The web app **replaces** the Flutter app. Owner decisions: **keep the current logic and port
it first** (no behaviour changes), **history lives in Cloudflare D1** behind a Worker API. **Public demo URL, no Cloudflare
Access, but a simple single-user login** (one default user; username and password come from environment secrets).

Backup done before any change: branch `backup/flutter-app-2025-12-04` and tag `flutter-final`, both at `0c610d7`.
Reference logic: `docs/LOGIC_CALCULATE.md`, `debt_matching/lib/data/services/*`.
Reference setup: `../phamhuuthien/{wrangler.jsonc,package.json,.nvmrc,vite.config.ts,README.md}`.

## Decision
- **Computation runs in the browser (Web Worker); the Cloudflare Worker is the storage API in front of D1.**
  Workers Free allows ~10 ms CPU per request and the Dart port needed > 30 s on 32k rows, so FIFO stays client-side. The
  Worker never runs the matching; it validates and stores/returns what the browser sends. `src/core/` stays pure so it can
  move into the Worker later.
- **Port, don't redesign.** Parse, validate, sort, FIFO and export become pure TypeScript functions with the same
  behaviour as the Dart code (including behaviour that may be a bug; see decisions.md). `computeFifo` is already a pure
  function over plain maps, so it ports 1:1.
- **Heavy work in a Web Worker** (replaces `Isolate.run`). Measure against `data/input.xlsx` (about 32k rows); the UI
  must stay responsive.
- **Persistence: D1 as a chunk store, not row-per-record.** Workers Free D1 allows 100,000 rows written per day
  (source: developers.cloudflare.com/d1/platform/pricing). One import writes ~32k input rows + ~32k results + the matching
  details, which would exceed that in one run. So each run is stored as: one `runs` row (name, status, summary JSON,
  created) and a few `run_chunks` rows (`run_id, kind, seq, data`), where `data` is a gzip-compressed JSON block of
  one of three kinds — `results` (input rows), `matching` (FIFO detail), `meta` (warnings, summaryRows, validationMessage, totals) — (CompressionStream in the browser, ≤ 1.4 MB raw / base64 ≤ 1.9 MB per chunk, under the 2,000,000-byte D1 row limit; BLOBs read back as number arrays, so they are not used).
  A run costs about 10-30 rows written, and listing/opening a run is a handful of reads. The browser decompresses and
  does summary, top records and export locally. Free-plan storage limits (500 MB per database) are checked in Group 1.
- **Simple single-user login in the Worker (owner decision); no Cloudflare Access.** One default user. `APP_USER`,
  `APP_PASSWORD` and `SESSION_SECRET` are Worker secrets (`wrangler secret put`; locally in git-ignored `.dev.vars`, with a
  committed `.dev.vars.example` holding placeholders only). `POST /api/login` compares both fields in constant time and sets a
  signed session cookie; every other `/api/*` call requires it. The Worker fails closed: if any of the three secrets is missing, or
  a config rule fails (below), every `/api/*` request returns 503 and nothing is stored. This is one factor
  with one shared password, so it is suitable for a demo and for low-sensitivity data; before real ledgers are stored, add
  Cloudflare Access (or MFA) in front.
  **Config rules (fail closed, each tested):** `APP_USER` and `APP_PASSWORD` present and not a placeholder (the strings in
  `.dev.vars.example`); `APP_PASSWORD` ≥ 16 characters with at least 3 of 4 character classes (lower, upper, digit, symbol) and not in a
  small denylist of common passwords; `SESSION_SECRET` ≥ 32 characters with ≥ 12 distinct characters, not equal to `APP_PASSWORD`, not a placeholder; `DEV_INSECURE_COOKIE` honoured only when the request host is `localhost` or `127.0.0.1` (otherwise 503); the `LOGIN_*`
  and `API_*` rate-limit bindings exist and do not throw (a missing or throwing binding returns 503 on login and on every data route).
  The runbook (regenerate until the config check passes, since a random value occasionally lacks a character class) generates both with `openssl rand -base64 18` (password) and `openssl rand -base64 32` (session secret). The login page is the only unauthenticated UI; the static bundle itself is public and
  contains no data. Runs belong to the single user (no per-visitor key); caps and rate limits still apply.
- **Parity gate:** `data/input.xlsx` run through the TypeScript code must match the Dart app's own output on the same file, stored as `data/dart_reference.json.gz` (`data/result.xlsx` comes from an older Python version and is not the reference; see decisions.md)
  exactly, including per-record bonus_1/2/3 and every matching-detail row. This is the acceptance test for the port.
- **Scope of v1:** import, pre-validation, calculate, preview (summary, warnings, top records, reconciliation),
  export (Summary + Result + Matching Detail), multi-period list/open/delete, template download, light/dark theme,
  and **"Delete all data"** (required, wipes D1 content; see Security controls).
  **Deferred to v2:** cross-period compare, per-record bonus override, keyboard shortcuts beyond Ctrl+O/Ctrl+E,
  sample verification service. These stay in the backup branch.

Rejected: matching inside the Worker (CPU limits on Workers Free; revisit on Workers Paid); D1 row-per-record (would
exceed 100k writes/day on Free in one import); Cloudflare Access (owner prefers an in-app login); a user table or OAuth
(single user only); storing a password hash in D1 (secrets live in env, nothing to leak from the database); Flutter web
(large bundle, no code reuse with the reference site); keeping both apps in `main` (two sources of truth).

## Constraints
- Node per `.nvmrc` (copy the value from `../phamhuuthien/.nvmrc`); exact-pinned dependencies, lock file committed.
  New dependencies must be released ≥ 7 days (`dependency-versions`); verify before pinning.
- Money is integer VND, as in the Dart code. No floating point in matching.
- Dates: Dart uses `DateTime` with `Duration(days:)`. The port must use a fixed calendar-day representation (UTC
  midnight or epoch-day integers) so DST and time zones cannot shift a due date.
- Holiday adjustment (`changeDateByHolidays`) and the holiday set come from the Dart code and `level_config`; port exactly.
- Files ≤ 150 LOC and ≤ 4 parameters per function (`.kiro/steering.md`) carry over to the TS code.
- `bonus/.kiro` is tracked today; do not change that in this plan.
- Max Worker asset size 25 MiB per file; the Excel library must be bundled, not loaded from a CDN.
- D1 Free: 100,000 rows written/day, 5M rows read/day, 500 MB per database, 50 queries per Worker invocation (a
  `db.batch()` counts as one), 100 bound parameters per query, 2 MB per row. One import must stay far below the daily
  write cap; the migration and tests assert the row count per run.

## Design
### Repo layout after restructure (`main`)
```
.nvmrc  package.json  package-lock.json  tsconfig.json  vite.config.ts  wrangler.jsonc  index.html
src/
  core/        pure logic, no DOM: types, dates, holidays, parse, validate, sort, fifo, build-results, export-rows
  worker/      Web Worker entry: runs core pipeline, posts progress + result
  api/         browser client for /api/* (fetch + gzip chunking); the only code that talks to the Worker
  excel/       read/write xlsx (the only module that imports the Excel library)
  ui/          React + MUI: Dashboard state machine initial → processing → preview → exported → error
  assets/      illustrations moved from debt_matching/assets
public/        template.xlsx
worker/        index.ts (router), auth.ts (login, session cookie, fail-closed config), runs-read.ts, runs-write.ts, runs-chunks.ts, runs-util.ts, runs.ts (re-export), limits.ts, migrations/0001_init.sql
data/          input.xlsx, template.xlsx, dart_reference.json.gz (parity reference), result.xlsx (historical, not the reference)
docs/          tech.md, LOGIC_CALCULATE.md (updated), RUN_GUIDE.md (rewritten), runbooks/deploy.md
```
Removed from `main`: `debt_matching/`, `assets/`, `prompts/` (images move into `src/assets` if still used). Everything
removed is recoverable from `flutter-final`.

### Pipeline (same order as the Dart code)
`parse xlsx → import rows → pre-validate (warnings only) → validate + level match → build results (type, due dates,
holiday shift) → sort → FIFO per (customer, branch, seasonal) group → totals + reconciliation → store → export`.
Sort key and FIFO rules are exactly those in `docs/LOGIC_CALCULATE.md` Steps 2-5.

### Known behaviour to preserve, then confirm with the owner
`paymentDueDate` is also computed for decrease rows (`documentDate + paymentPeriod`) and is part of the sort key, so
payments are FIFO-ordered by that date, not by document date alone. The port keeps this so the parity test passes. Whether
it is intended is logged as an open question in `decisions.md`; changing it is a separate decision after parity.

### Cloudflare
`wrangler.jsonc` modelled on the reference: `name`, `compatibility_date`, `build.command = npm run build`,
`assets.directory = ./dist`, `not_found_handling = single-page-application`, `assets.run_worker_first = ["/api/*"]`,
`main = worker/index.ts`, **`preview_urls = false`** (preview URLs would share the D1 binding), `observability` off, D1 binding
`DB` (database `bonus-demo`, `database_id` pinned after first provision as in the reference), `ratelimits` bindings, which count per Cloudflare location
and are approximate, so they are best-effort speed bumps, not a hard cap (`LOGIN_IP_LIMIT` 5 per 60 s, `LOGIN_GLOBAL_LIMIT` 20 per 60 s, `API_IP_LIMIT`, `API_GLOBAL_LIMIT`, same shape as
`../phamhuuthien/wrangler.jsonc`). `workers_dev` stays on: served from `*.workers.dev`, no custom domain required. Secrets
`APP_USER`, `APP_PASSWORD`, `SESSION_SECRET` are not in `wrangler.jsonc`. Migrations in `worker/migrations/` applied with
`wrangler d1 migrations apply`. Deploy from Git (`npx wrangler deploy`), checked beforehand with `npx wrangler deploy --dry-run`.

### Worker API (all under `/api/`, JSON or `application/octet-stream`)
Auth: `POST /api/login` `{username,password}` → 204 + `Set-Cookie`, 401 generic message on failure · `POST /api/logout`
(clears the cookie) · `GET /api/me` → 204 or 401. Data (all require a valid session, else 401): `GET /api/runs` list · `POST
/api/runs` create (name, period) · `PUT /api/runs/:id/chunks/:kind/:seq` store one gzip chunk · `POST /api/runs/:id/complete`
(summary JSON, chunk counts) · `GET /api/runs/:id` summary · `GET /api/runs/:id/chunks/:kind/:seq` · `DELETE /api/runs/:id` ·
`DELETE /api/runs` (delete all).

**Session.** Cookie `__Host-session` (`Secure; HttpOnly; SameSite=Strict; Path=/`, no `Domain`; plain name `session` without
`Secure` only when the explicit dev flag `DEV_INSECURE_COOKIE=1` is set, which exists only in `.dev.vars`; production never accepts the plain cookie) holding `base64url(JSON{sub, iat, exp}).base64url(HMAC-SHA256(SESSION_SECRET,
payload))`. Lifetime 8 h (`Max-Age=28800`, equal to `exp`), no refresh. The HMAC is verified with `crypto.subtle.verify` over the exact received
payload string before `JSON.parse`; then `sub` must equal the configured user, `exp` must be a finite number in the future and `iat` not in
the future. Username and password are hashed to equal-length SHA-256 digests before a constant-time compare; the login body is capped at
1 KiB and each field at 256 bytes before any work. Logout only clears the cookie;
rotating `SESSION_SECRET` invalidates every session (documented in the runbook). Login failures return the same message and status
for a wrong user and a wrong password. Login is rate limited per IP and per location (429). The IP key is `CF-Connecting-IP` only, never `X-Forwarded-For`; IPv6
addresses are keyed by their /64 prefix. For a real global throttle, failures are also counted in D1 (`login_failures(window, count)`, created by `0001_init.sql`,
15-minute windows, a few rows written per day): after 20 failures in a window, login returns 429 for the rest of the window without
checking credentials. The counter is incremented only while below 20; if D1 errors on the check or increment, login fails closed with 503. The lock does not affect an already-valid session; recovery is waiting 15 minutes or clearing the table (runbook). This can lock the owner out for up to 15 minutes under attack; accepted for a demo.

**Router order.** Order of checks: config (503) → session (401) → Origin (403). The session check runs in the router for every `/api/*` request except exactly `POST /api/login`, `POST /api/logout` and `GET /api/me` (other methods on those paths get 401 first); paths with a trailing slash or `..` segments are rejected before routing, so unknown paths and
methods get 401 before 404 or 405; handlers do not check the session themselves. **Data endpoints.** Mutating methods (including login and
logout) require `Origin` equal to the request origin by scheme, host and port (a missing or `null` `Origin` is rejected) and an
allowlisted `Content-Type`; `:id` is a UUID, `:kind` ∈ {`results`, `matching`}, `:seq` an integer ≤ 1000; body ≤ 1.5 MiB per chunk
(counted on streamed bytes), ≤ 64 KiB for JSON; run `name` ≤ 100 characters; `summary` validated against an expected shape; each chunk starts with the gzip magic `1f 8b`; `period` matches `^\d{4}-(0[1-9]|1[0-2])$`; ≤ 50 runs, ≤ 200 chunks per run, ≤ 20 MiB
per run, ≤ 300 MB database-wide (checked on PUT); API rate limits per IP and global; D1 statements are parameterized; errors are
generic and never contain row content; a catch-all logs only an error name. Runs not completed within 1 h are deleted lazily on
`POST /api/runs`. Every API response has `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`; no CORS headers are sent.
A run is invisible to `GET` until `complete` succeeds.

### Security controls (from design review cycle 1)
**Parser limits (W1)**, enforced in the Web Worker before and during parsing, each with a failing-input test:
upload ≤ 20 MiB; extension `.xlsx` only (`.xls`, `.xlsm` rejected); first bytes `PK\x03\x04`; uncompressed size
≤ 200 MiB and compression ratio ≤ 100:1 (read from the zip central directory before inflating); sheets ≤ 20 (the real workbook has 13; only `Data`, `level_config` and `holiday_config` are read); data rows
≤ 100,000 (the real file is about 32k); cell text ≤ 1,000 chars; amounts must be finite integers within
`Number.MAX_SAFE_INTEGER`. Over any limit: stop, show a text error, store nothing. The Excel library is chosen in Group 1
partly on whether it allows these checks.

**Export escaping (W2)**: in `excel/write` only. For every string-typed cell (all three sheets, sheet names, file name
parts), if the value starts with `=`, `+`, `-`, `@`, tab, CR or LF, write it as an explicit `String` cell (the library emits a shared string, never `<f>`; it has no
`quotePrefix`, so no leading apostrophe is added). Numeric
cells are never changed. The writer has no code path that emits a formula-type cell from data. The export file name is
a fixed pattern plus the period (`CKTT_<period>.xlsx`), never taken from the upload or customer text. One test per leading
character and one that numbers pass through unchanged.

**Headers (W3)**: `public/_headers` (served by Workers static assets) sets, for `/*`:
`Content-Security-Policy: default-src 'self'; script-src 'self'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline';
img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
`Strict-Transport-Security: max-age=31536000`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`,
`Permissions-Policy: camera=(), microphone=(), geolocation=()`, `Cross-Origin-Opener-Policy: same-origin`; `index.html`
gets `Cache-Control: no-cache`. `'unsafe-inline'` is allowed for styles only, because MUI/Emotion injects `<style>`;
scripts stay strict. Production source maps are off. Group 1 confirms `_headers` is honoured with
`not_found_handling = single-page-application` and that the Web Worker and the chosen Excel library load under this CSP.

**Stored data (W5)**: "Delete run" and "Delete all runs" are required; a notice that history is stored in D1 (not encrypted by the
app) and that Cloudflare may keep point-in-time copies for 7 days after deletion; a banner recommending sample data until Access
or MFA is added; no row content (names, documents, amounts) in `console`, Worker logs or error responses; the password and the
session secret never appear in logs, responses, the bundle or git (`.dev.vars`, `.env` and `.env.*` are git-ignored; the three secrets are Worker runtime secrets and are never set as Workers Builds build variables; a test greps `dist/` for the secret names and the placeholder strings, and test fixtures use fake secrets that cannot pass the config rules).

**Smaller items:** group keys use `Map`, never plain objects keyed by customer text (S1); parse errors show truncated
text only (S5); `template.xlsx` is checked for macros, external links and formulas (S4); the build uses `npm ci`, review
runs `npm audit`, any tarball dependency is pinned by hash (S6).

## Threat Model
### Trust boundaries
- Uploaded `.xlsx` (untrusted file) → browser parser.
- Anyone on the internet → Worker `/api/*`. Unauthenticated until a valid session cookie is presented.
- Browser ↔ Worker session cookie (the only credential after login).
- Worker secrets (`APP_USER`, `APP_PASSWORD`, `SESSION_SECRET`) → Worker memory only.
- Worker → D1 (binding, in-account).

### Data flows
Ledger rows → browser → compressed chunks → Worker (session checked) → D1 → browser on open → exported `.xlsx`. The password travels
once per login in the HTTPS request body. Cookies are HttpOnly, so page scripts cannot read them. D1 data is encrypted at rest by
Cloudflare, not by the app; Time Travel keeps point-in-time copies 7 days (Free). Retention: until the owner deletes a run.

### Attack surfaces
`POST /api/login` (online password guessing), the session cookie (theft, forgery, CSRF), the other `/api/*` endpoints, the static
site, the Excel parser and writer, UI rendering of cell text, the `*.workers.dev` hostname, and the Cloudflare account (root of trust).

### Abuse cases
- Online password guessing → per-IP and per-location login rate limits (best effort), a D1 failed-login window, a 16-character, 3-class password enforced at startup, constant-time
  comparison, generic failure message. Residual: a distributed attack under the global limit can lock the owner out; an attacker
  with an unlimited number of IPs could still guess a weak password slowly. The password length rule is the main defence.
- Forged or tampered cookie → HMAC with a separate `SESSION_SECRET` (≥ 32 chars, enforced); `exp` checked; fail closed when the secret is missing or weak.
- Stolen cookie (XSS, malware, shared machine) → HttpOnly, 8 h lifetime, CSP; no server-side revocation except rotating the secret.
- CSRF from another site while logged in → `SameSite=Strict`, `Origin` check, content-type allowlist, no CORS.
- Secrets leaking → Worker secrets only; `.dev.vars` ignored by git; example file has placeholders; no secret in `wrangler.jsonc`,
  logs, errors or the client bundle.
- Filling the database or burning the daily D1 write budget → needs a session (login first), plus caps and rate limits, ~20 rows
  written per run.
- SQL injection → allowlists and parameter binding only.
- Crafted xlsx exhausts memory → parser limits in the Web Worker.
- Malicious cell text becomes an Excel formula in the export → "Export escaping" rule.
- Script injection via cell text → React escaping, no `dangerouslySetInnerHTML`, CSP.
- Compromised npm package → exact pins, lock file, ≥ 7-day rule, `npm audit` in review.
- Real data stored on a single-factor login → banner and docs; add Access/MFA before real ledgers.

## Test Strategy
- Unit tests (Vitest) per `core` module, ported from the existing Dart tests where they exist (129 tests listed in
  `docs/TESTING.md`; port those covering sort, FIFO, due dates, holidays, validation).
- **Parity test:** `data/input.xlsx` → TS pipeline → compare with `data/dart_reference.json.gz` (every row and every matching-detail row). Fails on any difference.
- Performance check: 32k-row import + calculate completes with the UI thread never blocked > 100 ms; record the time.
- Security tests: one failing input per parser limit; export escaping per leading character; numbers unchanged.
- Worker tests (Vitest with a D1-shaped test adapter, like `../phamhuuthien/worker/testDb.ts`): each config rule violated (missing or placeholder `APP_USER`/`APP_PASSWORD`/`SESSION_SECRET`, short or low-diversity password, short or equal-to-password
  session secret, missing or throwing rate-limit binding) → 503 on login and every data route; unknown `/api/*` paths and methods → 401 without a cookie;
  cookie with a wrong-length signature, string `exp`, future `iat` or other `sub` → 401; `Origin: null` or a missing `Origin` on login/logout/mutations → 403;
  20 failed logins in a window → 429 without checking credentials; gzip magic and `name` caps enforced; login with the right credentials → 204 and
  the cookie attributes above; wrong user, wrong password and missing fields → the same 401; login rate limit → 429; every data route
  without a cookie, with a tampered payload, with a signature from another secret, and with an expired cookie → 401; logout clears the
  cookie; wrong or missing `Origin` on a mutating request → 403; bad `:id`/`:kind`/`:seq`/`period` → 400; oversize chunk → 413
  (streamed bytes); run/chunk/byte caps; incomplete runs hidden; delete removes chunks; forced D1 failure → generic 500 with no row
  content; every response has `no-store` and `nosniff`; a full 32k-row run writes ≤ 50 D1 rows; the built `dist/` contains no secret value.
- Round trip: `data/input.xlsx` → calculate → upload chunks → open run → results equal the in-memory results.
- Post-deploy smoke test (`iac-verification`): `npx wrangler deploy --dry-run` before. After deploy: `curl -I` shows every header from
  "Headers"; `GET /api/runs` without a cookie returns 401; a wrong password returns 401; the right password returns 204 and a cookie
  with `Secure; HttpOnly; SameSite=Strict`; create → upload → complete → list → delete round trip works with the cookie; the
  `*.workers.dev` preview URL is disabled.

## Risks
- Excel library choice: `xlsx` (SheetJS) is no longer published to npm at a current version; alternatives (`exceljs`,
  `read-excel-file` + `write-excel-file`, `fflate`-based readers) differ in size, date handling and styling. Decided in
  Group 1 with verified APIs.
- Date and number fidelity between Excel serials, Dart `DateTime` and TS; parity test is the guard.
- Chunk sizes: matching details may be many rows; chunking is by count with a compressed-size check, and the 2 MB D1 row cap
  and 1.5 MiB request cap are asserted in tests. Free-plan 500 MB database cap: 200 runs × a few MB each is the ceiling.
- D1 Time Travel retains deleted data for 7 days (Free); acceptable for a demo, documented.
- A single shared password is one factor: weak or reused passwords, phishing, or a stolen cookie give full access. The 16-character 3-class minimum, per-location rate limits and the D1 failure window
  reduce it; Access or MFA is the next step before real ledgers.
- Secrets are set outside the repo. A missing or mis-set secret makes the API return 503 (fail closed); the runbook lists the exact `wrangler secret put` commands.
- `__Host-` cookies need HTTPS; local `wrangler dev` runs on http://localhost, handled by `DEV_INSECURE_COOKIE=1` in `.dev.vars` only. Group 1 verifies which browsers accept
  `Secure` cookies on http://localhost (Safari does not).
- Rotating `SESSION_SECRET` is the only way to revoke a copied cookie; the runbook says to rotate it whenever the password changes.
- Treat this deployment as sample/low-sensitivity until Access or MFA is added (see Decision).
- Behaviour found in the Dart code that may be a bug (see above) is preserved, not fixed, in this plan.
