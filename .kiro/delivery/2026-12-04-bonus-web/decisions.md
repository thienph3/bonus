# Decisions: Bonus web

## 2026-12-04 — Replace Flutter app; backup first
**Context**: owner asked to replace the app and back up the current branch before restructuring.
**Decision**: branch `backup/flutter-app-2025-12-04` and tag `flutter-final` created at `0c610d7` (local, not pushed yet).
**Rationale**: everything removed from `main` stays recoverable.

## 2026-12-04 — Defaults taken for unanswered questions
**Decision**: Cloudflare Access, web in this repo, v1 scope as in plan.md, parity with `data/result.xlsx` as acceptance.
(Compute location and storage were superseded by the next entry.)
**Rationale**: owner said "replace current app" and did not answer the rest; these were the stated proposals.

## Open
- Decrease rows get `paymentDueDate = documentDate + paymentPeriod` and it is in the sort key. Intended? Kept for parity.
- Custom domain and company IdP for Access: owner to confirm before go-live (`workers_dev` is off).

## 2026-12-04 — D1 for history, no app login, keep current logic
**Context**: owner: "need D1 db, don't need login that phase because only me use it", "keep current logic and port first".
**Decision**: compute in the browser (Web Worker), Worker is a storage API over D1; runs stored as gzip JSON chunks (~10-30 D1 rows
per run) because Workers Free D1 caps writes at 100k rows/day; no app login, but Cloudflare Access plus a fail-closed Access JWT
check in the Worker is required; logic is ported unchanged (including suspected bugs, logged under Open).
**Rationale**: matching in a Free Worker exceeds the ~10 ms CPU limit; row-per-record D1 would exceed the daily write cap in one import;
a public URL with ledgers in D1 is not acceptable, and Access costs no app code. Security design review cycle 3 re-run on this change.

## 2026-12-04 — Public demo: no Access, light security
**Context**: owner: "not need Cloudflare Access, that just a demo web, not need many security".
**Decision**: remove Access and the JWT check; keep cheap controls (browser-held `ownerKey` isolation, Origin check, caps, rate limits, 7-day
expiry, parser limits, export escaping, CSP/headers). Only sample data may be used; banner and README say so. Moving to real data later requires
Access + JWT first (reviewed design in `design-review.md` cycle 3).
**Rationale**: owner scope. The safety floor still applies (user data on a server, public API), so the design review gate is still required.
**Process note**: this design differs from the one that passed cycle 3, and the design gate's three cycles are spent. Another review cycle needs
the owner's `Budget override:` line in `design-review.md`.

## 2026-12-04 — Add a simple single-user login (supersedes "no login")
**Context**: owner: "add a simple login ... with a default user only, I will setup password through env. that will increase security better".
**Decision**: Worker-side login with `APP_USER`, `APP_PASSWORD`, `SESSION_SECRET` as Worker secrets, HMAC-signed HttpOnly session cookie (8 h),
fail closed when config is missing or the password is shorter than 12 characters, login rate limits, Origin check, no Cloudflare Access.
The per-browser `ownerKey` and the 7-day expiry from the previous entry are dropped (one user owns all runs).
**Rationale**: owner scope; secrets in env keep nothing sensitive in D1 or git. Single factor, so real ledgers still warrant Access/MFA first.
**Process note**: authentication is on the safety floor. The latest design-review verdict (cycle 3) covers a different design (Access + JWT),
and the design gate's three cycles are spent. The owner must record a `Budget override:` line in `design-review.md` before another cycle.

## 2026-12-04 — Design review cycle 4 FAIL (two warnings), plan fixed
**Context**: owner approved one extra cycle (`Budget override:` in `design-review.md`); it returned FAIL with W6 (secret validation) and W7
(brute-force controls) plus S24-S31.
**Decision**: plan.md and tasks.md now require config rules (SESSION_SECRET ≥ 32, password ≥ 16 with 3 classes, placeholders rejected, rate-limit
bindings must exist), best-effort per-location limits keyed on `CF-Connecting-IP` (IPv6 /64), a D1 failed-login window, and all S24-S31 hardening.
**Status**: the design gate budget is spent again. Another cycle needs a new `Budget override:` line from the owner; otherwise the owner records
that the design gate is waived and construction proceeds with the code review and security review gates.

