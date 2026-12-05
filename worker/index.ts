import type { Env } from './env.ts'
import { guard, handleAuth, jsonError } from './auth.ts'
import { list, create, get, del, deleteAll, putChunk, complete, getChunk } from './runs.ts'
import { ensureSchema } from './schema.ts'

/** Finds the data-route handler without running it, so the schema can be ensured first. */
function route(req: Request, env: Env, method: string, path: string): (() => Promise<Response>) | null {
  // exact /api/runs
  if (path === '/api/runs') {
    if (method === 'GET') return () => list(req, env)
    if (method === 'POST') return () => create(req, env)
    if (method === 'DELETE') return () => deleteAll(req, env)
    return null
  }
  const parts = path.split('/')  // ['', 'api', 'runs', id, ...]
  if (parts[1] !== 'api' || parts[2] !== 'runs' || !parts[3]) return null
  const id = parts[3]!
  // /api/runs/:id
  if (parts.length === 4) {
    if (method === 'GET') return () => get(req, env, id)
    if (method === 'DELETE') return () => del(req, env, id)
    return null
  }
  // /api/runs/:id/complete
  if (parts.length === 5 && parts[4] === 'complete' && method === 'POST')
    return () => complete(req, env, id)
  // /api/runs/:id/chunks/:kind/:seq
  if (parts.length === 7 && parts[4] === 'chunks') {
    const kind = parts[5]!, seq = parts[6]!
    if (method === 'PUT') return () => putChunk(req, env, { id, kind, seq })
    if (method === 'GET') return () => getChunk(req, env, { id, kind, seq })
  }
  return null
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      const { pathname } = new URL(request.url)
      // With run_worker_first=['/api/*'] only /api/* reaches the Worker in production.
      // The ASSETS fallback handles local-dev non-API requests.
      if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(request)

      const guardRes = await guard(request, env)
      if (guardRes) return guardRes

      // login / logout / me: login bootstraps the schema itself after its rate limits; logout and me never use D1.
      const authRes = await handleAuth(request, env)
      if (authRes) return authRes

      // Data routes: the guard has already required a valid session, Origin and the API rate limits.
      const handler = route(request, env, request.method, pathname)
      if (!handler) return jsonError(404, 'not_found')
      try { await ensureSchema(env.DB) } catch { return jsonError(503, 'db_error') }
      return await handler()
    } catch {
      console.error('api: error')
      return jsonError(500, 'unavailable')
    }
  },
}
