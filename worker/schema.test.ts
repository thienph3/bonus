// @vitest-environment node
/**
 * Regression (.kiro/issues/2026-12-05-login-503-no-schema): a freshly created D1 database has no tables. The Worker must create
 * its schema itself, so login and saving work right after the first deploy without a manual `wrangler d1 migrations apply`.
 */
import { describe, it, expect } from 'vitest'
import worker from './index.ts'
import { SCHEMA, ensureSchema } from './schema.ts'
import { testDb } from './testDb.ts'
import { makeEnv, loginReq, V_USER, V_PW, MIGRATION } from './testAuthHelpers.ts'

/** Statements of a SQL file without comments and blank lines, whitespace collapsed. */
const statements = (sql: string) => sql.replace(/--[^\n]*/g, '').split(';').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean)

describe('schema bootstrap', () => {
  it('login works on an empty database (tables created on first use)', async () => {
    const { db, sqlite } = testDb('')
    const env = makeEnv({ DB: db })
    const res = await worker.fetch(loginReq({ username: V_USER, password: V_PW }), env)
    expect(res.status).toBe(204)
    const tables = sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all().map((r) => (r as { name: string }).name)
    expect(tables).toEqual(expect.arrayContaining(['login_failures', 'run_chunks', 'runs']))
  })

  it('an unauthenticated data request is refused before touching D1', async () => {
    const { db, sqlite } = testDb('')
    const res = await worker.fetch(new Request('https://example.com/api/runs'), makeEnv({ DB: db }))
    expect(res.status).toBe(401)
    expect(sqlite.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type = 'table'").get()).toEqual({ n: 0 })
  })

  it('is idempotent on a database that already has the schema from the migration', async () => {
    const { db } = testDb(MIGRATION)
    await expect(ensureSchema(db)).resolves.toBeUndefined()
    await expect(ensureSchema(testDb(MIGRATION).db)).resolves.toBeUndefined()
  })

  it('a D1 failure while creating the schema returns 503 db_error and is retried on the next request', async () => {
    const { db, state } = testDb('')
    const env = makeEnv({ DB: db })
    state.fail = true
    const first = await worker.fetch(loginReq({ username: V_USER, password: V_PW }), env)
    expect(first.status).toBe(503)
    expect(await first.json()).toEqual({ error: 'db_error' })
    state.fail = false
    expect((await worker.fetch(loginReq({ username: V_USER, password: V_PW }), env)).status).toBe(204)
  })

  it('the migration file and the Worker schema are the same statements', () => {
    expect(statements(MIGRATION)).toEqual(SCHEMA.map((s) => s.replace(/\s+/g, ' ').trim()))
  })
})
