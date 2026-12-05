# Review: Worker schema bootstrap

## Cycle 1 — 2026-12-05
Reviewing: worker/schema.ts, worker/index.ts, worker/migrations/0001_init.sql, worker/schema.test.ts, adjusted index/runs-flow tests, docs

Schema statements identical to the previous migration (columns, CHECKs, STRICT, WITHOUT ROWID, index, FK); migrations apply stays safe (IF NOT EXISTS);
cached promise shared by concurrent requests, retried after failure; adjusted tests still exercise the route handler's 500.

### Critical
- None.

### Warning
- [worker/index.ts:47] Bootstrap ran for every request past the guard, including unauthenticated /api/me and /api/logout (no D1 need) and logins before
  their rate limits: a D1 outage broke logout, and unauthenticated /api/me could trigger D1 batches without rate limiting. Call it only on D1 paths.
- [worker/schema.test.ts] No test that /api/me, /api/logout and a rate-limited login do not touch D1.
- [worker/schema.test.ts] No test of the cached-promise semantics (one batch for concurrent first requests, none after success).

### Suggestion
- Idempotency test should keep a row and compare sqlite_master; guard `delete` with `ready.get(db) === p`; runbook wording; schema-change rule in
  DATABASE_SCHEMA.md; `ready` keyed on the binding object (unverified stability in the Workers runtime; worst case one batch per request).

### Tests
- [x] All tests passing
- [ ] Test coverage adequate for changes

### Verdict: FAIL

## Cycle 2 — 2026-12-05
Reviewing: worker/index.ts, worker/auth.ts (login), worker/schema.ts, worker/schema.scope.test.ts, docs

All three cycle-1 warnings resolved: handleAuth runs first and /api/me, /api/logout never reach D1; login bootstraps inside its D1 try block after
Content-Type, rate limits and body checks; data routes bootstrap only after a handler is found (index.ts:57-60); scope tests cover me/logout on a
failing D1, rate-limited login, and one batch for concurrent/repeated calls. Each handler thunk runs once; unknown authenticated paths 404 without D1.

### Critical
- None.

### Warning
- None.

### Suggestion
- Tests for unknown authenticated path (404, no D1), retry after a failed batch, eviction guard; fixed log marker on bootstrap failure; binding-object
  stability as the cache key (worst case one idempotent batch per request).

### Tests
- [x] All tests passing
- [x] Test coverage adequate for changes

### Verdict: PASS
