# Design Review: Bonus web

## Security Design Review — Cycle 1

Reviewing: `plan.md` (standard depth, safety floor tripped by authentication/access and data handling).
Compared against: `../phamhuuthien/wrangler.jsonc`.

### Critical
None.

### Warning
- **W1. Parser bounds are named but not defined.** A file-size cap does not stop a zip bomb: decompressed size, sheet
  count, cell count and shared-string size are unbounded. Define limits (upload bytes, uncompressed bytes, rows, sheets,
  cell length), check extension and `PK` magic first, reject `.xlsm`/`.xls`, enforce inside the Web Worker, test each limit.
- **W2. Formula-injection mitigation is underspecified.** Define one rule for string cells only: if the value starts with
  `= + - @ \t \r`, store it as an explicit string / prefix `'`. Never touch numeric cells. Cover all three sheets, sheet
  names and file names. Writer never emits a formula-type cell from data. One test per leading character.
- **W3. CSP and security headers are asserted but not designed.** Add `public/_headers` with an explicit policy
  (`default-src 'self'; script-src 'self'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:;
  connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`), HSTS, nosniff,
  Referrer-Policy, Permissions-Policy, COOP, cache rule for `index.html`, sourcemaps off. Verify with `curl -I`.
- **W4. Access configuration has gaps.** Set `workers_dev: false` as well as `preview_urls: false`. Define the policy in the
  plan (IdP, MFA, explicit principals, session duration, covered hostnames). Smoke test: unauthenticated request → 302 to
  Access login; `workers.dev` does not serve the app. Record the intended config in `docs/runbooks/deploy.md`.
- **W5. IndexedDB exposure has no control beyond documentation.** Make "Delete all data" a required v1 feature, show a
  notice that data is stored unencrypted on this device, never log row content to `console`.

### Suggestion
- S1 null-prototype/`Map` for group keys. S2 reject amounts beyond `Number.MAX_SAFE_INTEGER` and non-finite values.
  S3 export file name from a fixed pattern. S4 check `template.xlsx` has no macros/links/formulas. S5 render parse errors
  as truncated text. S6 `npm ci` + `npm audit` in the build; pin any tarball install by hash. S7 assert unknown paths
  (including `/api/*`) return `index.html` with 200. S8 audit trail is user-editable; say so in docs.

### Verdict: FAIL

## Security Design Review — Cycle 2

Reviewing: `plan.md` against cycle 1 findings W1-W5.

### Critical
None.

### Warning
None. W1 (parser limits), W2 (export escaping), W3 (CSP/headers), W4 (Access, `workers_dev`) and W5 (Delete all data,
notice, no row content in console) are resolved in `plan.md`; suggestions S1-S8 adopted.

### Suggestion
- S9 count actual inflated bytes while parsing and abort at 200 MiB / 100:1; test with a forged central directory.
- S10 prefer an explicit string cell with `quotePrefix` over a literal `'`; add LF to the trigger list; Group 1 confirms
  what the library emits.
- S11 specify how the header smoke check authenticates (`cloudflared access curl` or devtools).
- S12 if the Excel library needs WebAssembly the CSP needs `'wasm-unsafe-eval'`; prefer a pure-JS library.

### Verdict: PASS

## Security Design Review — Cycle 3

Reviewing: `plan.md` after the change to D1 + Worker API, no app login, Access + fail-closed JWT check; `tasks.md` Groups 3 and 5.
No unauthenticated path to data found. Residual risks accepted: Time Travel keeps deleted data 7 days (Free); D1 encrypted at
rest by Cloudflare, not by the app; the Cloudflare account is the root of trust.

### Critical
None.

### Warning
None.

### Suggestion
S13 full JWT matrix (iss, nbf, alg none, HS256-with-public-key, other key under known kid, empty JWKS, aud as array, pin RS256).
S14 fail closed when `ACCESS_AUD`/`ACCESS_TEAM_DOMAIN` missing or placeholder; JWKS only from the built URL. S15 JWKS refresh cooldown
~60 s, timeout, keep old keys on failure. S16 JWT check wraps the whole Worker (404/405/OPTIONS gated, no CORS headers). S17 missing
Origin on mutating = 403, compare scheme+host, include DELETE, `Sec-Fetch-Site`, test cross-site text/plain POST, API responses
`Cache-Control: no-store` + nosniff. S18 count streamed bytes, validate JSON fields (`period` regex `^\d{4}-(0[1-9]|1[0-2])$`),
cap inflated size in the browser (64 MiB). S19 per-run and database byte caps, reject PUT to completed/missing run, `complete`
checks chunk counts in one batch, lazy cleanup of incomplete runs on `POST /api/runs`. S20 UI notice mentions 7-day Time Travel.
S21 `observability.enabled = false`, catch-all logs error name only, test forced D1 failure. S22 `routes` with `custom_domain: true`;
runbook order: Access app → record AUD → deploy; reject placeholders before a real deploy. S23 smoke tests: unauthenticated GET/DELETE
`/api/runs`, forged Access email header, `workers.dev` and preview URLs.

