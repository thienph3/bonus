# Deploy runbook — Bonus web

Cloudflare Workers + D1. Single-user login with env secrets (no Cloudflare Access for now).
Run `npm run predeploy:check` before every deploy. See `wrangler.jsonc` for binding config.

> **Before storing real ledgers:** add Cloudflare Access or MFA in front of the app.
> The current single-password login is suitable only for sample data and demos.

---

## One-time setup (first deploy)

### 1. Log in to Cloudflare

```bash
npx wrangler login
```

### 2. Create the D1 database

```bash
npx wrangler d1 create bonus-demo
```

This prints something like:

```
✅ Successfully created DB 'bonus-demo'

[[d1_databases]]
binding = "DB"
database_name = "bonus-demo"
database_id = "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
```

Open `wrangler.jsonc`, find the `"database_id": "REPLACE_AFTER_PROVISIONING"` line, and replace
`REPLACE_AFTER_PROVISIONING` with the UUID printed above.

### 3. Schema (automatic)

The Worker creates the `runs`, `run_chunks` and `login_failures` tables itself on the first login that passes its rate
limits, or the first authenticated data call (`/api/me` and `/api/logout` never touch D1), using `worker/schema.ts` (`CREATE … IF NOT EXISTS`, once per isolate). No manual
step is needed after creating the database. If D1 is unreachable the API answers 503 `db_error` and retries on the next request.

Running the migration by hand is still safe and optional (same idempotent statements):

```bash
npx wrangler d1 migrations apply bonus-demo --remote
```

Why not in the deploy command: the default Workers Builds API token has no D1 permission, so
`wrangler d1 migrations apply --remote` would fail in CI unless the token is edited to add D1 Edit.

### 4. Generate secrets

Generate the app username, password, and session secret. The Worker enforces the rules at startup
and returns 503 until they pass, so verify each value before setting it.

**Username** — any non-placeholder string (e.g. your first name):

```
APP_USER=yourname
```

**Password** — at least 16 characters with at least 3 of 4 character classes (lowercase, uppercase,
digit, symbol). `openssl rand -base64 18` produces 24 characters; regenerate if the result lacks a
class:

```bash
# Generate and check: must have lowercase, uppercase, digit, and ≥ 1 of (symbol or special)
# A base64-18 value has lower + upper + digit; run again if it fails the Worker's 3-class rule.
openssl rand -base64 18
```

Inspect the output: if it has only `A-Za-z0-9+/=`, it has lowercase + uppercase + digit = 3 classes → passes.
If the Worker still returns 503, check the full config rule (≥ 16 chars, ≥ 3 classes, not a common password).

**Session secret** — at least 32 characters with ≥ 12 distinct characters, not equal to the password:

```bash
openssl rand -base64 32
```

A 44-character base64 string has 42 distinct characters in practice → passes all checks.

### 5. Set runtime secrets

Set secrets as Worker runtime secrets — **never** as Workers Builds build variables (build variables
appear in the build environment, not in the Worker runtime, and would not be available to the Worker).

```bash
npx wrangler secret put APP_USER
npx wrangler secret put APP_PASSWORD
npx wrangler secret put SESSION_SECRET
```

Each command prompts for the value. Paste it and press Enter. The secret is encrypted and stored by
Cloudflare; it never appears in `wrangler.jsonc` or git.

---

## Git-connected deploy

Connect this repository in Cloudflare Workers → Create Worker → Connect to Git.

| Setting | Value |
|---|---|
| Build command | `npm ci && npm run build && npm run predeploy:check` |
| Deploy command | `npx wrangler deploy` |

> **Important**: The Git build command must be `npm ci && npm run build && npm run predeploy:check`.
> Do not use `npm run build` alone for Git-connected deploys: the predeploy check verifies that
> `database_id` is a real UUID (not the placeholder) and that the bundle has no source maps or
> forbidden strings. The check is omitted from `wrangler.jsonc`'s `build.command` because
> `npx wrangler deploy --dry-run` runs that command locally where `database_id` is still a placeholder
> (until you provision the database), and including it there would cause dry-runs to fail.

