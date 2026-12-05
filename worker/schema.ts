import type { D1 } from './d1.ts'

/**
 * The D1 schema, created by the Worker itself so a fresh database works right after the first deploy (no manual
 * `wrangler d1 migrations apply`; the default Workers Builds token has no D1 permission). Same statements as
 * worker/migrations/0001_init.sql, which stays for `wrangler d1 migrations` and local dev; worker/schema.test.ts keeps
 * the two identical. Every statement is idempotent (IF NOT EXISTS). A schema change needs a new statement here and a
 * new migration file, never an edit of an existing table definition.
 */
export const SCHEMA: string[] = [
  `CREATE TABLE IF NOT EXISTS runs (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, period TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('uploading', 'complete')), summary TEXT, created_at INTEGER NOT NULL
  ) STRICT`,
  `CREATE INDEX IF NOT EXISTS runs_created ON runs (created_at)`,
  `CREATE TABLE IF NOT EXISTS run_chunks (
    run_id TEXT NOT NULL REFERENCES runs (id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('results', 'matching', 'meta')),
    seq INTEGER NOT NULL, data TEXT NOT NULL, bytes INTEGER NOT NULL, PRIMARY KEY (run_id, kind, seq)
  ) STRICT, WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS login_failures ( window INTEGER PRIMARY KEY, count INTEGER NOT NULL ) STRICT, WITHOUT ROWID`,
]

const ready = new WeakMap<D1, Promise<void>>()

/** Creates the schema once per isolate and database; a failure is forgotten so the next request retries. */
export function ensureSchema(db: D1): Promise<void> {
  let p = ready.get(db)
  if (!p) {
    // Promise.resolve().then: a synchronous throw from prepare() also becomes a rejection (and a retry next time).
    p = Promise.resolve().then(() => db.batch(SCHEMA.map((sql) => db.prepare(sql)))).then(() => undefined)
    p.catch(() => { if (ready.get(db) === p) ready.delete(db) }) // never drop a newer attempt
    ready.set(db, p)
  }
  return p
}
