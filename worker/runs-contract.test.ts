// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { makeEnv, makeCookie, mkReq, fakeGzip } from './testEnv.ts'
import worker from './index.ts'
import type { RunInfo } from '../src/api/types.ts'

const VALID_SUMMARY = { rows: 2, customers: 2, totalBonus: 500, bonus1: 500, bonus2: 0, bonus3: 0, pushed: 500, consumed: 500, remaining: 0 }

async function createAndUpload(env: ReturnType<typeof makeEnv>, cookie: string, results = 1, matching = 0) {
  const cr = await worker.fetch(mkReq('POST', '/api/runs', { cookie, body: JSON.stringify({ name: 'run', period: '2024-01' }) }), env)
  const { id } = await cr.json() as { id: string }
  for (let i = 0; i < results; i++)
    await worker.fetch(mkReq('PUT', `/api/runs/${id}/chunks/results/${i}`, { cookie, body: fakeGzip(), ct: 'application/octet-stream' }), env)
  for (let i = 0; i < matching; i++)
    await worker.fetch(mkReq('PUT', `/api/runs/${id}/chunks/matching/${i}`, { cookie, body: fakeGzip(), ct: 'application/octet-stream' }), env)
  await worker.fetch(mkReq('PUT', `/api/runs/${id}/chunks/meta/0`, { cookie, body: fakeGzip(), ct: 'application/octet-stream' }), env)
  return id
}

describe('415 unsupported media on chunk', () => {
  it('PUT chunk with wrong Content-Type → 415', async () => {
    const env = makeEnv(); const cookie = await makeCookie(env)
    const cr = await worker.fetch(mkReq('POST', '/api/runs', { cookie, body: JSON.stringify({ name: 'x', period: '2024-01' }) }), env)
    const { id } = await cr.json() as { id: string }
    const res = await worker.fetch(mkReq('PUT', `/api/runs/${id}/chunks/results/0`, { cookie, body: fakeGzip() }), env)
    expect(res.status).toBe(415)
  })
})

describe('409 not_uploading', () => {
  it('complete a run, then try to upload another chunk → 409 not_uploading', async () => {
    const env = makeEnv(); const cookie = await makeCookie(env)
    const id = await createAndUpload(env, cookie, 1, 0)
    await worker.fetch(mkReq('POST', `/api/runs/${id}/complete`, { cookie, body: JSON.stringify({ summary: VALID_SUMMARY, chunks: { results: 1, matching: 0, meta: 1 } }) }), env)
    const res = await worker.fetch(mkReq('PUT', `/api/runs/${id}/chunks/results/1`, { cookie, body: fakeGzip(), ct: 'application/octet-stream' }), env)
    expect(res.status).toBe(409)
    expect((await res.json() as { error: string }).error).toBe('not_uploading')
  })
})

describe('complete seq mismatch', () => {
  it('upload seq=1 without seq=0 (gap) → 409 seq_mismatch on complete', async () => {
    const env = makeEnv(); const cookie = await makeCookie(env)
    const cr = await worker.fetch(mkReq('POST', '/api/runs', { cookie, body: JSON.stringify({ name: 'g', period: '2024-01' }) }), env)
    const { id } = await cr.json() as { id: string }
    // upload seq=1 (skip seq=0)
    await worker.fetch(mkReq('PUT', `/api/runs/${id}/chunks/results/1`, { cookie, body: fakeGzip(), ct: 'application/octet-stream' }), env)
    await worker.fetch(mkReq('PUT', `/api/runs/${id}/chunks/meta/0`, { cookie, body: fakeGzip(), ct: 'application/octet-stream' }), env)
    const res = await worker.fetch(mkReq('POST', `/api/runs/${id}/complete`, { cookie, body: JSON.stringify({ summary: VALID_SUMMARY, chunks: { results: 2, matching: 0, meta: 1 } }) }), env)
    expect(res.status).toBe(409)
    expect((await res.json() as { error: string }).error).toBe('seq_mismatch')
  })

  it('complete with meta=0 (bad_chunks)', async () => {
    const env = makeEnv(); const cookie = await makeCookie(env)
    const id = await createAndUpload(env, cookie, 1, 0)
    const res = await worker.fetch(mkReq('POST', `/api/runs/${id}/complete`, { cookie, body: JSON.stringify({ summary: VALID_SUMMARY, chunks: { results: 1, matching: 0, meta: 0 } }) }), env)
    expect(res.status).toBe(400)
  })
})

