// @vitest-environment node
import { describe, it, expect } from 'vitest'
import type { RateLimit } from './env.ts'
import { configProblem, guard } from './auth.ts'
import { makeEnv, mkReq, V_PW } from './testAuthHelpers.ts'

// ════════════════════════════════════════════════════════════════════════════
// T-140..T-148  Config rules
// ════════════════════════════════════════════════════════════════════════════

describe('config rules', () => {
  it('T-140 missing APP_USER → configProblem non-null; guard POST /api/login → 503', async () => {
    const env = makeEnv({ APP_USER: undefined })
    const res = await guard(mkReq('POST', '/api/login'), env)
    expect(res?.status).toBe(503)
    expect(configProblem(env, 'example.com')).toBeTruthy()
  })

  it('T-141 APP_USER = placeholder → 503', async () => {
    const env = makeEnv({ APP_USER: 'change-me' })
    const res = await guard(mkReq('POST', '/api/login'), env)
    expect(res?.status).toBe(503)
  })

  it('T-141b APP_PASSWORD = placeholder → cfg:pw and 503', async () => {
    const env = makeEnv({ APP_PASSWORD: 'change-me' })
    expect(configProblem(env, 'example.com')).toBe('cfg:pw')
    expect((await guard(mkReq('POST', '/api/login'), env))?.status).toBe(503)
  })

  it('T-141c SESSION_SECRET = placeholder → cfg:secret and 503', async () => {
    const env = makeEnv({ SESSION_SECRET: 'change-me' })
    expect(configProblem(env, 'example.com')).toBe('cfg:secret')
    expect((await guard(mkReq('GET', '/api/runs'), env))?.status).toBe(503)
  })

  it('T-147b DEV_INSECURE_COOKIE=1 accepted on localhost and 127.0.0.1', () => {
    const env = makeEnv({ DEV_INSECURE_COOKIE: '1' })
    expect(configProblem(env, 'localhost')).toBeNull()
    expect(configProblem(env, '127.0.0.1')).toBeNull()
  })

  it('T-142 APP_PASSWORD < 16 chars → 503', async () => {
    const env = makeEnv({ APP_PASSWORD: 'Short1!' })
    const res = await guard(mkReq('GET', '/api/runs'), env)
    expect(res?.status).toBe(503)
  })

  it('T-143 APP_PASSWORD only one class (all lower) → 503', async () => {
    const env = makeEnv({ APP_PASSWORD: 'abcdefghijklmnop' })
    const res = await guard(mkReq('GET', '/api/runs'), env)
    expect(res?.status).toBe(503)
  })

  it('T-144 SESSION_SECRET < 32 chars → 503', async () => {
    const env = makeEnv({ SESSION_SECRET: 'short_secret_123' })
    const res = await guard(mkReq('GET', '/api/runs'), env)
    expect(res?.status).toBe(503)
  })

  it('T-145 SESSION_SECRET = 32 × same letter (< 12 distinct) → 503', async () => {
    const env = makeEnv({ SESSION_SECRET: 'a'.repeat(32) })
    const res = await guard(mkReq('GET', '/api/runs'), env)
    expect(res?.status).toBe(503)
  })

  it('T-146 SESSION_SECRET = APP_PASSWORD → 503', async () => {
    const env = makeEnv({ SESSION_SECRET: V_PW, APP_PASSWORD: V_PW })
    const res = await guard(mkReq('GET', '/api/runs'), env)
    expect(res?.status).toBe(503)
  })

  it('T-147 DEV_INSECURE_COOKIE=1 on non-localhost host → 503', async () => {
    const env = makeEnv({ DEV_INSECURE_COOKIE: '1' })
    const res = await guard(mkReq('GET', '/api/runs'), env)
    expect(res?.status).toBe(503)
  })

  it('T-148 missing LOGIN_IP_LIMIT → configProblem non-null; guard POST /api/login → 503', async () => {
    const env = makeEnv({ LOGIN_IP_LIMIT: undefined as unknown as RateLimit })
    const res = await guard(mkReq('POST', '/api/login'), env)
    expect(res?.status).toBe(503)
  })
})
