import { readFileSync } from 'node:fs'
import { testDb } from './testDb.ts'
import { createSession } from './session.ts'
import type { Env, RateLimit } from './env.ts'

export const MIGRATION = readFileSync(
  new URL('./migrations/0001_init.sql', import.meta.url),
  'utf8',
)

export const V_USER = 'testuser'
export const V_PW   = 'TestPassword1234!!'
export const V_SEC  = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ123456ab'

export function okRL(): RateLimit { return { limit: async () => ({ success: true }) } }

export function makeEnv(overrides: Partial<Env> = {}): Env {
  const { db } = testDb(MIGRATION)
  return {
    DB: db,
    ASSETS: { fetch: async () => new Response('') },
    APP_USER: V_USER,
    APP_PASSWORD: V_PW,
    SESSION_SECRET: V_SEC,
    LOGIN_IP_LIMIT: okRL(),
    LOGIN_GLOBAL_LIMIT: okRL(),
    API_IP_LIMIT: okRL(),
    API_GLOBAL_LIMIT: okRL(),
    ...overrides,
  }
}

/** Returns a Cookie header value for a valid session. */
export async function makeCookie(env?: Env, now = Date.now()): Promise<string> {
  const e = env ?? makeEnv()
  const val = await createSession(e, now)
  return `__Host-session=${val}`
}

/** Build a test Request to the Worker, adding Origin on mutating methods. */
export function mkReq(method: string, path: string, opts: { cookie?: string; body?: BodyInit | null; ct?: string } = {}): Request {
  const h: Record<string, string> = {}
  if (opts.cookie) h['Cookie'] = opts.cookie
  if (opts.ct) h['Content-Type'] = opts.ct
  if (!opts.ct && opts.body && method !== 'GET') h['Content-Type'] = 'application/json'
  if (method !== 'GET' && method !== 'HEAD') h['Origin'] = 'https://example.com'
  return new Request(`https://example.com${path}`, { method, headers: h, body: opts.body ?? null })
}

/** Minimal fake gzip buffer (magic bytes 1f 8b). */
export function fakeGzip(size = 100): ArrayBuffer {
  const ba = new Uint8Array(size); ba[0] = 0x1f; ba[1] = 0x8b; return ba.buffer
}