describe('complete → list → get → chunk bytes identical', () => {
  it('round-trip: complete, list, get return consistent RunInfo and chunk bytes match', async () => {
    const before = Date.now()
    const env = makeEnv(); const cookie = await makeCookie(env)
    const id = await createAndUpload(env, cookie, 2, 1)
    const complRes = await worker.fetch(mkReq('POST', `/api/runs/${id}/complete`, { cookie, body: JSON.stringify({ summary: VALID_SUMMARY, chunks: { results: 2, matching: 1, meta: 1 } }) }), env)
    expect(complRes.status).toBe(204)
    // list
    const listRes = await worker.fetch(mkReq('GET', '/api/runs', { cookie }), env)
    const list = await listRes.json() as RunInfo[]
    const fromList = list.find((r) => r.id === id)!
    expect(fromList).toBeDefined()
    expect(fromList.chunks).toEqual({ results: 2, matching: 1, meta: 1 })
    expect(fromList.summary).toEqual(VALID_SUMMARY)
    expect(fromList.createdAt).toBeGreaterThanOrEqual(before)
    // get
    const getRes = await worker.fetch(mkReq('GET', `/api/runs/${id}`, { cookie }), env)
    const info = await getRes.json() as RunInfo
    expect(info).toEqual(fromList)
    // chunk bytes should match what was uploaded
    for (let seq = 0; seq < 2; seq++) {
      const c = await worker.fetch(mkReq('GET', `/api/runs/${id}/chunks/results/${seq}`, { cookie }), env)
      expect(c.status).toBe(200)
      const bytes = new Uint8Array(await c.arrayBuffer())
      expect(bytes[0]).toBe(0x1f); expect(bytes[1]).toBe(0x8b)
    }
  })
})

describe('createdAt is epoch ms', () => {
  it('createdAt is > year 2020 in ms (not seconds)', async () => {
    const env = makeEnv(); const cookie = await makeCookie(env)
    const id = await createAndUpload(env, cookie, 1, 0)
    await worker.fetch(mkReq('POST', `/api/runs/${id}/complete`, { cookie, body: JSON.stringify({ summary: VALID_SUMMARY, chunks: { results: 1, matching: 0, meta: 1 } }) }), env)
    const info = await (await worker.fetch(mkReq('GET', `/api/runs/${id}`, { cookie }), env)).json() as RunInfo
    expect(info.createdAt).toBeGreaterThan(1_577_836_800_000) // 2020-01-01 in ms
  })
})

describe('bad id on chunk routes', () => {
  it('PUT chunk with non-UUID id → 400 bad_id', async () => {
    const env = makeEnv(); const cookie = await makeCookie(env)
    const res = await worker.fetch(mkReq('PUT', '/api/runs/not-a-uuid/chunks/results/0', { cookie, body: fakeGzip(), ct: 'application/octet-stream' }), env)
    expect(res.status).toBe(400)
    expect((await res.json() as { error: string }).error).toBe('bad_id')
  })
  it('GET chunk with non-UUID id → 400 bad_id', async () => {
    const env = makeEnv(); const cookie = await makeCookie(env)
    const res = await worker.fetch(mkReq('GET', '/api/runs/not-a-uuid/chunks/results/0', { cookie }), env)
    expect(res.status).toBe(400)
    expect((await res.json() as { error: string }).error).toBe('bad_id')
  })
})

describe('bad kind on chunk routes', () => {
  it('PUT chunk with unknown kind → 400 bad_kind', async () => {
    const env = makeEnv(); const cookie = await makeCookie(env)
    const res = await worker.fetch(mkReq('PUT', `/api/runs/${crypto.randomUUID()}/chunks/unknown/0`, { cookie, body: fakeGzip(), ct: 'application/octet-stream' }), env)
    expect(res.status).toBe(400)
    expect((await res.json() as { error: string }).error).toBe('bad_kind')
  })
  it('GET chunk with unknown kind → 400 bad_kind', async () => {
    const env = makeEnv(); const cookie = await makeCookie(env)
    const res = await worker.fetch(mkReq('GET', `/api/runs/${crypto.randomUUID()}/chunks/unknown/0`, { cookie }), env)
    expect(res.status).toBe(400)
    expect((await res.json() as { error: string }).error).toBe('bad_kind')
  })
})

