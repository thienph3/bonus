// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { makeEnv, makeCookie, mkReq, fakeGzip } from './testEnv.ts'
import worker from './index.ts'

// ── T-180: no session → 401 ───────────────────────────────────────────────────

describe('T-180 no session', () => {
  it('GET /api/runs without cookie → 401', async () => {
    expect((await worker.fetch(mkReq('GET', '/api/runs'), makeEnv())).status).toBe(401)
  })
})

// ── T-181: name > 100 chars → 400 ────────────────────────────────────────────

describe('T-181 name too long', () => {
  it('POST /api/runs with name > 100 chars → 400', async () => {
    const env = makeEnv()
    const cookie = await makeCookie(env)
    expect((await worker.fetch(mkReq('POST', '/api/runs', { cookie, body: JSON.stringify({ name: 'x'.repeat(101), period: '2024-01' }) }), env)).status).toBe(400)
  })
})

// ── T-182: seq > 1000 → 400 ──────────────────────────────────────────────────

describe('T-182 bad seq', () => {
  it('PUT /api/runs/:id/chunks/:kind/1001 → 400', async () => {
    const env = makeEnv()
    const cookie = await makeCookie(env)
    expect((await worker.fetch(mkReq('PUT', `/api/runs/${crypto.randomUUID()}/chunks/results/1001`, {
      cookie, body: fakeGzip(), ct: 'application/octet-stream',
    }), env)).status).toBe(400)
  })
})

// ── T-183: body > MAX_CHUNK_BYTES → 413 ──────────────────────────────────────

describe('T-183 chunk too large', () => {
  it('body exceeding MAX_CHUNK_BYTES → 413', async () => {
    const ba = new Uint8Array(1_400_001); ba[0] = 0x1f; ba[1] = 0x8b
    const env = makeEnv()
    const cookie = await makeCookie(env)
    expect((await worker.fetch(mkReq('PUT', `/api/runs/${crypto.randomUUID()}/chunks/results/0`, {
      cookie, body: ba.buffer, ct: 'application/octet-stream',
    }), env)).status).toBe(413)
  })
})

// ── T-184: bad gzip magic → 400 ──────────────────────────────────────────────

describe('T-184 bad gzip magic', () => {
  it('body not starting with 1f 8b → 400', async () => {
    const env = makeEnv()
    const cookie = await makeCookie(env)
    const cr = await worker.fetch(mkReq('POST', '/api/runs', { cookie, body: JSON.stringify({ name: 'test', period: '2024-01' }) }), env)
    const { id } = await cr.json() as { id: string }
    const res = await worker.fetch(mkReq('PUT', `/api/runs/${id}/chunks/results/0`, {
      cookie, body: new Uint8Array([0x00, 0x00]).buffer, ct: 'application/octet-stream',
    }), env)
    expect(res.status).toBe(400)
  })
})

// ── T-185: bad period → 400 ──────────────────────────────────────────────────

describe('T-185 bad period', () => {
  it('POST /api/runs with period "2024-13" → 400', async () => {
    const env = makeEnv()
    const cookie = await makeCookie(env)
    expect((await worker.fetch(mkReq('POST', '/api/runs', { cookie, body: JSON.stringify({ name: 'test', period: '2024-13' }) }), env)).status).toBe(400)
  })
})
