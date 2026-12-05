# Issue: Login returns 503 `db_error` after the first deploy

## Summary
On the deployed Worker every login answers 503 `{"error":"db_error"}` although the three secrets are set.

## Impact
Blocking: nobody can log in or save runs. Any new D1 database is affected until someone runs
`wrangler d1 migrations apply bonus-demo --remote` by hand; the deploy does not do it.

## Reproduction
Owner report (2026-12-05): database id pinned in wrangler.jsonc, secrets set, login → 503, body `db_error`. Locally: a Worker test with an empty D1
(no migration) → `POST /api/login` with valid credentials → 503 `db_error` (worker/schema.test.ts).

## Investigation
`worker/auth.ts` reads `login_failures` before checking credentials and fails closed with 503 `db_error` on any D1 error. The remote database has no
tables because migrations were never applied. Applying migrations inside the Workers Builds deploy command is not enough on its own: the default
Workers Builds API token has Workers Scripts/KV/R2/Routes permissions but not D1
(https://developers.cloudflare.com/workers/ci-cd/builds/configuration/#api-token). The reference project (`../phamhuuthien/worker/metrics.ts`
`ensureSchema`) creates its schema from the Worker instead.
