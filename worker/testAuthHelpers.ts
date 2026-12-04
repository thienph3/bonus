/** Shared setup for the auth test suite (auth-config, auth-session, auth-login, auth-routing). */
import { readFileSync } from 'node:fs'
import { testDb } from './testDb.ts'
import type { Env, RateLimit } from './env.ts'

export const MIGRATION = readFileSync(
  new URL('./migrations/0001_init.sql', import.meta.url), 'utf8',
)

// ── fake secrets (valid — pass config rules) ─────────────────────────────────
export const V_USER = 'testuser'
export const V_PW   = 'TestPassword1234!!'   // 18 chars, lower+upper+digit+symbol
export const V_SEC  = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ123456ab'  // 34 chars, ≥ 12 distinct

/** A second valid secret (≠ V_SEC) used for wrong-key tests. */
export const ALT_SEC = 'zyxwvutsrqponmlkjihgfedcba987654AB'  // 34 chars, ≥ 12 distinct

export function okRL(): RateLimit    { return { limit: async () => ({ success: true }) } }
export function failRL(): RateLimit  { return { limit: async () => ({ success: false }) } }
export function throwRL(): RateLimit { return { limit: async () => { throw new Error('rl_error') } } }

export function makeEnv(overrides: Partial<Env> = {}): Env {
  const { db } = testDb(MIGRATION)
  return {
    DB: db,
    ASSETS: { fetch: async () => new Response('') },
    APP_USER: V_USER, APP_PASSWORD: V_PW, SESSION_SECRET: V_SEC,
    LOGIN_IP_LIMIT: okRL(), LOGIN_GLOBAL_LIMIT: okRL(),
    API_IP_LIMIT: okRL(), API_GLOBAL_LIMIT: okRL(),
    ...overrides,
  }
}

export function mkReq(method: string, path: string, opts: RequestInit & { cookie?: string } = {}): Request {
  const { cookie, headers: extraHeaders, ...rest } = opts
  const headers: Record<string, string> = { ...(extraHeaders as Record<string, string> ?? {}) }
  if (cookie) headers['Cookie'] = cookie
  return new Request(`https://example.com${path}`, { method, headers, ...rest })
}

export function loginReq(body: unknown, extraHeaders: Record<string, string> = {}): Request {
  const bodyStr = JSON.stringify(body)
  const cl = new TextEncoder().encode(bodyStr).byteLength.toString()
  return mkReq('POST', '/api/login', {
    headers: { Origin: 'https://example.com', 'Content-Type': 'application/json', 'Content-Length': cl, ...extraHeaders },
    body: bodyStr,
  })
}

export async function makeCookieValue(user: string, secret: string, now: number): Promise<string> {
  const payload = JSON.stringify({ sub: user, iat: Math.floor(now / 1000), exp: Math.floor(now / 1000) + 28800 })
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(payload))
  const b64u = (s: string) => { let r = ''; for (const c of enc.encode(s)) r += String.fromCharCode(c); return btoa(r).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '') }
  const bufB64u = (buf: ArrayBuffer) => { let r = ''; for (const b of new Uint8Array(buf)) r += String.fromCharCode(b); return btoa(r).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '') }
  return `${b64u(payload)}.${bufB64u(sig)}`
}

export async function cookieHeader(user = V_USER, secret = V_SEC, now = Date.now()): Promise<string> {
  return `__Host-session=${await makeCookieValue(user, secret, now)}`
}
