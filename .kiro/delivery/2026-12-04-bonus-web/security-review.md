# Security Review: Bonus web

## Cycle 1 — 2026-12-04
Reviewing: Groups 1-5 and Fix Groups 1-3 (static review; orchestrator ran `npm audit`: 0 vulnerabilities)

Agreed controls found in code: config fail-closed, digest + timingSafeEqual compare, HMAC verified before JSON.parse with sub/exp/iat, `__Host-` cookie
attributes, dev flag localhost-only, router order, D1 failed-login window, parameterized SQL, path tricks rejected, no CORS, no-store/nosniff, streamed
chunk cap with gzip magic and base64 cap, parser limits before parsing, no formula cells, no dangerouslySetInnerHTML or web storage, CSP and no source maps,
secrets ignored by git and checked in the bundle, exact pins.

### Critical
None.

### Warning
- **W8** [worker/auth.ts login ~82-85] Login buffers the whole body before the 1 KiB cap (unauthenticated, before rate limits). Reject missing/invalid/oversize
  Content-Length and read with a counting reader; test an oversize body.
- **W9** [worker/auth.ts:33-36 `ipKey`] IPv6 /64 key is wrong for compressed addresses (`2001:db8::1` → `2001:db8::1::`), so an attacker can rotate
  interface IDs for fresh rate-limit buckets. Expand to 8 groups first, handle `::ffff:a.b.c.d` as IPv4; tests with `CF-Connecting-IP`.
- **W10** [worker/*.test.ts] Untested agreed controls: valid signature with another `sub`, string `exp`, tampered payload, throwing rate-limit binding (login
  and data), API_IP/API_GLOBAL/LOGIN_GLOBAL 429, placeholder password/secret and denylist, dev cookie accepted on localhost only, login field caps,
  Origin mismatch on an authenticated mutation, Origin 403 vs session 401 order with a valid cookie, HEAD/OPTIONS 401, IP key.

### Suggestion
- S39 rate limits before the D1 failure read; S40 streamed counting in `readJson`; S41 exact media-type compare and Content-Type check on login; S42 strict
  `validSeq` regex; S43 cell cap for level/holiday sheets; S44 ignore `.dev.vars.*`; S45 always run both compares; S46 run `predeploy:check` in the
  deploy build; S47 test that pins `public/_headers`; S48 `bad_path` 400 vs 401 depends on any Cookie header (doc says "with a session"); S49 small
  denylist is as planned.

### Verdict: FAIL

## Cycle 2 — 2026-12-04
Reviewing: Fix Group 4 (static review; orchestrator ran tsc clean, 275 tests, build, dry-run with 6 bindings, npm audit 0)

W8 (login body streamed with 1 KiB cap), W9 (IPv6 /64 expansion, mapped IPv4) and W10 (agreed controls tested) resolved; S39-S47 met. No new
vulnerability from the streaming readers, the rate-limit order change or `verifySession` on bad paths.

### Critical
None.

### Warning
- **W11** [worker/auth.ts:55-58, worker/auth-routing.test.ts:35-42, decisions.md S48 entry] The S48 control (bad path → 400 only with a valid
  session, otherwise 401) has no exact test: T-175 accepts `[400, 401]`; decisions.md points at the wrong test. Add valid / forged-or-expired / no
  cookie cases with exact statuses and fix the reference.

### Suggestion
- `ipKey`: normalise case and leading zeros, handle hex-mapped IPv4, fall back to `'unknown'` on an empty or throwing parse; unit tests.
- Login-level test for a lying small Content-Length; exact CSP assertion in `tests/headers.test.ts` (or assert `'unsafe-inline'`/`'unsafe-eval'`
  absent from script-src); runbook smoke test with a real browser login; regression tests for `validSeq` (`+1`, `1e2`, non-ASCII digits, `1000`)
  and mixed-case media types; logout without Origin check is a nuisance only; `predeploy:check` only enforced in the Git build (documented).

### Verdict: FAIL

## Cycle 3 — 2026-12-04
Reviewing: W11 fix and hardening after cycle 2 (static review; orchestrator ran tsc clean, 280 tests, npm audit 0)

W11 resolved: exact tests T-174, T-175, T-175b (valid session → 400 bad_path), T-175c (forged cookie → 401), T-175d (expired → 401) in
worker/auth-routing.test.ts; decisions.md S48 entry cites them. `worker/ip.ts` (trim, lower-case, leading-zero normalisation, empty → 'unknown')
introduces no new issue; guard order and earlier fixes intact.

### Critical
None.

### Warning
None.

### Suggestion
- `expandIPv6` with `::` and more than 8 groups throws (caught → 503); guard with `Math.max(0, …)`. Hex-mapped IPv4 lands in the shared `0:0:0:0::`
  bucket; IPv4 octets not normalised (edge sends canonical forms). Carried forward: login test for a lying small Content-Length, `validSeq`
  regression tests, real-browser login smoke test, `predeploy:check` only in the Git build (documented).

### Verdict: PASS
