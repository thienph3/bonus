/** list and get handlers — read-only queries against the runs tables. */
import type { Env } from './env.ts'
import { jsonError } from './auth.ts'
import { validUuid } from './limits.ts'
import { ok, parseRun, RUN_SQL_COLS, type RunExt } from './runs-util.ts'

const LIST_SQL =
  `SELECT ${RUN_SQL_COLS} FROM runs r WHERE r.status='complete' ORDER BY r.created_at DESC`

export async function list(_req: Request, env: Env): Promise<Response> {
  const { results } = await env.DB.prepare(LIST_SQL).all<RunExt>()
  return ok(results.map(parseRun))
}

const GET_SQL =
  `SELECT ${RUN_SQL_COLS} FROM runs r WHERE r.id=? AND r.status='complete'`

export async function get(_req: Request, env: Env, id: string): Promise<Response> {
  if (!validUuid(id)) return jsonError(400, 'bad_id')
  const row = await env.DB.prepare(GET_SQL).bind(id).first<RunExt>()
  return row ? ok(parseRun(row)) : jsonError(404, 'not_found')
}