Cloudflare runs the build command, then `npx wrangler deploy` which calls the Worker's `main` entry
(`worker/index.ts`) and uploads `dist/` as static assets.

To trigger a deploy manually from your laptop (after the first setup above):

```bash
npm run build
npm run predeploy:check   # must exit 0 before continuing
npx wrangler deploy
```

---

## Local development

### 1. Create `.dev.vars`

Copy `.dev.vars.example` to `.dev.vars` (git-ignored) and fill in real values:

```
APP_USER=yourname
APP_PASSWORD=your-password-here
SESSION_SECRET=your-session-secret-here
DEV_INSECURE_COOKIE=1
```

`DEV_INSECURE_COOKIE=1` tells the Worker to set a plain `session` cookie (without `Secure`)
instead of `__Host-session`. This is needed because `http://localhost` does not use HTTPS.

> **Safari note:** Safari does not accept `Secure` cookies on `http://localhost` even with
> `DEV_INSECURE_COOKIE=1`. Use Chrome or Firefox for local testing.

### 2. Apply migrations locally

```bash
npx wrangler d1 migrations apply bonus-demo --local
```

This creates the tables in a local SQLite file (`.wrangler/state/`).

### 3. Start the dev server

```bash
npx wrangler dev
```

The Worker and static assets are served together. Open http://localhost:8787.

---

## Smoke tests (after deploy)

Replace `https://bonus.workers.dev` with your actual `workers.dev` URL.
Run each curl command and verify the response matches the expected output.

### Headers

```bash
curl -sI https://bonus.workers.dev/ | grep -E 'Content-Security-Policy|Strict-Transport|X-Content-Type|Referrer|Permissions|Cross-Origin|Cache-Control'
```

Expected: `Content-Security-Policy` with `default-src 'self'`, `Strict-Transport-Security: max-age=31536000`,
`X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Cross-Origin-Opener-Policy: same-origin`,
`Cache-Control: no-cache`.

### Unauthenticated access is rejected

```bash
# GET /api/runs without a cookie → 401
curl -si https://bonus.workers.dev/api/runs
# Expected: HTTP/2 401  {"error":"unauthorized"}

# GET /api/me without a cookie → 401
curl -si https://bonus.workers.dev/api/me
# Expected: HTTP/2 401  {"error":"unauthorized"}
```

### Wrong password → 401

```bash
curl -si -X POST https://bonus.workers.dev/api/login \
  -H 'Content-Type: application/json' \
  -H 'Origin: https://bonus.workers.dev' \
  -d '{"username":"wrong","password":"wrong"}'
# Expected: HTTP/2 401  {"error":"unauthorized"}
```

### Correct password → 204 + cookie

```bash
curl -si -X POST https://bonus.workers.dev/api/login \
  -H 'Content-Type: application/json' \
  -H 'Origin: https://bonus.workers.dev' \
  -d '{"username":"YOUR_APP_USER","password":"YOUR_APP_PASSWORD"}'
# Expected: HTTP/2 204
# Set-Cookie: __Host-session=...; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=28800
```

Verify the `Set-Cookie` line contains `Secure`, `HttpOnly`, `SameSite=Strict`, and `Path=/`.

### Authenticated round trip

```bash
# Save the cookie
SESSION=$(curl -si -X POST https://bonus.workers.dev/api/login \
  -H 'Content-Type: application/json' \
  -H 'Origin: https://bonus.workers.dev' \
  -d '{"username":"YOUR_APP_USER","password":"YOUR_APP_PASSWORD"}' \
  | grep -i 'set-cookie' | sed 's/.*set-cookie: //i' | cut -d';' -f1)

# GET /api/runs with the cookie → 200 []
curl -si https://bonus.workers.dev/api/runs -H "Cookie: $SESSION"
# Expected: HTTP/2 200  []

# GET /api/me → 204
curl -si https://bonus.workers.dev/api/me -H "Cookie: $SESSION"
# Expected: HTTP/2 204

# GET /api/runs without cookie → 401 again
curl -si https://bonus.workers.dev/api/runs
# Expected: HTTP/2 401  {"error":"unauthorized"}
```

