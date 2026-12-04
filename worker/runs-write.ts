/** create, complete, del, deleteAll — write handlers for runs. */
import type { Env } from './env.ts'
import { jsonError } from './auth.ts'
import {
  MAX_JSON_BYTES, MAX_NAME_LEN, MAX_RUNS, MAX_UPLOADING,
  validUuid, validPeriod, validSummary,
} from './limits.ts'
import { noContent, created, readJson } from './runs-util.ts'

type SeqStats = { kind: string; cnt: number; minSeq: number; maxSeq: number }

function seqsValid(stats: SeqStats[], kind: string, expected: number): boolean {
  const s = stats.find((r) => r.kind === kind)
  if (expected === 0) return !s || s.cnt === 0
  if (!s) return false
  return s.cnt === expected && s.minSeq === 0 && s.maxSeq === expected - 1
}

export async function create(req: Request, env: Env): Promise<Response> {
  const body = await readJson(req, MAX_JSON_BYTES)
  if (body instanceof Response) return body
  const name = typeof body['name'] === 'string' ? body['name'] : ''
  const period = typeof body['period'] === 'string' ? body['period'] : ''
  if (!name || name.length > MAX_NAME_LEN || !validPeriod(period)) return jsonError(400, 'bad_input')
  const now = Date.now()
  const staleMs = now - 3_600_000
  // Clean stale uploads BEFORE counting (single user, best-effort)
  await env.DB.batch([
    env.DB.prepare('DELETE FROM run_chunks WHERE run_id IN (SELECT id FROM runs WHERE status=? AND created_at<?)').bind('uploading', staleMs),
    env.DB.prepare('DELETE FROM runs WHERE status=? AND created_at<?').bind('uploading', staleMs),
  ])
  const countRow = await env.DB.prepare("SELECT COUNT(*)AS n FROM runs WHERE status='complete'").first<{ n: number }>()
  if ((countRow?.n ?? 0) >= MAX_RUNS) return jsonError(409, 'too_many_runs')
  const upRow = await env.DB.prepare("SELECT COUNT(*)AS n FROM runs WHERE status='uploading'").first<{ n: number }>()
  if ((upRow?.n ?? 0) >= MAX_UPLOADING) return jsonError(409, 'too_many_uploading')
  const id = crypto.randomUUID()
  await env.DB.prepare('INSERT INTO runs(id,name,period,status,created_at) VALUES(?,?,?,?,?)')
    .bind(id, name, period, 'uploading', now).run()
  return created({ id })
}

export async function del(_req: Request, env: Env, id: string): Promise<Response> {
  if (!validUuid(id)) return jsonError(400, 'bad_id')
  const res = await env.DB.batch([
    env.DB.prepare('DELETE FROM run_chunks WHERE run_id=?').bind(id),
    env.DB.prepare('DELETE FROM runs WHERE id=?').bind(id),
  ]) as Array<{ meta: { changes: number } }>
  return res[1]!.meta.changes === 0 ? jsonError(404, 'not_found') : noContent()
}

export async function deleteAll(_req: Request, env: Env): Promise<Response> {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM run_chunks'),
    env.DB.prepare('DELETE FROM runs'),
  ])
  return noContent()
}

export async function complete(req: Request, env: Env, id: string): Promise<Response> {
  if (!validUuid(id)) return jsonError(400, 'bad_id')
  const body = await readJson(req, MAX_JSON_BYTES)
  if (body instanceof Response) return body
  if (!validSummary(body['summary'])) return jsonError(400, 'bad_summary')
  const ch = body['chunks']
  if (!ch || typeof ch !== 'object' || Array.isArray(ch)) return jsonError(400, 'bad_chunks')
  const chunks = ch as Record<string, unknown>
  const resN = chunks['results'], matN = chunks['matching'], metN = chunks['meta']
  if (!Number.isInteger(resN) || (resN as number) < 0 || !Number.isInteger(matN) || (matN as number) < 0 || metN !== 1)
    return jsonError(400, 'bad_chunks')
  const run = await env.DB.prepare('SELECT status FROM runs WHERE id=?').bind(id).first<{ status: string }>()
  if (!run) return jsonError(404, 'not_found')
  if (run.status !== 'uploading') return jsonError(409, 'not_uploading')
  const { results: stats } = await env.DB.prepare(
    'SELECT kind,COUNT(*)AS cnt,MIN(seq)AS minSeq,MAX(seq)AS maxSeq FROM run_chunks WHERE run_id=? GROUP BY kind',
  ).bind(id).all<SeqStats>()
  if (!seqsValid(stats, 'results', resN as number)) return jsonError(409, 'seq_mismatch')
  if (!seqsValid(stats, 'matching', matN as number)) return jsonError(409, 'seq_mismatch')
  if (!seqsValid(stats, 'meta', 1)) return jsonError(409, 'seq_mismatch')
  const upd = await env.DB.prepare('UPDATE runs SET status=?,summary=? WHERE id=? AND status=?')
    .bind('complete', JSON.stringify(body['summary']), id, 'uploading').run()
  if (upd.meta.changes === 0) return jsonError(409, 'not_uploading')
  return noContent()
}
