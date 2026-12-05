/** Public contract — keep these names/signatures stable for worker/index.ts and worker/runs.ts. */
import type { Env } from './env.ts'
import { configProblem } from './config.ts'
import { createSession, sessionSetCookie, sessionClearCookie, verifySession, sha256, timingSafeEq } from './session.ts'
import { ipKey } from './ip.ts'
import { ensureSchema } from './schema.ts'
export { ipKey }
export { configProblem } from './config.ts'

/** Cache-Control: no-store, X-Content-Type-Options: nosniff, Content-Type: application/json. */
export function apiHeaders(extra?: HeadersInit): Headers {
  const h = new Headers(extra)
  h.set('Cache-Control', 'no-store')
  h.set('X-Content-Type-Options', 'nosniff')
  if (!h.has('Content-Type')) h.set('Content-Type', 'application/json')
  return h
}

/** `{"error": code}` with apiHeaders. */
export function jsonError(status: number, code: string): Response {
  return new Response(JSON.stringify({ error: code }), { status, headers: apiHeaders() })
}

const MUTATING = new Set(['POST', 'PUT', 'DELETE', 'PATCH'])

function isAuth(m: string, p: string): boolean {
  return (m === 'POST' && (p === '/api/login' || p === '/api/logout')) || (m === 'GET' && p === '/api/me')
}

function originOk(req: Request): boolean {
  const o = req.headers.get('Origin')
  if (!o || o === 'null') return false
  try { return new URL(o).origin === new URL(req.url).origin } catch { return false }
}

/** Shared guard: config 503 → path 401/400 → session 401 → Origin 403 → rate limits 429/503. Returns null to continue. */
export async function guard(request: Request, env: Env, now = Date.now()): Promise<Response | null> {
  const url = new URL(request.url)
  const cfg = configProblem(env, url.hostname)
  if (cfg) return jsonError(503, cfg)
  const path = url.pathname
  if ((path.length > 1 && path.endsWith('/')) || path.split('/').includes('..')) {
    const authed = await verifySession(env, request, now)
    return jsonError(authed ? 400 : 401, 'bad_path')
  }
  if (!isAuth(request.method, path) && !await verifySession(env, request, now))
    return jsonError(401, 'unauthorized')
  if (MUTATING.has(request.method) && !originOk(request)) return jsonError(403, 'forbidden')
  if (!isAuth(request.method, path)) {
    try {
      const [a, b] = await Promise.all([
        env.API_IP_LIMIT.limit({ key: ipKey(request) }),
        env.API_GLOBAL_LIMIT.limit({ key: 'api' }),
      ])
      if (!a.success || !b.success) return jsonError(429, 'rate_limited')
    } catch { return jsonError(503, 'rate_limit_error') }
  }
  return null
}

/** Handle POST /api/login, POST /api/logout, GET /api/me. Returns null when path is not an auth route. */
export async function handleAuth(request: Request, env: Env, now = Date.now()): Promise<Response | null> {
  const { pathname: p } = new URL(request.url)
  if (request.method === 'GET' && p === '/api/me')
    return await verifySession(env, request, now)
      ? new Response(null, { status: 204, headers: apiHeaders() })
      : jsonError(401, 'unauthorized')
  if (request.method === 'POST' && p === '/api/logout') {
    const h = apiHeaders(); h.set('Set-Cookie', sessionClearCookie(env))
    return new Response(null, { status: 204, headers: h })
  }
  if (request.method === 'POST' && p === '/api/login') return login(request, env, now)
  return null
}

/** Read and size-cap a login body. Rejects missing, non-integer, or oversized Content-Length (W8). */
async function readLoginBody(req: Request, max: number): Promise<ArrayBuffer | Response> {
  const cl = req.headers.get('Content-Length')
  if (cl === null || !/^\d+$/.test(cl) || parseInt(cl, 10) > max) return jsonError(401, 'unauthorized')
  if (!req.body) return jsonError(401, 'unauthorized')
  const reader = req.body.getReader(); const parts: Uint8Array[] = []; let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if ((total += value.length) > max) { reader.cancel().catch(() => {}); return jsonError(401, 'unauthorized') }
    parts.push(value)
  }
  const out = new Uint8Array(total); let off = 0
  for (const p of parts) { out.set(p, off); off += p.length }
  return out.buffer as ArrayBuffer
}

async function login(req: Request, env: Env, now: number): Promise<Response> {
  // S41: exact Content-Type check before consuming resources
  const ct = (req.headers.get('Content-Type') ?? '').split(';')[0]!.trim().toLowerCase()
  if (ct !== 'application/json') return jsonError(401, 'unauthorized')
  // S39: rate limits before the D1 failure-window read
  try {
    const [ir, gr] = await Promise.all([
      env.LOGIN_IP_LIMIT.limit({ key: ipKey(req) }),
      env.LOGIN_GLOBAL_LIMIT.limit({ key: 'login' }),
    ])
    if (!ir.success || !gr.success) return jsonError(429, 'rate_limited')
  } catch { return jsonError(503, 'rate_limit_error') }
  // W8: reject missing/invalid/oversized Content-Length; counting reader as secondary cap
  const bodyOrErr = await readLoginBody(req, 1024)
  if (bodyOrErr instanceof Response) return bodyOrErr
  let username: unknown, password: unknown
  try {
    const p = JSON.parse(new TextDecoder().decode(bodyOrErr)) as Record<string, unknown>
    username = p['username']; password = p['password']
  } catch { return jsonError(401, 'unauthorized') }
  if (typeof username !== 'string' || typeof password !== 'string' ||
      !username || !password || username.length > 256 || password.length > 256)
    return jsonError(401, 'unauthorized')
  const win = Math.floor(now / 1000 / 900); let failCount: number
  try {
    await ensureSchema(env.DB) // first D1 use on this path: after rate limits and body checks
    failCount = (await env.DB.prepare('SELECT count FROM login_failures WHERE window = ?')
      .bind(win).first<{ count: number }>())?.count ?? 0
  } catch { return jsonError(503, 'db_error') }
  if (failCount >= 20) return jsonError(429, 'too_many_failures')
  const [ud, uc, pd, pc] = await Promise.all([sha256(username), sha256(env.APP_USER!), sha256(password), sha256(env.APP_PASSWORD!)])
  // S45: always run both compares — no short-circuit
  const userOk = timingSafeEq(ud, uc); const pwOk = timingSafeEq(pd, pc)
  if (!userOk || !pwOk) {
    try {
      await env.DB.prepare(
        'INSERT INTO login_failures (window, count) VALUES (?, 1) ' +
        'ON CONFLICT (window) DO UPDATE SET count = count + 1 WHERE count < 20',
      ).bind(win).run()
    } catch { return jsonError(503, 'db_error') }
    return jsonError(401, 'unauthorized')
  }
  const val = await createSession(env, now)
  const h = apiHeaders(); h.set('Set-Cookie', sessionSetCookie(env, val))
  return new Response(null, { status: 204, headers: h })
}
