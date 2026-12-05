# Security Review: Worker schema bootstrap

## Cycle 1 — 2026-12-05
Reviewing: worker/schema.ts, worker/auth.ts (login), worker/index.ts (data routes), worker/migrations/0001_init.sql

Statements are constants (no input reaches them); constraints (CHECK, STRICT, WITHOUT ROWID, FK, PKs) kept; D1 is reached only by logins past
their rate limits and authenticated, rate-limited data routes with a matching handler; errors answer a constant 503 `db_error`; a schema failure
in login returns before credential comparison, so it cannot create a session.

### Critical
None.

### Warning
None.

### Suggestion
- `IF NOT EXISTS` would accept a foreign table of the same name with a different shape (deployer-controlled binding; later queries fail closed):
  optionally compare `sqlite_master.sql` after the batch, and document that the `DB` binding must be dedicated to this app.
- Optional short negative cache after a failed bootstrap during a D1 outage.

### Verdict: PASS
