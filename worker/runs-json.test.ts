// @vitest-environment node
/**
 * readJson cap and body-shape tests:
 * - Content-Length pre-check: > MAX_JSON_BYTES → 413 too_large
 * - Post-read size check: body > MAX_JSON_BYTES (no / lying Content-Length) → 413
 * - Non-object bodies (null, array, number) → 400 bad_json
 * Tests via POST /api/runs (create) and POST /api/runs/:id/complete.
 */
import { describe, it, expect } from 'vitest'
import { makeEnv, makeCookie, mkReq, fakeGzip } from './testEnv.ts'
import { MAX_JSON_BYTES } from './limits.ts'
import worker from './index.ts'

const VALID_SUMMARY = { rows: 1, customers: 1, totalBonus: 0, bonus1: 0, bonus2: 0, bonus3: 0, pushed: 0, consumed: 0, remaining: 0 }

/** Build a Request with an explicit Content-Length header. */
function mkJsonReq(method: string, path: string, cookie: string, body: string, contentLength?: number): Request {
  const cl = contentLength ?? body.length
  return new Request(`https://example.com${path}`, {
    method,
    headers: {
      Cookie: cookie,
      Origin: 'https://example.com',
      'Content-Type': 'application/json',
      'Content-Length': String(cl),
    },
    body,
  })
}

describe('readJson Content-Length pre-check on POST /api/runs', () => {
  it('Content-Length: 70000 (> 64 KiB) → 413 too_large', async () => {
    const env = makeEnv()
    const cookie = await makeCookie(env)
    const req = mkJsonReq('POST', '/api/runs', cookie, '{"name":"x","period":"2024-01"}', 70_000)
    const res = await worker.fetch(req, env)
    expect(res.status).toBe(413)
    expect((await res.json() as { error: string }).error).toBe('too_large')
  })

  it('body > MAX_JSON_BYTES with no Content-Length → 413 too_large', async () => {
    const env = makeEnv()
    const cookie = await makeCookie(env)
    // JSON body > 64 KiB (no Content-Length — omit the header)
    const bigBody = JSON.stringify({ name: 'x'.repeat(MAX_JSON_BYTES + 100), period: '2024-01' })
    const req = new Request('https://example.com/api/runs', {
      method: 'POST',
      headers: { Cookie: cookie, Origin: 'https://example.com', 'Content-Type': 'application/json' },
      body: bigBody,
    })
    const res = await worker.fetch(req, env)
    expect(res.status).toBe(413)
    expect((await res.json() as { error: string }).error).toBe('too_large')
  })

  it('body > MAX_JSON_BYTES with a lying (small) Content-Length → 413 too_large', async () => {
    const env = makeEnv()
    const cookie = await makeCookie(env)
    const bigBody = JSON.stringify({ name: 'x'.repeat(MAX_JSON_BYTES + 100), period: '2024-01' })
    const req = mkJsonReq('POST', '/api/runs', cookie, bigBody, 10)
    const res = await worker.fetch(req, env)
    // Content-Length 10 is fine → passes header check; body read reveals true size → 413
    expect(res.status).toBe(413)
    expect((await res.json() as { error: string }).error).toBe('too_large')
  })
})

describe('readJson non-object body rejection on POST /api/runs', () => {
  it('body is null → 400 bad_json', async () => {
    const env = makeEnv()
    const cookie = await makeCookie(env)
    const res = await worker.fetch(mkReq('POST', '/api/runs', { cookie, body: 'null' }), env)
    expect(res.status).toBe(400)
    expect((await res.json() as { error: string }).error).toBe('bad_json')
  })

  it('body is an array → 400 bad_json', async () => {
    const env = makeEnv()
    const cookie = await makeCookie(env)
    const res = await worker.fetch(mkReq('POST', '/api/runs', { cookie, body: '[1,2,3]' }), env)
    expect(res.status).toBe(400)
    expect((await res.json() as { error: string }).error).toBe('bad_json')
  })

  it('body is a number → 400 bad_json', async () => {
    const env = makeEnv()
    const cookie = await makeCookie(env)
    const res = await worker.fetch(mkReq('POST', '/api/runs', { cookie, body: '42' }), env)
    expect(res.status).toBe(400)
    expect((await res.json() as { error: string }).error).toBe('bad_json')
  })
})

describe('readJson Content-Length pre-check on POST /api/runs/:id/complete', () => {
  it('Content-Length: 70000 on /complete → 413 too_large', async () => {
    const env = makeEnv()
    const cookie = await makeCookie(env)
    // Create a run first
    const cr = await worker.fetch(mkReq('POST', '/api/runs', { cookie, body: JSON.stringify({ name: 'j', period: '2024-01' }) }), env)
    const { id } = await cr.json() as { id: string }
    await worker.fetch(mkReq('PUT', `/api/runs/${id}/chunks/meta/0`, { cookie, body: fakeGzip(), ct: 'application/octet-stream' }), env)
    const body = JSON.stringify({ summary: VALID_SUMMARY, chunks: { results: 0, matching: 0, meta: 1 } })
    const req = mkJsonReq('POST', `/api/runs/${id}/complete`, cookie, body, 70_000)
    const res = await worker.fetch(req, env)
    expect(res.status).toBe(413)
    expect((await res.json() as { error: string }).error).toBe('too_large')
  })
})
