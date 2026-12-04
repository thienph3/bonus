/** putChunk and getChunk — binary chunk upload/download with streaming body cap. */
import type { Env } from './env.ts'
import { apiHeaders, jsonError } from './auth.ts'
import {
  MAX_CHUNK_BYTES, MAX_B64_BYTES, MAX_CHUNKS, MAX_RUN_BYTES, MAX_DB_BYTES,
  validUuid, validKind, validSeq,
} from './limits.ts'
import { noContent, bufToB64, b64ToBuf } from './runs-util.ts'

/**
 * Read a binary request body with a streaming cap.
 * Rejects with 413 if Content-Length > maxBytes (early) OR accumulated bytes > maxBytes (stream).
 */
async function readBinaryBody(req: Request, maxBytes: number): Promise<Uint8Array | Response> {
  const cl = req.headers.get('Content-Length')
  if (cl !== null) {
    const n = parseInt(cl, 10)
    if (!Number.isFinite(n) || n > maxBytes) return jsonError(413, 'too_large')
  }
  if (!req.body) return jsonError(400, 'no_body')
  const reader = req.body.getReader()
  const parts: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.length
    if (total > maxBytes) {
      reader.cancel().catch(() => { /* ignore */ })
      return jsonError(413, 'too_large')
    }
    parts.push(value)
  }
  const out = new Uint8Array(total)
  let off = 0
  for (const p of parts) { out.set(p, off); off += p.length }
  return out
}

export async function putChunk(req: Request, env: Env, p: { id: string; kind: string; seq: string }): Promise<Response> {
  if (!validUuid(p.id)) return jsonError(400, 'bad_id')
  if (!validKind(p.kind)) return jsonError(400, 'bad_kind')
  const seqN = validSeq(p.seq)
  if (seqN === null) return jsonError(400, 'bad_seq')
  const ct = (req.headers.get('Content-Type') ?? '').split(';')[0]!.trim().toLowerCase()
  if (ct !== 'application/octet-stream') return jsonError(415, 'unsupported_media')
  const bufOrRes = await readBinaryBody(req, MAX_CHUNK_BYTES)
  if (bufOrRes instanceof Response) return bufOrRes
  const ba = bufOrRes
  if (ba[0] !== 0x1f || ba[1] !== 0x8b) return jsonError(400, 'bad_magic')
  const run = await env.DB.prepare('SELECT status FROM runs WHERE id=?').bind(p.id).first<{ status: string }>()
  if (!run) return jsonError(404, 'not_found')
  if (run.status !== 'uploading') return jsonError(409, 'not_uploading')
  const existing = await env.DB.prepare('SELECT bytes FROM run_chunks WHERE run_id=? AND kind=? AND seq=?')
    .bind(p.id, p.kind, seqN).first<{ bytes: number }>()
  const oldB = existing?.bytes ?? 0
  const { cnt, total } = (await env.DB.prepare(
    'SELECT COUNT(*)AS cnt,COALESCE(SUM(bytes),0)AS total FROM run_chunks WHERE run_id=?',
  ).bind(p.id).first<{ cnt: number; total: number }>())!
  if (!existing && cnt >= MAX_CHUNKS) return jsonError(409, 'too_many_chunks')
  if (total - oldB + ba.byteLength > MAX_RUN_BYTES) return jsonError(413, 'run_too_large')
  // SHORTCUT: racy read-then-write byte cap, fine for a single user; use Durable Object if concurrent writers appear
  const dbRow = await env.DB.prepare('SELECT COALESCE(SUM(bytes),0)AS n FROM run_chunks').first<{ n: number }>()
  if ((dbRow?.n ?? 0) - oldB + ba.byteLength > MAX_DB_BYTES) return jsonError(413, 'db_full')
  const data = bufToB64(ba)
  if (data.length > MAX_B64_BYTES) return jsonError(413, 'run_too_large')  // defensive base64 assertion
  await env.DB.prepare('INSERT OR REPLACE INTO run_chunks(run_id,kind,seq,data,bytes) VALUES(?,?,?,?,?)')
    .bind(p.id, p.kind, seqN, data, ba.byteLength).run()
  return noContent()
}

export async function getChunk(_req: Request, env: Env, p: { id: string; kind: string; seq: string }): Promise<Response> {
  if (!validUuid(p.id)) return jsonError(400, 'bad_id')
  if (!validKind(p.kind)) return jsonError(400, 'bad_kind')
  const seqN = validSeq(p.seq)
  if (seqN === null) return jsonError(400, 'bad_seq')
  const row = await env.DB.prepare(
    'SELECT rc.data FROM run_chunks rc JOIN runs r ON r.id=rc.run_id' +
    ' WHERE rc.run_id=? AND rc.kind=? AND rc.seq=? AND r.status=?',
  ).bind(p.id, p.kind, seqN, 'complete').first<{ data: string }>()
  if (!row) return jsonError(404, 'not_found')
  const bytes = b64ToBuf(row.data)
  return new Response(bytes.buffer as ArrayBuffer, { status: 200, headers: apiHeaders({ 'Content-Type': 'application/octet-stream' }) })
}
