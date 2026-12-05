// @vitest-environment node
/**
 * Where the schema bootstrap may touch D1 (review of .kiro/issues/2026-12-05-login-503-no-schema): only a login that passed
 * its rate limits and an authenticated data route. /api/me and /api/logout never use D1. The bootstrap runs once per database
 * (cached, shared by concurrent requests) and keeps existing data.
 */
import { describe, it, expect } from 'vitest'
import worker from './index.ts'
import { ensureSchema } from './schema.ts'
import { testDb } from './testDb.ts'
import { makeEnv, mkReq, loginReq, failRL, V_USER, V_PW, MIGRATION } from './testAuthHelpers.ts'
import { makeCookie } from './testEnv.ts'

const tableCount = (sqlite: ReturnType<typeof testDb>['sqlite']) =>
  (sqlite.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type = 'table'").get() as { n: number }).n
const creates = (sql: string[]) => sql.filter((s) => s.startsWith('CREATE')).length

describe('schema bootstrap scope', () => {
  it('/api/me and /api/logout do not touch D1, even while D1 is failing', async () => {
    const { db, sqlite, state } = testDb('')
    state.fail = true
    const env = makeEnv({ DB: db })
    expect((await worker.fetch(mkReq('GET', '/api/me'), env)).status).toBe(401)
    const logout = mkReq('POST', '/api/logout', { headers: { Origin: 'https://example.com' } })
    expect((await worker.fetch(logout, env)).status).toBe(204)
    expect(tableCount(sqlite)).toBe(0)
  })

  it('a rate-limited login does not create the schema', async () => {
    const { db, sqlite } = testDb('')
    const res = await worker.fetch(loginReq({ username: V_USER, password: V_PW }), makeEnv({ DB: db, LOGIN_IP_LIMIT: failRL() }))
    expect(res.status).toBe(429)
    expect(tableCount(sqlite)).toBe(0)
  })

  it('an authenticated data route on an empty database creates the schema and answers', async () => {
    const { db, sqlite } = testDb('')
    const env = makeEnv({ DB: db })
    const res = await worker.fetch(mkReq('GET', '/api/runs', { cookie: await makeCookie(env) }), env)
    expect(res.status).toBe(200)
    expect(tableCount(sqlite)).toBe(3)
  })

  it('runs once per database: cached after success and shared by concurrent first requests', async () => {
    const { db, state } = testDb('')
    await Promise.all([ensureSchema(db), ensureSchema(db), ensureSchema(db)])
    await ensureSchema(db)
    expect(creates(state.sql)).toBe(4) // the four schema statements, once
  })

  it('keeps existing rows on a database created by the migration', async () => {
    const { db, sqlite } = testDb(MIGRATION)
    sqlite.prepare("INSERT INTO runs (id, name, period, status, created_at) VALUES ('r1', 'n', '2024-01', 'complete', 1)").run()
    const before = sqlite.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' ORDER BY name").all()
    await ensureSchema(db)
    expect(sqlite.prepare('SELECT id FROM runs').all()).toEqual([{ id: 'r1' }])
    expect(sqlite.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' ORDER BY name").all()).toEqual(before)
  })
})
