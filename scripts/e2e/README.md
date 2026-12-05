# Browser end-to-end check

Runs the whole app in a real browser against `wrangler dev`: login (wrong and right password), upload `data/input.xlsx`, data overview,
calculate, customer debug view, unsaved-result guards, export, save to D1, reopen, delete all, logout. It also records main-thread
long tasks. `check-export.mjs` compares the downloaded Excel file with the Dart reference (`data/dart_reference.json.gz`).

Unit tests run in Node, so they cannot see browser-only problems (CSP blocking workers, real `fetch` errors). This check found three
of those on 2026-12-05 (see `.kiro/issues/2026-12-05-*`).

`puppeteer-core` is not a dependency of this repo. Point `PUPPETEER_FROM` at any `package.json` whose `node_modules` has it.

```bash
cp .dev.vars.example .dev.vars        # fill in values (docs/RUN_GUIDE.md)
npx wrangler d1 migrations apply bonus-demo --local
npx wrangler dev --port 8799 &
read -rs E2E_PASSWORD && export E2E_PASSWORD   # APP_PASSWORD from .dev.vars, kept out of shell history
PUPPETEER_FROM=../phamhuuthien/package.json node scripts/e2e/run.mjs
node scripts/e2e/check-export.mjs      # expects 0 per-row differences
```

Optional: `BROWSER` (default Microsoft Edge on macOS), `BASE_URL` (localhost only unless `E2E_ALLOW_REMOTE=1`; the run deletes all
saved runs), `E2E_OUT` (screenshots and downloads in `$E2E_OUT/dl`, default /tmp/e2e).
