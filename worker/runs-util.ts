/** Shared helpers for the runs split modules. */
import type { RunInfo } from '../src/api/types.ts'
import { apiHeaders, jsonError } from './auth.ts'

/** DB row shapes returned by the shared RUN_SQL_COLS query. */
export type RunExt = {
  id: string; name: string; period: string; created_at: number; summary: string | null
  results_count: number; matching_count: number; meta_count: number
}

/** Re-usable response constructors. */
export const ok = (body: unknown): Response =>
  new Response(JSON.stringify(body), { status: 200, headers: apiHeaders() })
export const noContent = (): Response => new Response(null, { status: 204, headers: apiHeaders() })
export const created = (body: unknown): Response =>
  new Response(JSON.stringify(body), { status: 201, headers: apiHeaders() })

function tryParse(s: string): unknown { try { return JSON.parse(s) } catch { return null } }

/** Map a DB row to the RunInfo contract. created_at is epoch ms in DB. */
export function parseRun(r: RunExt): RunInfo {
  return {
    id: r.id, name: r.name, period: r.period,
    createdAt: r.created_at,
    summary: (r.summary ? tryParse(r.summary) : null) as RunInfo['summary'],
    chunks: { results: r.results_count, matching: r.matching_count, meta: r.meta_count },
  }
}

/** SELECT columns shared by list and get queries. */
export const RUN_SQL_COLS =
  `r.id,r.name,r.period,r.created_at,r.summary,` +
  `(SELECT COUNT(*)FROM run_chunks WHERE run_id=r.id AND kind='results')AS results_count,` +
  `(SELECT COUNT(*)FROM run_chunks WHERE run_id=r.id AND kind='matching')AS matching_count,` +
  `(SELECT COUNT(*)FROM run_chunks WHERE run_id=r.id AND kind='meta')AS meta_count`

/** Read a JSON body with streaming cap; returns a Response on parse/size/type errors. */
export async function readJson(req: Request, maxBytes: number): Promise<Record<string, unknown> | Response> {
  const ct = (req.headers.get('Content-Type') ?? '').split(';')[0]!.trim().toLowerCase()
  if (ct !== 'application/json') return jsonError(415, 'unsupported_media')
  const cl = req.headers.get('Content-Length')
  if (cl !== null) {
    const n = parseInt(cl, 10)
    if (!Number.isFinite(n) || n > maxBytes) return jsonError(413, 'too_large')
  }
  if (!req.body) return jsonError(400, 'no_body')
  const reader = req.body.getReader(); const parts: Uint8Array[] = []; let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if ((total += value.length) > maxBytes) { reader.cancel().catch(() => {}); return jsonError(413, 'too_large') }
    parts.push(value)
  }
  const out = new Uint8Array(total); let off = 0
  for (const p of parts) { out.set(p, off); off += p.length }
  let parsed: unknown
  try { parsed = JSON.parse(new TextDecoder().decode(out)) }
  catch { return jsonError(400, 'bad_json') }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return jsonError(400, 'bad_json')
  return parsed as Record<string, unknown>
}

export function bufToB64(ba: Uint8Array): string {
  let s = ''; for (const b of ba) s += String.fromCharCode(b); return btoa(s)
}

export function b64ToBuf(s: string): Uint8Array {
  const bin = atob(s); return Uint8Array.from({ length: bin.length }, (_, i) => bin.charCodeAt(i))
}
