// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { testDb } from './testDb.ts'
import { makeEnv, makeCookie, mkReq, fakeGzip, MIGRATION } from './testEnv.ts'
import { MAX_RUNS, MAX_UPLOADING, MAX_CHUNKS, MAX_RUN_BYTES, MAX_DB_BYTES, MAX_CHUNK_BYTES, MAX_B64_BYTES } from './limits.ts'
import worker from './index.ts'

describe('too_many_runs', () => {
  it('creating beyond MAX_RUNS complete runs → 409 too_many_runs', async () => {
    const { db, sqlite } = testDb(MIGRATION)
    const env = makeEnv({ DB: db })
    const cookie = await makeCookie(env)
    for (let i = 0; i < MAX_RUNS; i++)
      sqlite.prepare('INSERT INTO runs(id,name,period,status,created_at) VALUES(?,?,?,?,?)').run(`run-${i}`, `r${i}`, '2024-01', 'complete', Date.now())
    const cr = await worker.fetch(mkReq('POST', '/api/runs', { cookie, body: JSON.stringify({ name: 'overflow', period: '2024-01' }) }), env)
    expect(cr.status).toBe(409)
    expect((await cr.json() as { error: string }).error).toBe('too_many_runs')
  })
})

describe('too_many_uploading', () => {
  it('MAX_UPLOADING concurrent in-progress uploads → 409 too_many_uploading', async () => {
    const { db, sqlite } = testDb(MIGRATION)
    const env = makeEnv({ DB: db })
    const cookie = await makeCookie(env)
    for (let i = 0; i < MAX_UPLOADING; i++)
      sqlite.prepare('INSERT INTO runs(id,name,period,status,created_at) VALUES(?,?,?,?,?)').run(`up-${i}`, `u${i}`, '2024-01', 'uploading', Date.now())
    const cr = await worker.fetch(mkReq('POST', '/api/runs', { cookie, body: JSON.stringify({ name: 'too-many', period: '2024-01' }) }), env)
    expect(cr.status).toBe(409)
    expect((await cr.json() as { error: string }).error).toBe('too_many_uploading')
  })
})

describe('too_many_chunks', () => {
  it('uploading chunk beyond MAX_CHUNKS → 409 too_many_chunks', async () => {
    const { db, sqlite } = testDb(MIGRATION)
    const env = makeEnv({ DB: db })
    const cookie = await makeCookie(env)
    const cr = await worker.fetch(mkReq('POST', '/api/runs', { cookie, body: JSON.stringify({ name: 'big', period: '2024-01' }) }), env)
    const { id } = await cr.json() as { id: string }
    for (let i = 0; i < MAX_CHUNKS; i++)
      sqlite.prepare('INSERT INTO run_chunks(run_id,kind,seq,data,bytes) VALUES(?,?,?,?,?)').run(id, 'results', i, 'YQ==', 1)
    const res = await worker.fetch(mkReq('PUT', `/api/runs/${id}/chunks/results/${MAX_CHUNKS}`, { cookie, body: fakeGzip(), ct: 'application/octet-stream' }), env)
    expect(res.status).toBe(409)
    expect((await res.json() as { error: string }).error).toBe('too_many_chunks')
  })
})

describe('run_too_large', () => {
  it('run bytes near MAX_RUN_BYTES → 413 run_too_large on next chunk', async () => {
    const { db, sqlite } = testDb(MIGRATION)
    const env = makeEnv({ DB: db })
    const cookie = await makeCookie(env)
    const cr = await worker.fetch(mkReq('POST', '/api/runs', { cookie, body: JSON.stringify({ name: 'big', period: '2024-01' }) }), env)
    const { id } = await cr.json() as { id: string }
    sqlite.prepare('INSERT INTO run_chunks(run_id,kind,seq,data,bytes) VALUES(?,?,?,?,?)').run(id, 'results', 0, 'YQ==', MAX_RUN_BYTES - 1)
    const res = await worker.fetch(mkReq('PUT', `/api/runs/${id}/chunks/matching/0`, { cookie, body: fakeGzip(), ct: 'application/octet-stream' }), env)
    expect(res.status).toBe(413)
    expect((await res.json() as { error: string }).error).toBe('run_too_large')
  })
})

