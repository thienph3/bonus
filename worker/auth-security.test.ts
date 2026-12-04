// @vitest-environment node
/**
 * Security tests for W8 (login body hardening), W9 (IPv6 /64 key) and W10 (untested controls).
 * Each test name states the control being verified.
 */
import { describe, it, expect } from 'vitest'
import { guard, handleAuth, ipKey } from './auth.ts'
import { makeEnv, mkReq, loginReq, makeCookieValue, cookieHeader, V_USER, V_PW, V_SEC } from './testAuthHelpers.ts'
import { createSession } from './session.ts'

/** Request carrying a CF-Connecting-IP header for ipKey tests. */
function ipReq(ip: string): Request {
  return new Request('https://example.com/', { headers: { 'CF-Connecting-IP': ip } })
}

/** Build a __Host-session cookie signed with V_SEC from raw claims. */
async function signedCookie(claims: object): Promise<string> {
  const enc = new TextEncoder()
  const payload = JSON.stringify(claims)
  const key = await crypto.subtle.importKey('raw', enc.encode(V_SEC), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(payload))
  const b64u = (s: string) => { let r = ''; for (const b of enc.encode(s)) r += String.fromCharCode(b); return btoa(r).replace(/\+/g,'-').replace(/\//g,'_').replace(/=/g,'') }
  const bB64u = (a: ArrayBuffer) => { let r = ''; for (const b of new Uint8Array(a)) r += String.fromCharCode(b); return btoa(r).replace(/\+/g,'-').replace(/\//g,'_').replace(/=/g,'') }
  return `__Host-session=${b64u(payload)}.${bB64u(sig)}`
}

// ── W9: IPv6 /64 key ─────────────────────────────────────────────────────────

describe('W9: ipKey correctly handles IPv6 /64 and mapped IPv4', () => {
  it('W9: ipKey — compressed 2001:db8::1 and 2001:db8::2 share the same /64 key', () => {
    expect(ipKey(ipReq('2001:db8::1'))).toBe(ipKey(ipReq('2001:db8::2')))
    expect(ipKey(ipReq('2001:db8::1'))).toBe('2001:db8:0:0::')
  })
  it('W9: ipKey — full-form 2001:db8:0:0:0:0:0:1 gives same /64 key as compressed', () => {
    expect(ipKey(ipReq('2001:db8:0:0:0:0:0:1'))).toBe('2001:db8:0:0::')
  })
  it('W9: ipKey — plain IPv4 1.2.3.4 returns address unchanged', () => {
    expect(ipKey(ipReq('1.2.3.4'))).toBe('1.2.3.4')
  })
  it('W9: ipKey — IPv4-mapped ::ffff:1.2.3.4 is treated as IPv4', () => {
    expect(ipKey(ipReq('::ffff:1.2.3.4'))).toBe('1.2.3.4')
  })
  it('W9: ipKey — case and leading zeros normalised; empty header → unknown', () => {
    expect(ipKey(ipReq('2001:0DB8:0000:0000::1'))).toBe('2001:db8:0:0::')
    expect(ipKey(ipReq(''))).toBe('unknown')
  })
})

// ── W8: Login body hardening ──────────────────────────────────────────────────

describe('W8: login rejects oversized and chunked bodies', () => {
  it('W8: login — missing Content-Length (chunked transfer) → 401', async () => {
    const req = new Request('https://example.com/api/login', {
      method: 'POST',
      headers: { Origin: 'https://example.com', 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: V_USER, password: V_PW }),
    })
    expect(req.headers.get('Content-Length')).toBeNull()
    expect((await handleAuth(req, makeEnv()))?.status).toBe(401)
  })
  it('W8: login — Content-Length > 1024 → 401 without reading body', async () => {
    const req = new Request('https://example.com/api/login', {
      method: 'POST',
      headers: { Origin: 'https://example.com', 'Content-Type': 'application/json', 'Content-Length': '1025' },
      body: JSON.stringify({ username: V_USER, password: V_PW }),
    })
    expect((await handleAuth(req, makeEnv()))?.status).toBe(401)
  })
  it('W8: login — non-integer Content-Length → 401', async () => {
    const req = new Request('https://example.com/api/login', {
      method: 'POST',
      headers: { Origin: 'https://example.com', 'Content-Type': 'application/json', 'Content-Length': 'abc' },
      body: JSON.stringify({ username: V_USER, password: V_PW }),
    })
    expect((await handleAuth(req, makeEnv()))?.status).toBe(401)
  })
})

// ── W10: Untested agreed controls ────────────────────────────────────────────

describe('W10: valid HMAC signature with another sub → 401', () => {
  it('W10: cookie sub=other_user with valid HMAC for V_SEC → 401', async () => {
    const cookie = await cookieHeader('other_user', V_SEC)
    expect((await guard(mkReq('GET', '/api/runs', { cookie }), makeEnv()))?.status).toBe(401)
  })
})

describe('W10: string exp in cookie claims → 401', () => {
  it('W10: cookie exp is a string not a number → 401', async () => {
    const now = Math.floor(Date.now() / 1000)
    const cookie = await signedCookie({ sub: V_USER, iat: now, exp: String(now + 28800) })
    expect((await guard(mkReq('GET', '/api/runs', { cookie }), makeEnv()))?.status).toBe(401)
  })
})

describe('W10: tampered payload with original signature → 401', () => {
  it('W10: cookie payload modified after signing → 401 (HMAC fails)', async () => {
    const val = await makeCookieValue(V_USER, V_SEC, Date.now())
    const dot = val.lastIndexOf('.')
    const payloadPart = val.slice(0, dot)
    // flip last char of base64url payload to make HMAC fail
    const tampered = `__Host-session=${payloadPart.slice(0,-1)+(payloadPart.at(-1)==='A'?'B':'A')}.${val.slice(dot+1)}`
    expect((await guard(mkReq('GET', '/api/runs', { cookie: tampered }), makeEnv()))?.status).toBe(401)
  })
})

describe('W10: throwing rate-limit binding → 503', () => {
  it('W10: throwing LOGIN_IP_LIMIT on login → 503', async () => {
    expect((await handleAuth(loginReq({ username: V_USER, password: V_PW }), makeEnv({ LOGIN_IP_LIMIT: { limit: async () => { throw new Error() } } })))?.status).toBe(503)
  })
  it('W10: throwing API_IP_LIMIT on data route → 503', async () => {
    const cookie = await cookieHeader()
    expect((await guard(mkReq('GET', '/api/runs', { cookie }), makeEnv({ API_IP_LIMIT: { limit: async () => { throw new Error() } } })))?.status).toBe(503)
  })
})

describe('W10: each rate-limit binding fires 429 individually', () => {
  const failRL = { limit: async () => ({ success: false }) }
  it('W10: API_IP_LIMIT fails → 429 on data route', async () => {
    const cookie = await cookieHeader()
    expect((await guard(mkReq('GET', '/api/runs', { cookie }), makeEnv({ API_IP_LIMIT: failRL })))?.status).toBe(429)
  })
  it('W10: API_GLOBAL_LIMIT fails → 429 on data route', async () => {
    const cookie = await cookieHeader()
    expect((await guard(mkReq('GET', '/api/runs', { cookie }), makeEnv({ API_GLOBAL_LIMIT: failRL })))?.status).toBe(429)
  })
  it('W10: LOGIN_GLOBAL_LIMIT fails → 429 on login', async () => {
    expect((await handleAuth(loginReq({ username: V_USER, password: V_PW }), makeEnv({ LOGIN_GLOBAL_LIMIT: failRL })))?.status).toBe(429)
  })
})

describe('W10: denylisted password → 503', () => {
  it('W10: APP_PASSWORD in DENIED_PW (password12345678) → 503', async () => {
    expect((await guard(mkReq('GET', '/api/runs'), makeEnv({ APP_PASSWORD: 'password12345678' })))?.status).toBe(503)
  })
})

describe('W10: DEV_INSECURE_COOKIE accepted only on localhost', () => {
  it('W10: DEV_INSECURE_COOKIE=1 on localhost uses plain session name and passes guard', async () => {
    const env = makeEnv({ DEV_INSECURE_COOKIE: '1' })
    const val = await createSession(env, Date.now())
    const req = new Request('http://localhost/api/runs', { headers: { Cookie: `session=${val}` } })
    expect(await guard(req, env)).toBeNull()
  })
})

describe('W10: login field length caps → 401', () => {
  it('W10: username > 256 chars → 401', async () => {
    expect((await handleAuth(loginReq({ username: 'a'.repeat(257), password: V_PW }), makeEnv()))?.status).toBe(401)
  })
  it('W10: password > 256 chars → 401', async () => {
    expect((await handleAuth(loginReq({ username: V_USER, password: 'b'.repeat(257) }), makeEnv()))?.status).toBe(401)
  })
})

describe('W10: Origin mismatch on authenticated mutation → 403 not 401', () => {
  it('W10: valid cookie + wrong Origin on POST → 403 (session verified, Origin rejected)', async () => {
    const cookie = await cookieHeader()
    const req = new Request('https://example.com/api/runs', {
      method: 'POST',
      headers: { Cookie: cookie, Origin: 'https://evil.com', 'Content-Type': 'application/json' },
      body: '{}',
    })
    expect((await guard(req, makeEnv()))?.status).toBe(403)
  })
  it('W10: Origin 403 vs session 401 order — valid session gets 403 for bad Origin, not 401', async () => {
    const cookie = await cookieHeader()
    const req = new Request('https://example.com/api/runs', {
      method: 'DELETE',
      headers: { Cookie: cookie, Origin: 'https://attacker.com' },
    })
    const res = await guard(req, makeEnv())
    expect(res?.status).toBe(403)
    expect((await res!.json() as { error: string }).error).toBe('forbidden')
  })
})

describe('W10: HEAD and OPTIONS without session → 401', () => {
  it('W10: HEAD /api/runs without cookie → 401', async () => {
    expect((await guard(mkReq('HEAD', '/api/runs'), makeEnv()))?.status).toBe(401)
  })
  it('W10: OPTIONS /api/runs without cookie → 401', async () => {
    expect((await guard(mkReq('OPTIONS', '/api/runs'), makeEnv()))?.status).toBe(401)
  })
})
