# Security Review: E2E findings (CSP blob workers, login errors)
## Cycle 1 — 2026-12-05

### Critical
None.

### Warning
None.

### Suggestion
- `worker-src 'self' blob:`: low residual risk; a blob worker inherits the origin's CSP and adds no capability without prior script execution, which
  `script-src 'self'` still blocks. Narrower options (patching read-excel-file to use `unzipSync`) cost more; revisit on a library upgrade.
- `scripts/e2e/run.mjs` deletes all saved runs and the download folder's files: guard non-localhost `BASE_URL`, use a dedicated download folder
  (applied: localhost-only unless `E2E_ALLOW_REMOTE=1`, downloads in `$E2E_OUT/dl`).
- Password on the command line in the README (applied: `read -rs`).
- LoginPage mapping, profile date filter, aria-labels, runbook note: no security impact.

### Verdict: PASS