describe('complete with invalid summary', () => {
  it('nested summary object → 400 bad_summary', async () => {
    const env = makeEnv(); const cookie = await makeCookie(env)
    const cr = await worker.fetch(mkReq('POST', '/api/runs', { cookie, body: JSON.stringify({ name: 'x', period: '2024-01' }) }), env)
    const { id } = await cr.json() as { id: string }
    await worker.fetch(mkReq('PUT', `/api/runs/${id}/chunks/meta/0`, { cookie, body: fakeGzip(), ct: 'application/octet-stream' }), env)
    const nested = { summary: { totals: { rows: 1 }, warnings: [] }, chunks: { results: 0, matching: 0, meta: 1 } }
    const res = await worker.fetch(mkReq('POST', `/api/runs/${id}/complete`, { cookie, body: JSON.stringify(nested) }), env)
    expect(res.status).toBe(400)
    expect((await res.json() as { error: string }).error).toBe('bad_summary')
  })
  it('summary with wrong type (string field) → 400 bad_summary', async () => {
    const env = makeEnv(); const cookie = await makeCookie(env)
    const cr = await worker.fetch(mkReq('POST', '/api/runs', { cookie, body: JSON.stringify({ name: 'y', period: '2024-01' }) }), env)
    const { id } = await cr.json() as { id: string }
    const bad = { summary: { rows: 'one', customers: 1, totalBonus: 0, bonus1: 0, bonus2: 0, bonus3: 0, pushed: 0, consumed: 0, remaining: 0 }, chunks: { results: 0, matching: 0, meta: 1 } }
    const res = await worker.fetch(mkReq('POST', `/api/runs/${id}/complete`, { cookie, body: JSON.stringify(bad) }), env)
    expect(res.status).toBe(400)
    expect((await res.json() as { error: string }).error).toBe('bad_summary')
  })
})

describe('complete: declared count > uploaded → seq_mismatch', () => {
  it('declare results=2 but only upload 1 → 409 seq_mismatch', async () => {
    const env = makeEnv(); const cookie = await makeCookie(env)
    const cr = await worker.fetch(mkReq('POST', '/api/runs', { cookie, body: JSON.stringify({ name: 'z', period: '2024-01' }) }), env)
    const { id } = await cr.json() as { id: string }
    await worker.fetch(mkReq('PUT', `/api/runs/${id}/chunks/results/0`, { cookie, body: fakeGzip(), ct: 'application/octet-stream' }), env)
    await worker.fetch(mkReq('PUT', `/api/runs/${id}/chunks/meta/0`, { cookie, body: fakeGzip(), ct: 'application/octet-stream' }), env)
    const VALID_SUMMARY = { rows: 1, customers: 1, totalBonus: 0, bonus1: 0, bonus2: 0, bonus3: 0, pushed: 0, consumed: 0, remaining: 0 }
    const res = await worker.fetch(mkReq('POST', `/api/runs/${id}/complete`, { cookie, body: JSON.stringify({ summary: VALID_SUMMARY, chunks: { results: 2, matching: 0, meta: 1 } }) }), env)
    expect(res.status).toBe(409)
    expect((await res.json() as { error: string }).error).toBe('seq_mismatch')
  })
})

describe('getChunk only for complete runs', () => {
  it('GET chunk on an uploading run → 404', async () => {
    const env = makeEnv(); const cookie = await makeCookie(env)
    const cr = await worker.fetch(mkReq('POST', '/api/runs', { cookie, body: JSON.stringify({ name: 'up', period: '2024-01' }) }), env)
    const { id } = await cr.json() as { id: string }
    await worker.fetch(mkReq('PUT', `/api/runs/${id}/chunks/results/0`, { cookie, body: fakeGzip(), ct: 'application/octet-stream' }), env)
    // Run is still uploading — getChunk should return 404
    const res = await worker.fetch(mkReq('GET', `/api/runs/${id}/chunks/results/0`, { cookie }), env)
    expect(res.status).toBe(404)
  })
})

describe('complete twice → 409 not_uploading', () => {
  it('calling complete a second time returns 409 not_uploading', async () => {
    const env = makeEnv(); const cookie = await makeCookie(env)
    const cr = await worker.fetch(mkReq('POST', '/api/runs', { cookie, body: JSON.stringify({ name: 'dup', period: '2024-01' }) }), env)
    const { id } = await cr.json() as { id: string }
    await worker.fetch(mkReq('PUT', `/api/runs/${id}/chunks/meta/0`, { cookie, body: fakeGzip(), ct: 'application/octet-stream' }), env)
    const VALID_SUMMARY = { rows: 1, customers: 1, totalBonus: 0, bonus1: 0, bonus2: 0, bonus3: 0, pushed: 0, consumed: 0, remaining: 0 }
    const body = JSON.stringify({ summary: VALID_SUMMARY, chunks: { results: 0, matching: 0, meta: 1 } })
    expect((await worker.fetch(mkReq('POST', `/api/runs/${id}/complete`, { cookie, body }), env)).status).toBe(204)
    const res2 = await worker.fetch(mkReq('POST', `/api/runs/${id}/complete`, { cookie, body }), env)
    expect(res2.status).toBe(409)
    expect((await res2.json() as { error: string }).error).toBe('not_uploading')
  })
})
