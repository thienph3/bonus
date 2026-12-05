// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { makeEnv, makeCookie } from './testEnv.ts'
import worker from './index.ts'

function mkReq(method: string, path: string, opts: { cookie?: string } = {}) {
  const h: Record<string, string> = {}
  if (opts.cookie) h['Cookie'] = opts.cookie
  if (method !== 'GET') h['Origin'] = 'https://example.com'
  return new Request(`https://example.com${path}`, { method, headers: h })
}

describe('router — non-/api/ path goes to ASSETS', () => {
  it('GET / delegates to ASSETS', async () => {
    const env = { ...makeEnv(), ASSETS: { fetch: async () => new Response('asset', { status: 200 }) } }
    const res = await worker.fetch(mkReq('GET', '/'), env)
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('asset')
  })
})

describe('router — unknown /api/ path after valid session → 404', () => {
  it('GET /api/unknown → 404', async () => {
    const env = makeEnv()
    const cookie = await makeCookie(env)
    const res = await worker.fetch(mkReq('GET', '/api/unknown', { cookie }), env)
    expect(res.status).toBe(404)
    const body = await res.json() as { error: string }
    expect(body.error).toBe('not_found')
  })
})

describe('router — catch-all 500', () => {
  it('a handler that throws returns 500 with generic body', async () => {
    // Force a throw by injecting a DB that throws immediately
    const env = makeEnv()
    const cookie = await makeCookie(env)
    // Inject a broken DB on a valid route (GET /api/runs will call DB)
    // Schema statements succeed (bootstrap passes); every other statement throws inside the route handler.
    const brokenDB = {
      prepare: (sql: string) => {
        if (sql.startsWith('CREATE')) return { bind: () => ({}), run: async () => ({}) }
        throw new Error('UNEXPECTED_ERROR: secret data')
      },
      batch: async () => [],
    }
    const badEnv = { ...env, DB: brokenDB as unknown as typeof env.DB }
    const res = await worker.fetch(mkReq('GET', '/api/runs', { cookie }), badEnv)
    expect(res.status).toBe(500)
    const body = await res.json() as { error: string }
    expect(body.error).toBe('unavailable')
    // must not contain the error message
    const raw = JSON.stringify(body)
    expect(raw).not.toContain('UNEXPECTED_ERROR')
    expect(raw).not.toContain('secret data')
  })
})
