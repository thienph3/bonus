-- Bonus web: runs are stored as a few gzip+base64 chunks, not one row per record, to stay far below D1 Free's
-- 100,000 rows written per day (see .kiro/delivery/2026-12-04-bonus-web/plan.md, "Persistence").
-- The Worker also creates this schema on first use (worker/schema.ts, same statements, kept identical by
-- worker/schema.test.ts), so every statement must stay idempotent (IF NOT EXISTS).
CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, period TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('uploading', 'complete')), summary TEXT, created_at INTEGER NOT NULL -- epoch ms
) STRICT;

CREATE INDEX IF NOT EXISTS runs_created ON runs (created_at);

CREATE TABLE IF NOT EXISTS run_chunks (
  run_id TEXT NOT NULL REFERENCES runs (id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('results', 'matching', 'meta')),
  seq INTEGER NOT NULL, data TEXT NOT NULL, bytes INTEGER NOT NULL, PRIMARY KEY (run_id, kind, seq)
) STRICT, WITHOUT ROWID;

-- Failed-login counter per 15-minute window (window = floor(epoch seconds / 900)).
CREATE TABLE IF NOT EXISTS login_failures ( window INTEGER PRIMARY KEY, count INTEGER NOT NULL ) STRICT, WITHOUT ROWID;