### Verdict: PASS

Budget override: owner (thienph3) approved one additional design review cycle on 2026-12-04 because the design changed after
the cycle 3 PASS (public demo without Cloudflare Access, single-user login with env secrets, no per-browser owner key).

## Security Design Review — Cycle 4

Reviewing: `plan.md` after the switch to a public site with a single-user Worker login (no Cloudflare Access). No path to data without a
session; SQL, parser, escaping and header controls hold. Residual risks accepted: one shared password is one factor; no server-side
cookie revocation before expiry; Time Travel keeps deleted data 7 days; the Cloudflare account is the root of trust.

### Critical
None.

### Warning
- **W6.** Fail-closed config does not validate `SESSION_SECRET`, `APP_USER` or placeholder values. A weak or placeholder `SESSION_SECRET`
  lets an attacker forge a cookie offline and bypass the login rate limit. Require `SESSION_SECRET` ≥ 32 chars, different from
  `APP_PASSWORD`, not a placeholder; reject placeholders for `APP_USER` and `APP_PASSWORD`; test each rule; put `openssl rand -base64 32`
  in the runbook.
- **W7.** The brute-force defence is described more strongly than the rate-limit binding delivers: counters are per Cloudflare location and
  eventually consistent; the per-IP key is unspecified (IPv6 /64 bypass); a missing or throwing binding must fail closed; a 12-char
  minimum admits `password1234`. Describe limits as per-location best effort; key on `CF-Connecting-IP` only (IPv6 /64); 429/503 when the
  binding is absent or throws; raise the minimum to 16 and reject low-diversity values (runbook: `openssl rand -base64 18`); optionally
  a D1 failed-login counter for a real global throttle.

### Suggestion
S24 hash user/password to equal-length digests before comparing, `crypto.subtle.verify` for the cookie, cap login body at ~1 KiB and fields
at ~256 bytes. S25 verify HMAC over the exact received payload before `JSON.parse`; `sub` equals the configured user, `exp` finite, `iat` not
in the future; `Max-Age=28800`; wrong-length signature and string `exp` tests. S26 cookie name from an explicit dev flag
(`DEV_INSECURE_COOKIE=1` in `.dev.vars`), not the hostname; production never honours the plain cookie. S27 Origin check also on login/logout,
scheme+host+port, `Origin: null` rejected. S28 ignore `.env`/`.env.*`; never set the secrets as Workers Builds build variables; grep `dist/`
for secret names and placeholder strings; fake fixtures that cannot pass the config check. S29 router runs the session check on every
`/api/*` path except login/logout/me (unknown paths and methods get 401 first). S30 cap run `name` ~100 chars, validate `summary` shape, check
gzip magic `1f 8b` on chunk PUT, `SHORTCUT:` note for the racy byte cap. S31 runbook: rotating `SESSION_SECRET` is the only revocation; rotate
it on a password change.

### Verdict: FAIL

Budget override: owner (thienph3) approved one more design review cycle (cycle 5) on 2026-12-04 to re-check the fixes for W6 and W7.

## Security Design Review — Cycle 5

Reviewing: `plan.md` and `tasks.md` (Groups 1, 3, 5) against cycle 4 W6, W7 and S24-S31. W6 and W7 are resolved; S24-S31 are reflected.
No unauthenticated path to data found; no new trust boundary.

### Critical
None.

### Warning
None.

### Suggestion
S32 increment the failure counter only while below 20 and fail closed (503) if D1 errors on the check or increment; test both. S33 add
`login_failures` to `0001_init.sql` and agree the table shape between the auth and API tasks. S34 runbook: the lock does not affect an
already-valid session; recovery is waiting 15 minutes or clearing the table. S35 honour `DEV_INSECURE_COOKIE` only for `localhost` /
`127.0.0.1`, or return 503 if it is set elsewhere; test. S36 pick one behaviour for a missing or throwing rate-limit binding: 503 on login
and every data route. S37 runbook: regenerate the password until the check passes; require ≥ 12 distinct characters in `SESSION_SECRET`.
S38 exempt only `POST /api/login`, `POST /api/logout`, `GET /api/me` from the session check; reject trailing slashes and `..` in paths;
order of checks config 503 → session 401 → Origin 403 (tested); `SHORTCUT:` note for the racy byte cap.

### Verdict: PASS
