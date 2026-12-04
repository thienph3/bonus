// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { guard } from './auth.ts'
import { makeEnv, mkReq, loginReq, cookieHeader, V_USER, V_PW, ALT_SEC } from './testAuthHelpers.ts'

// ════════════════════════════════════════════════════════════════════════════
// T-170..T-176  Origin checks and router order
// ════════════════════════════════════════════════════════════════════════════

describe('Origin checks and router order', () => {
  it('T-170 Origin: null on POST /api/login → 403', async () => {
    const req = mkReq('POST', '/api/login', {
      headers: { Origin: 'null', 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: V_USER, password: V_PW }),
    })
    expect((await guard(req, makeEnv()))?.status).toBe(403)
  })

  it('T-171 missing Origin header on POST /api/login → 403', async () => {
    const req = mkReq('POST', '/api/login', {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: V_USER, password: V_PW }),
    })
    expect((await guard(req, makeEnv()))?.status).toBe(403)
  })

  it('T-172 config 503 beats session 401 (missing APP_USER + no cookie)', async () => {
    expect((await guard(mkReq('GET', '/api/runs'), makeEnv({ APP_USER: undefined })))?.status).toBe(503)
  })

  it('T-173 unknown /api/unknown path without cookie → 401 before 404', async () => {
    expect((await guard(mkReq('GET', '/api/unknown'), makeEnv()))?.status).toBe(401)
  })

  it('T-174 trailing slash /api/runs/ without cookie → 401', async () => {
    expect((await guard(mkReq('GET', '/api/runs/'), makeEnv()))?.status).toBe(401)
  })

  // S48: a bad path (trailing slash or `..`) gives 400 only to a verified session; any other cookie gets 401.
  it('T-175 path with .. segments and no cookie → 401', async () => {
    expect((await guard(mkReq('GET', '/api/runs/../runs'), makeEnv()))?.status).toBe(401)
  })

  it('T-175b bad path with a valid session → 400 bad_path', async () => {
    const res = await guard(mkReq('GET', '/api/runs/', { cookie: await cookieHeader() }), makeEnv())
    expect(res?.status).toBe(400)
    expect(await res?.json()).toEqual({ error: 'bad_path' })
  })

  it('T-175c bad path with a forged cookie (other secret) → 401', async () => {
    const cookie = await cookieHeader(V_USER, ALT_SEC)
    expect((await guard(mkReq('GET', '/api/runs/', { cookie }), makeEnv()))?.status).toBe(401)
  })

  it('T-175d bad path with an expired cookie → 401', async () => {
    const cookie = await cookieHeader(V_USER, undefined, Date.now() - 9 * 3600 * 1000)
    expect((await guard(mkReq('GET', '/api/runs/', { cookie }), makeEnv()))?.status).toBe(401)
  })

  it('T-176 GET /api/login (wrong method) without cookie → 401', async () => {
    expect((await guard(mkReq('GET', '/api/login'), makeEnv()))?.status).toBe(401)
  })
})

describe('guard ordering with valid session', () => {
  it('valid session on /api/runs → guard returns null', async () => {
    const env = makeEnv()
    const cookie = await cookieHeader()
    const res = await guard(mkReq('GET', '/api/runs', { cookie }), env)
    expect(res).toBeNull()
  })

  it('loginReq helper produces a valid login request (Origin + Content-Type)', () => {
    const req = loginReq({ username: 'u', password: 'p' })
    expect(req.headers.get('Origin')).toBe('https://example.com')
    expect(req.headers.get('Content-Type')).toContain('application/json')
  })
})
