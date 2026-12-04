import { DatabaseSync } from 'node:sqlite'
import type { D1, D1Stmt } from './d1.ts'

/**
 * A real SQLite database (Node's built-in `node:sqlite`) behind the part of the D1 API the Worker uses, so tests run the
 * actual SQL, including the migration. `state.writes` counts rows changed (like D1's rows written); `state.fail` makes
 * every call throw. Pattern from ../phamhuuthien/worker/testDb.ts.
 */
export function testDb(migrationSql: string) {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(migrationSql)
  const state = { writes: 0, reads: 0, fail: false, sql: [] as string[] }
  const stmt = (sql: string, values: unknown[] = []): D1Stmt => {
    const exec = async <T>(fn: () => T): Promise<T> => {
      if (state.fail) throw new Error('D1_ERROR: simulated failure')
      state.sql.push(sql)
      return fn()
    }
    const args = values as (string | number | null)[]
    return {
      bind: (...v: unknown[]) => stmt(sql, v),
      run: () => exec(() => {
        const r = sqlite.prepare(sql).run(...args)
        state.writes += Number(r.changes)
        return { success: true, meta: { changes: Number(r.changes) } }
      }),
      first: <T>(column?: string) => exec(() => {
        const row = sqlite.prepare(sql).get(...args) as Record<string, unknown> | undefined
        state.reads += row ? 1 : 0
        return (row ? (column ? row[column] : { ...row }) : null) as T | null
      }),
      all: <T>() => exec(() => {
        const results = sqlite.prepare(sql).all(...args).map((r) => ({ ...r })) as T[]
        state.reads += results.length
        return { results }
      }),
    }
  }
  const db: D1 = {
    prepare: (sql) => stmt(sql),
    batch: async (statements) => {
      if (state.fail) throw new Error('D1_ERROR: simulated failure')
      sqlite.exec('BEGIN')
      try {
        const out = []
        for (const s of statements) out.push(await s.run())
        sqlite.exec('COMMIT')
        return out
      } catch (e) {
        sqlite.exec('ROLLBACK')
        throw e
      }
    },
  }
  return { db, sqlite, state }
}