### Preview URLs are disabled

Navigate to `https://bonus-preview.workers.dev` (replace with your preview URL if known).
Expected: 404 or no such hostname — preview deployments are disabled (`preview_urls: false`).

### Pre-deploy check

```bash
npm run predeploy:check
# Expected: all checks pass (exit 0).
# To test with the placeholder still in place:
PREDEPLOY_ALLOW_PLACEHOLDER=1 npm run predeploy:check
```

---

## Password and session secret rotation

Rotating `SESSION_SECRET` is the **only way to revoke all current sessions** (there is no server-side
session store). Every user is signed out when the secret changes.

Rotate the password and session secret together:

1. Generate new values (same commands as the one-time setup above).
2. `npx wrangler secret put APP_PASSWORD` — paste the new password.
3. `npx wrangler secret put SESSION_SECRET` — paste the new secret.
4. The Worker picks up the new secrets on the next request (no redeploy needed).

Existing sessions with the old secret are immediately invalid.

---

## Lock-out recovery

After 20 failed login attempts in a 15-minute window, the Worker returns 429 for all further login
attempts in that window (without checking credentials).

**Option 1 — wait it out:**
The window expires automatically after 15 minutes; login works again.

**Option 2 — clear the counter immediately:**

```bash
npx wrangler d1 execute bonus-demo --remote --command "DELETE FROM login_failures"
```

The lock does not affect an already-valid session cookie.

---

## Time Travel (deleted data recovery)

Cloudflare D1 Free keeps point-in-time snapshots of the database for **7 days**. Data deleted with
"Delete run" or "Delete all runs" in the app is recoverable within that window via
[D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/).

After 7 days, deleted data is permanently gone.

---

## Rollback

To revert to the previous Worker deployment:

```bash
npx wrangler rollback
```

This redeploys the previous Worker script. It does **not** undo D1 schema migrations; a rollback
after a schema-breaking migration requires a database restore via Time Travel.

---

## Before storing real ledgers

The current login is single-factor (one shared password). Before uploading real financial data:

1. Add **Cloudflare Access** in front of the app (zero-trust identity layer with MFA).
2. Or use **Cloudflare Access MFA** to require a second factor alongside the app login.

The app displays a banner reminding users of this until Access/MFA is configured.

## Migrations: never edit an applied migration

Schema changes go in two places: a new statement in `worker/schema.ts` and a new `worker/migrations/000N_*.sql` file
(`worker/schema.test.ts` checks that the migrations and the Worker schema are the same statements).

`worker/migrations/0001_init.sql` was edited before the first remote deploy. A local D1 created earlier keeps the old schema and
`wrangler d1 migrations apply` reports nothing to apply (seen 2026-12-05: saving a run failed with 500 because `meta` chunks were rejected).
After the database exists remotely, add a new file (`0002_*.sql`) instead of editing. To reset a stale local database:

```bash
npx wrangler d1 execute bonus-demo --local --command "DROP TABLE IF EXISTS run_chunks; DROP TABLE IF EXISTS runs; DROP TABLE IF EXISTS login_failures; DELETE FROM d1_migrations;"
npx wrangler d1 migrations apply bonus-demo --local
```

## Browser check before deploying

Run `scripts/e2e/run.mjs` and `scripts/e2e/check-export.mjs` (see `scripts/e2e/README.md`). They cover what unit tests cannot: CSP in the browser,
the Web Worker, real fetch errors, downloads.

