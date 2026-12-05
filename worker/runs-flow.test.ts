// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { testDb } from './testDb.ts'
import { makeEnv, makeCookie, mkReq, fakeGzip, MIGRATION } from './testEnv.ts'
import worker from './index.ts'
import { ensureSchema } from './schema.ts'

const VALID_SUMMARY = { rows: 1, customers: 1, totalBonus: 100, bonus1: 100, bonus2: 0, bonus3: 0, pushed: 100, consumed: 100, remaining: 0 }

// ── T-186: incomplete run hidden from list ────────────────────────────────────

describe('T-186 incomplete run hidden', () => {
  it('uploading run not in GET /api/runs', async () => {
    const env = makeEnv()
    const cookie = await makeCookie(env)
    const cr = await worker.fetch(mkReq('POST', '/api/runs', { cookie, body: JSON.stringify({ name: 'hidden', period: '2024-01' }) }), env)
    expect(cr.status).toBe(201)
    const list = await (await worker.fetch(mkReq('GET', '/api/runs', { cookie }), env)).json() as Array<{ name: string }>
    expect(list.some((r) => r.name === 'hidden')).toBe(false)
  })
})

// ── T-187: delete removes chunks ─────────────────────────────────────────────

describe('T-187 delete removes chunks', () => {
  it('DELETE /api/runs/:id removes run and all chunks', async () => {
    const { db, sqlite } = testDb(MIGRATION)
    const env = makeEnv({ DB: db })
    const cookie = await makeCookie(env)
    const cr = await worker.fetch(mkReq('POST', '/api/runs', { cookie, body: JSON.stringify({ name: 'del-test', period: '2024-01' }) }), env)
    const { id } = await cr.json() as { id: string }
    // upload results chunk
    await worker.fetch(mkReq('PUT', `/api/runs/${id}/chunks/results/0`, { cookie, body: fakeGzip(), ct: 'application/octet-stream' }), env)
    // upload meta chunk (required by complete)
    await worker.fetch(mkReq('PUT', `/api/runs/${id}/chunks/meta/0`, { cookie, body: fakeGzip(), ct: 'application/octet-stream' }), env)
    // complete with new contract
    const complRes = await worker.fetch(mkReq('POST', `/api/runs/${id}/complete`, {
      cookie, body: JSON.stringify({ summary: VALID_SUMMARY, chunks: { results: 1, matching: 0, meta: 1 } }),
    }), env)
    expect(complRes.status).toBe(204)
    expect((await worker.fetch(mkReq('DELETE', `/api/runs/${id}`, { cookie }), env)).status).toBe(204)
    expect((await worker.fetch(mkReq('GET', `/api/runs/${id}`, { cookie }), env)).status).toBe(404)
    expect((sqlite.prepare('SELECT COUNT(*)AS n FROM run_chunks WHERE run_id=?').get(id) as { n: number }).n).toBe(0)
  })
})

// ── T-188: forced D1 failure → 500 no row content ────────────────────────────

describe('T-188 forced D1 failure', () => {
  it('D1 throws → 500 with generic error, no D1_ERROR in body', async () => {
    const { db, state } = testDb(MIGRATION)
    const env = { ...makeEnv({ DB: db }) }
    const cookie = await makeCookie(makeEnv())
    await ensureSchema(db) // schema ready, so the failure hits the route handler (500), not the bootstrap (503)
    state.fail = true
    const res = await worker.fetch(mkReq('GET', '/api/runs', { cookie }), env)
    expect(res.status).toBe(500)
    const body = await res.text()
    expect(body).not.toContain('D1_ERROR')
    expect(body).not.toContain('simulated')
  })
})

// ── T-189: no-store + nosniff on every response ───────────────────────────────

describe('T-189 security headers', () => {
  it('every API response has Cache-Control: no-store and nosniff', async () => {
    const env = makeEnv()
    const cookie = await makeCookie(env)
    const res = await worker.fetch(mkReq('GET', '/api/runs', { cookie }), env)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff')
  })
})

// ── T-190: 32k-row run writes ≤ 50 D1 rows ───────────────────────────────────

describe('T-190 row write cap', () => {
  it('30-chunk run (20 results + 10 matching + 1 meta) writes ≤ 50 rows', async () => {
    const { db, state } = testDb(MIGRATION)
    const env = makeEnv({ DB: db })
    const cookie = await makeCookie(env)
    const cr = await worker.fetch(mkReq('POST', '/api/runs', { cookie, body: JSON.stringify({ name: 'big-run', period: '2024-01' }) }), env)
    const { id } = await cr.json() as { id: string }
    for (let i = 0; i < 20; i++)
      await worker.fetch(mkReq('PUT', `/api/runs/${id}/chunks/results/${i}`, { cookie, body: fakeGzip(), ct: 'application/octet-stream' }), env)
    for (let i = 0; i < 10; i++)
      await worker.fetch(mkReq('PUT', `/api/runs/${id}/chunks/matching/${i}`, { cookie, body: fakeGzip(), ct: 'application/octet-stream' }), env)
    await worker.fetch(mkReq('PUT', `/api/runs/${id}/chunks/meta/0`, { cookie, body: fakeGzip(), ct: 'application/octet-stream' }), env)
    await worker.fetch(mkReq('POST', `/api/runs/${id}/complete`, {
      cookie, body: JSON.stringify({ summary: VALID_SUMMARY, chunks: { results: 20, matching: 10, meta: 1 } }),
    }), env)
    expect(state.writes).toBeLessThanOrEqual(50)
  })
})
