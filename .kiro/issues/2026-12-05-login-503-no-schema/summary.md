# Resolution: Login returns 503 `db_error` after the first deploy

## Root Cause
The remote D1 database had no tables: migrations were never applied, and the deploy does not apply them (the default Workers Builds token has no
D1 permission). Login reads `login_failures` first and fails closed with 503.

## Fix Applied
- `worker/schema.ts`: the Worker creates its schema (`CREATE … IF NOT EXISTS`, once per isolate and database, retried after a failure).
- Called by login after its rate limits and body checks (`worker/auth.ts`) and by data routes after the guard (`worker/index.ts`); `/api/me` and
  `/api/logout` never touch D1.
- `worker/migrations/0001_init.sql` uses the same idempotent statements, so `wrangler d1 migrations apply` stays safe and optional.
- Runbook and DATABASE_SCHEMA updated.

## Prevention
- `worker/schema.test.ts`: login on an empty database works; D1 failure gives 503 and recovers; migration file and Worker schema are identical.
- `worker/schema.scope.test.ts`: me/logout and rate-limited logins do not touch D1; one batch for concurrent calls; data kept on a migrated DB.
- Browser E2E (`scripts/e2e/run.mjs`) passed against an empty local D1 with no migration applied.
- Rule in the runbook: schema changes need a new `SCHEMA` statement and a new migration file, never an edit of an existing table.

## Status
RESOLVED
