-- Bonus web: runs are stored as a few gzip+base64 chunks, not one row per record, to stay far below D1 Free's
-- 100,000 rows written per day (see .kiro/delivery/2026-12-04-bonus-web/plan.md, "Persistence").
CREATE TABLE runs (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  period     TEXT NOT NULL,
  status     TEXT NOT NULL CHECK (status IN ('uploading', 'complete')),
  summary    TEXT,
  created_at INTEGER NOT NULL   -- epoch milliseconds
) STRICT;

CREATE INDEX runs_created ON runs (created_at);

CREATE TABLE run_chunks (
  run_id TEXT NOT NULL REFERENCES runs (id) ON DELETE CASCADE,
  kind   TEXT NOT NULL CHECK (kind IN ('results', 'matching', 'meta')),
  seq    INTEGER NOT NULL,
  data   TEXT NOT NULL,
  bytes  INTEGER NOT NULL,
  PRIMARY KEY (run_id, kind, seq)
) STRICT, WITHOUT ROWID;

-- Failed-login counter per 15-minute window (window = floor(epoch seconds / 900)).
CREATE TABLE login_failures (
  window INTEGER PRIMARY KEY,
  count  INTEGER NOT NULL
) STRICT, WITHOUT ROWID;