## 2026-12-04 — Design review cycle 5 PASS
No Critical or Warning. S32-S38 folded into plan.md and tasks.md. Design gate closed; construction may start on "execute".

## 2026-12-04 — Group 1 research findings that change the plan
- **Export escaping**: `write-excel-file` 4.1.1 has no `quotePrefix`. It writes `String` cells as shared strings and emits `<f>` only for `type: 'Formula'`
  (verified by unzipping the output). Decision: always write data as `String`/`Number`, never `Formula`; test unzips the file and asserts no `<f>`; no leading
  apostrophe. Same protection against evaluation in Excel; weaker only for later CSV re-export. Code and security review check it.
- **Sheet cap**: the real `input.xlsx` has 13 sheets, so the limit is 20 sheets; the other limits (20 MiB upload, 200 MiB inflated, ratio 100:1, 100k rows) admit it
  (116 MB inflated, ratio about 11:1).
- **Chunk storage**: D1 BLOBs read back as number arrays, so chunks are stored as base64 TEXT (about 1.4 MB per 1 MiB chunk, under the 2 MB row limit).
- **Versions**: see `docs/tech.md`. TypeScript stays 5.9.3, wrangler 4.168.0 (4.169.x too new), vite 8.4.0 (fallback 8.3.5), jest-dom 8.0.0 (fallback 7.0.1).
- **Library differences to watch in the parity test**: Dart used `spreadsheet_decoder`, the port uses `read-excel-file`; cell typing (numbers vs text, dates as UTC
  `Date`) can differ, for example a numeric document number. `docs/port-spec.md` §2 lists the Dart rules; the parity test is the judge.

## 2026-12-04 — Group 1 done; parity scope and trailing slash
- `data/result.xlsx` has one sheet (`Sheet1`, 31,934 rows) and **no matching-detail sheet**, so the parity gate compares per-record bonus_1/2/3 and checks matching details
  by invariant (sum per tier equals the bonus columns, reconciliation holds). A row-by-row matching comparison needs a Dart run (Flutter SDK) and is out of scope unless the owner supplies that output.
- Paths with a trailing slash or `..` under `/api/` return **401 without a session, 400 with a session** (session check runs first; resolves test-plan OQ-3).
- Group 1 outputs: `docs/tech.md`, `docs/port-spec.md` (about 1,000 lines, 47 Dart citations, 8 suspected bugs kept as-is), `test-plan.md` (131 tests).

## 2026-12-04 — wrangler 4.171.0 (security patch exception)
`npm audit` flagged `ws` (GHSA-37g9-w4hg-h9qr, high) through miniflare in wrangler 4.168.0. Pinned wrangler 4.171.0 (released 2026-12-03, under 7 days) under the
security-patch exception in `dependency-versions`; `npm audit` reports 0 vulnerabilities; build and tests pass.

## 2026-12-04 — Group 3 done; follow-ups for the review gate
130 tests pass, `tsc` clean, `npm audit` 0. Known items for review: `worker/runs.ts` is 176 LOC and `worker/auth.test.ts` 421, `worker/runs.test.ts` 229, `src/api/client.test.ts` 162
(steering: ≤ 150 LOC, hard cap 200) so split them; `test-plan.md` T-020 expected epoch-day 19718 is wrong (correct 19679 for 2023-11-18; the test uses the ISO date).

