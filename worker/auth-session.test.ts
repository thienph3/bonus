// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { testDb } from './testDb.ts'
import { guard, handleAuth, apiHeaders, jsonError } from './auth.ts'
import { makeEnv, mkReq, loginReq, makeCookieValue, cookieHeader, V_USER, V_PW, V_SEC, ALT_SEC, MIGRATION } from './testAuthHelpers.ts'

// ════════════════════════════════════════════════════════════════════════════
// T-150..T-157  Cookie / login / logout / me
// ════════════════════════════════════════════════════════════════════════════

describe('login, logout, /api/me', () => {
  it('T-150 correct credentials → 204 + __Host-session with all required attributes', async () => {
    const env = makeEnv()
    const req = loginReq({ username: V_USER, password: V_PW })
    const guardRes = await guard(req, env)
    expect(guardRes).toBeNull()
    const res = await handleAuth(req, env)
    expect(res?.status).toBe(204)
    const cookie = res?.headers.get('Set-Cookie') ?? ''
    expect(cookie).toContain('__Host-session=')
    expect(cookie).toContain('Secure')
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('SameSite=Strict')
    expect(cookie).toContain('Path=/')
    expect(cookie).toContain('Max-Age=28800')
    expect(cookie).not.toContain('Domain=')
  })

  it('T-151 wrong username and wrong password return identical 401 bodies', async () => {
    const env = makeEnv()
    const r1 = loginReq({ username: 'wrong', password: V_PW })
    const r2 = loginReq({ username: V_USER, password: 'wrongpassword' })
    const [res1, res2] = await Promise.all([handleAuth(r1, env), handleAuth(r2, env)])
    expect(res1?.status).toBe(401); expect(res2?.status).toBe(401)
    expect(await res1?.text()).toBe(await res2?.text())
  })

  it('T-152 missing fields in login body → 401', async () => {
    expect((await handleAuth(loginReq({}), makeEnv()))?.status).toBe(401)
  })

  it('T-153 cookie with wrong-length signature → 401 on GET /api/runs', async () => {
    const env = makeEnv()
    const val = await makeCookieValue(V_USER, V_SEC, Date.now())
    const tampered = `__Host-session=${val.split('.')[0]}.BADSIG`
    expect((await guard(mkReq('GET', '/api/runs', { cookie: tampered }), env))?.status).toBe(401)
  })

  it('T-154 cookie signed with different SESSION_SECRET → 401', async () => {
    const env = makeEnv()
    const cookie = await cookieHeader(V_USER, ALT_SEC)
    expect((await guard(mkReq('GET', '/api/runs', { cookie }), env))?.status).toBe(401)
  })

  it('T-155 expired cookie (exp in the past) → 401', async () => {
    const env = makeEnv()
    const cookie = await cookieHeader(V_USER, V_SEC)
    const futureNow = Date.now() + (28800 + 1) * 1000
    expect((await guard(mkReq('GET', '/api/runs', { cookie }), env, futureNow))?.status).toBe(401)
  })

  it('T-156 cookie with iat in the future → 401', async () => {
    const env = makeEnv()
    const cookie = await cookieHeader(V_USER, V_SEC, Date.now() + 3600_000)
    expect((await guard(mkReq('GET', '/api/runs', { cookie }), env, Date.now()))?.status).toBe(401)
  })

  it('T-157 POST /api/logout clears the cookie (Max-Age=0)', async () => {
    const env = makeEnv()
    const req = mkReq('POST', '/api/logout', { headers: { Origin: 'https://example.com' } })
    expect((await guard(req, env))).toBeNull()
    const res = await handleAuth(req, env)
    expect(res?.status).toBe(204)
    expect(res?.headers.get('Set-Cookie') ?? '').toContain('Max-Age=0')
  })
})

// ════════════════════════════════════════════════════════════════════════════
// Helpers tested incidentally
// ════════════════════════════════════════════════════════════════════════════

describe('apiHeaders and jsonError', () => {
  it('apiHeaders sets Cache-Control, X-Content-Type-Options, Content-Type', () => {
    const h = apiHeaders()
    expect(h.get('Cache-Control')).toBe('no-store')
    expect(h.get('X-Content-Type-Options')).toBe('nosniff')
    expect(h.get('Content-Type')).toBe('application/json')
  })

  it('jsonError returns correct status and body', async () => {
    const r = jsonError(401, 'unauthorized')
    expect(r.status).toBe(401)
    expect(await r.json()).toEqual({ error: 'unauthorized' })
  })

  it('response from guard has no-store and nosniff headers', async () => {
    const env = makeEnv({ APP_USER: undefined })
    const res = await guard(mkReq('GET', '/api/runs'), env)
    expect(res?.headers.get('Cache-Control')).toBe('no-store')
    expect(res?.headers.get('X-Content-Type-Options')).toBe('nosniff')
  })
})

// ════════════════════════════════════════════════════════════════════════════
// D1 failure counter edge cases
// ════════════════════════════════════════════════════════════════════════════

describe('D1 failure counter edge cases', () => {
  it('D1 error on increment after wrong credentials → 503', async () => {
    const { db } = testDb(MIGRATION)
    const fakeDb = {
      ...db,
      prepare: (sql: string) => {
        if (sql.includes('INSERT INTO login_failures')) {
          return { bind: () => ({ bind: () => { throw new Error('already bound') }, run: async () => { throw new Error('D1_ERROR: simulated') }, first: async () => null, all: async () => ({ results: [] }) }) }
        }
        return db.prepare(sql)
      },
      batch: db.batch.bind(db),
    }
    const res = await handleAuth(loginReq({ username: 'wrong', password: 'wrongpass' }), makeEnv({ DB: fakeDb as typeof db }))
    expect(res?.status).toBe(503)
  })

  it('wrong credentials with count < 20 increments counter', async () => {
    const { db, sqlite } = testDb(MIGRATION)
    const win = Math.floor(Date.now() / 1000 / 900)
    await handleAuth(loginReq({ username: 'wrong', password: 'wrongpass' }), makeEnv({ DB: db }))
    const row = sqlite.prepare('SELECT count FROM login_failures WHERE window = ?').get(win) as { count: number } | undefined
    expect(row?.count).toBe(1)
  })

  it('successful login does not reset failure counter', async () => {
    const { db, sqlite } = testDb(MIGRATION)
    const win = Math.floor(Date.now() / 1000 / 900)
    sqlite.prepare('INSERT INTO login_failures (window, count) VALUES (?, 5)').run(win)
    const res = await handleAuth(loginReq({ username: V_USER, password: V_PW }), makeEnv({ DB: db }))
    expect(res?.status).toBe(204)
    expect((sqlite.prepare('SELECT count FROM login_failures WHERE window = ?').get(win) as { count: number }).count).toBe(5)
  })
})