describe('db_full', () => {
  it('total DB bytes near MAX_DB_BYTES → 413 db_full', async () => {
    const { db, sqlite } = testDb(MIGRATION)
    const env = makeEnv({ DB: db })
    const cookie = await makeCookie(env)
    const cr = await worker.fetch(mkReq('POST', '/api/runs', { cookie, body: JSON.stringify({ name: 'x', period: '2024-01' }) }), env)
    const { id } = await cr.json() as { id: string }
    sqlite.prepare('INSERT INTO runs(id,name,period,status,created_at) VALUES(?,?,?,?,?)').run('other', 'o', '2024-01', 'complete', Date.now())
    sqlite.prepare('INSERT INTO run_chunks(run_id,kind,seq,data,bytes) VALUES(?,?,?,?,?)').run('other', 'results', 0, 'YQ==', MAX_DB_BYTES - 1)
    const res = await worker.fetch(mkReq('PUT', `/api/runs/${id}/chunks/results/0`, { cookie, body: fakeGzip(), ct: 'application/octet-stream' }), env)
    expect(res.status).toBe(413)
    expect((await res.json() as { error: string }).error).toBe('db_full')
  })
})

describe('streamed 413 without Content-Length', () => {
  it('body > MAX_CHUNK_BYTES as ReadableStream with no Content-Length → 413', async () => {
    const env = makeEnv()
    const cookie = await makeCookie(env)
    const cr = await worker.fetch(mkReq('POST', '/api/runs', { cookie, body: JSON.stringify({ name: 'strm', period: '2024-01' }) }), env)
    const { id } = await cr.json() as { id: string }
    const ba = new Uint8Array(MAX_CHUNK_BYTES + 1); ba[0] = 0x1f; ba[1] = 0x8b
    const stream = new ReadableStream({ start(c) { c.enqueue(ba); c.close() } })
    const req = new Request(`https://example.com/api/runs/${id}/chunks/results/0`, {
      method: 'PUT',
      headers: { Cookie: cookie, Origin: 'https://example.com', 'Content-Type': 'application/octet-stream' },
      body: stream, duplex: 'half',
    } as unknown as RequestInit)
    const res = await worker.fetch(req, env)
    expect(res.status).toBe(413)
  })
})

describe('base64 assertion', () => {
  it('MAX_CHUNK_BYTES base64 encoding fits within D1 row limit (defensive)', () => {
    const b64Len = Math.ceil(MAX_CHUNK_BYTES / 3) * 4
    expect(b64Len).toBeLessThanOrEqual(MAX_B64_BYTES)
  })
})

describe('stale upload older than 1h', () => {
  it('stale uploading run is not counted toward too_many_uploading, its chunks are removed', async () => {
    const { db, sqlite } = testDb(MIGRATION)
    const env = makeEnv({ DB: db })
    const cookie = await makeCookie(env)
    // Insert MAX_UPLOADING stale uploading runs (created > 1h ago)
    const staleTs = Date.now() - 3_700_000
    for (let i = 0; i < MAX_UPLOADING; i++) {
      sqlite.prepare('INSERT INTO runs(id,name,period,status,created_at) VALUES(?,?,?,?,?)').run(`stale-${i}`, `s${i}`, '2024-01', 'uploading', staleTs)
      sqlite.prepare('INSERT INTO run_chunks(run_id,kind,seq,data,bytes) VALUES(?,?,?,?,?)').run(`stale-${i}`, 'results', 0, 'YQ==', 1)
    }
    // A new create should succeed (stale runs should not block it)
    const cr = await worker.fetch(mkReq('POST', '/api/runs', { cookie, body: JSON.stringify({ name: 'fresh', period: '2024-01' }) }), env)
    expect(cr.status).toBe(201)
    // Stale chunks should have been cleaned up
    for (let i = 0; i < MAX_UPLOADING; i++) {
      const row = sqlite.prepare('SELECT COUNT(*)AS n FROM run_chunks WHERE run_id=?').get(`stale-${i}`) as { n: number }
      expect(row.n).toBe(0)
    }
  })
})