## 2026-12-04 — (SUPERSEDED) Parity test result: Excel library row-reading difference
**Superseded** by "Parity reference is the Dart app, not result.xlsx" below: the 32-row theory was wrong.
**Context**: T-001 and T-002 fail because read-excel-file (TS) reads 32 more rows than spreadsheet_decoder (Dart).
**Root cause**: The xlsx Data sheet has an active AutoFilter marking 31,740 rows as hidden="1". Dart's spreadsheet_decoder stops at XML row 31,947 (14 header + 31,933 data rows); read-excel-file reads all 31,979 rows with cell content. The 32 extra TS rows have amounts and document numbers in 3 FIFO groups (C02/HETHU2024, A03/DONGXUAN2023, A03/HETHU2024), changing the bonus totals by -1,250,551,715 VND total.
**Decision**: STOP per task instructions. Report the differences in docs/port-spec.md §15 and decisions.md. T-003 (matching detail invariant) PASSES, confirming the pipeline logic is correctly ported. Owner chooses whether to accept the TS output as the new reference or replicate the Dart library limitation.
**Rationale**: Both the Dart code and result.xlsx agree. The TS port's read-excel-file library reads more rows. This is a library behavior difference, not a logic error. The owner must decide whether to match Dart's limited read or use the more complete TS read.

## 2026-12-04 — Parity reference is the Dart app, not result.xlsx; exact parity reached
**Context**: the Group 4 agent stopped with a parity failure against `data/result.xlsx` and blamed 32 extra rows. Investigation showed
`result.xlsx` comes from an older Python version and a different input revision (175/207 rows differ), so it cannot be the reference.
**Decision**: ran the Dart app (tag `flutter-final`, Flutter on this machine) on `data/input.xlsx` in a temporary worktree and stored its output as
`data/dart_reference.json.gz`; the parity test compares against it. Ported Dart's unstable `List.sort` (`src/core/dartSort.ts`) because tied rows
otherwise get bonuses in a different order; level sort now uses code-unit comparison; `total_pushed` follows the Dart stats definition.
**Result**: 0 differences on 31,965 rows and 26,377 matching rows; totals equal. 134 tests pass.

## 2026-12-04 — Review gate budget spent (escalated to owner)
Cycle 3 FAIL with 0 Critical and 2 Warnings, both missing tests for code that reads as correct: export period derivation for an unsaved run
(`src/ui/hooks/useWorker.ts` `deriveExportPeriod`) and the 64 KiB JSON cap in `worker/runs-util.ts` `readJson`. `check-review-verdict.sh` exit 3.
Stopped before Group 7 (security review) and Group 8 (docs). Owner decision needed: add a `Budget override:` line to `review.md` for a
fix group + cycle 4, or another disposition.

## 2026-12-04 — bad_path uses verified session for 400/401 (S48)
**Context**: Security review cycle 1 S48 noted that the bad_path check used `request.headers.get('Cookie')` (presence of any Cookie header) to decide between 400 and 401. A Cookie header without a valid session signature is not equivalent to being authenticated.
**Decision**: Guard now calls `verifySession` for bad-path requests and returns 400 if the session is valid, 401 otherwise. Tests: T-174, T-175 and T-175b-d in `worker/auth-routing.test.ts` (no cookie, forged and expired cookie → 401; valid session → 400 `bad_path`).
**Rationale**: The original heuristic was correct in intent but wrong in implementation — a forged/expired Cookie header should not cause 400.

## 2026-12-04 — Review gates closed
Code review: cycle 4 PASS (owner `Budget override:` for cycle 4 recorded in review.md). Security review: cycle 3 PASS after Fix Group 4 and the W11 tests.
280 tests pass. Remaining suggestions are logged in review.md and security-review.md (non-blocking).

## 2026-12-05 — CSP worker-src allows blob: (found by browser E2E)
Parsing hung in a real browser: read-excel-file/fflate spawn decompression workers from blob: URLs, which `worker-src 'self'` blocked. CSP is now
`worker-src 'self' blob:` (public/_headers, tests/headers.test.ts). script-src stays 'self'. See .kiro/issues/2026-12-05-xlsx-parse-hangs-csp.
