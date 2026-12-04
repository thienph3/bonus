// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { testDb } from './testDb.ts'
import { handleAuth } from './auth.ts'
import { makeEnv, loginReq, failRL, V_USER, V_PW, MIGRATION } from './testAuthHelpers.ts'

// ════════════════════════════════════════════════════════════════════════════
// T-160..T-163  Login rate limit and D1 failed-login window
// ════════════════════════════════════════════════════════════════════════════

describe('login rate limits and D1 failure window', () => {
  it('T-160 LOGIN_IP_LIMIT fires → 429', async () => {
    const env = makeEnv({ LOGIN_IP_LIMIT: failRL() })
    const res = await handleAuth(loginReq({ username: V_USER, password: V_PW }), env)
    expect(res?.status).toBe(429)
  })

  it('T-161 D1 failure window count=20 → 429 without checking credentials', async () => {
    const { db, sqlite } = testDb(MIGRATION)
    const win = Math.floor(Date.now() / 1000 / 900)
    sqlite.prepare('INSERT INTO login_failures (window, count) VALUES (?, 20)').run(win)
    const res = await handleAuth(loginReq({ username: V_USER, password: V_PW }), makeEnv({ DB: db }))
    expect(res?.status).toBe(429)
  })

  it('T-162 failure counter stops incrementing at 20', async () => {
    const { db, sqlite } = testDb(MIGRATION)
    const win = Math.floor(Date.now() / 1000 / 900)
    sqlite.prepare('INSERT INTO login_failures (window, count) VALUES (?, 20)').run(win)
    await handleAuth(loginReq({ username: 'wrong', password: 'wrongpassword' }), makeEnv({ DB: db }))
    const row = sqlite.prepare('SELECT count FROM login_failures WHERE window = ?').get(win) as { count: number }
    expect(row.count).toBe(20)
  })

  it('T-163 D1 error on login_failures check → 503', async () => {
    const { db, state } = testDb(MIGRATION)
    state.fail = true
    const res = await handleAuth(loginReq({ username: V_USER, password: V_PW }), makeEnv({ DB: db }))
    expect(res?.status).toBe(503)
  })
})
