import type { Env } from './env.ts'

const MAX_AGE = 28800 // 8 hours in seconds

// ── base64url helpers ────────────────────────────────────────────────────────

function strToB64u(s: string): string {
  const bytes = new TextEncoder().encode(s)
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')
}

function b64uToStr(s: string): string {
  const pad = (4 - (s.length % 4)) % 4
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(pad)
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new TextDecoder().decode(bytes)
}

function bufToB64u(buf: ArrayBuffer): string {
  let bin = ''
  for (const b of new Uint8Array(buf)) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')
}

function b64uToBuf(s: string): ArrayBuffer {
  const pad = (4 - (s.length % 4)) % 4
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(pad)
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return bytes.buffer
}

// ── crypto helpers ───────────────────────────────────────────────────────────

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'],
  )
}

/** SHA-256 digest of a UTF-8 string. */
export async function sha256(s: string): Promise<ArrayBuffer> {
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
}

/**
 * Constant-time comparison of two equal-length ArrayBuffers.
 * Uses `crypto.subtle.timingSafeEqual` on Cloudflare Workers; falls back to a
 * constant-loop XOR accumulator for the Node.js test environment.
 */
export function timingSafeEq(a: ArrayBuffer, b: ArrayBuffer): boolean {
  if (a.byteLength !== b.byteLength) return false
  const tse = (crypto.subtle as unknown as Record<string, unknown>)[
    'timingSafeEqual'
  ] as ((a: ArrayBuffer, b: ArrayBuffer) => boolean) | undefined
  if (tse) return tse.call(crypto.subtle, a, b)
  const va = new Uint8Array(a), vb = new Uint8Array(b)
  let d = 0
  for (let i = 0; i < va.length; i++) d |= (va[i] ?? 0) ^ (vb[i] ?? 0)
  return d === 0
}

// ── cookie helpers ───────────────────────────────────────────────────────────

/** Returns `'session'` in dev-insecure mode, otherwise `'__Host-session'`. */
export function cookieName(env: Env): string {
  return env.DEV_INSECURE_COOKIE === '1' ? 'session' : '__Host-session'
}

function cookieStr(env: Env, val: string, age: number): string {
  const name = cookieName(env)
  const secure = env.DEV_INSECURE_COOKIE !== '1' ? '; Secure' : ''
  return `${name}=${val}${secure}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}`
}

// ── session creation / verification ─────────────────────────────────────────

/**
 * Create a signed session cookie value.
 * Value = base64url(JSON{sub,iat,exp}) + '.' + base64url(HMAC-SHA256(SESSION_SECRET, payload))
 */
export async function createSession(env: Env, now: number): Promise<string> {
  const payload = JSON.stringify({
    sub: env.APP_USER,
    iat: Math.floor(now / 1000),
    exp: Math.floor(now / 1000) + MAX_AGE,
  })
  const key = await hmacKey(env.SESSION_SECRET!)
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload))
  return `${strToB64u(payload)}.${bufToB64u(sig)}`
}

/** Set-Cookie header value that plants a new session. */
export function sessionSetCookie(env: Env, val: string): string {
  return cookieStr(env, val, MAX_AGE)
}

/** Set-Cookie header value that clears the session (Max-Age=0). */
export function sessionClearCookie(env: Env): string {
  return cookieStr(env, '', 0)
}

/**
 * Verify the session cookie on `req`.
 * Returns `true` iff the HMAC is valid and the claims are within bounds.
 * Verifies over the exact received payload string before JSON.parse.
 * Production never honours the plain `session` cookie.
 */
export async function verifySession(env: Env, req: Request, now: number): Promise<boolean> {
  const name = cookieName(env)
  const header = req.headers.get('Cookie') ?? ''
  const entry = header.split(';').map((c) => c.trim()).find((c) => c.startsWith(name + '='))
  if (!entry) return false

  const val = entry.slice(name.length + 1)
  const dot = val.lastIndexOf('.')
  if (dot < 0) return false

  let payload: string, sigBuf: ArrayBuffer
  try {
    payload = b64uToStr(val.slice(0, dot))
    sigBuf = b64uToBuf(val.slice(dot + 1))
  } catch { return false }

  const key = await hmacKey(env.SESSION_SECRET!)
  const valid = await crypto.subtle.verify('HMAC', key, sigBuf, new TextEncoder().encode(payload))
  if (!valid) return false

  let claims: { sub?: unknown; iat?: unknown; exp?: unknown }
  try { claims = JSON.parse(payload) } catch { return false }
  const { sub, iat, exp } = claims

  if (sub !== env.APP_USER) return false
  if (typeof exp !== 'number' || !isFinite(exp) || exp <= now / 1000) return false
  if (typeof iat !== 'number' || iat > now / 1000) return false
  return true
}
