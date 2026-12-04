/**
 * Browser API client for /api/*.
 * All requests use credentials:'same-origin'. A 401 on any call except login
 * raises UnauthorizedError so the UI can redirect to the login screen.
 */
import { decodeChunk, encodeChunks } from './chunks'
import type { RunInfo, RunMeta, RunSummary } from './types'

export type { RunInfo, RunMeta, RunSummary }
export type { RunChunkKind } from './types'

export class ApiError extends Error {
  constructor(public status: number, public code: string) {
    super(`HTTP ${status}: ${code}`)
    this.name = 'ApiError'
  }
}

export class UnauthorizedError extends ApiError {
  constructor() { super(401, 'unauthorized') }
}

export interface UploadOptions {
  name: string
  period: string
  results: unknown[]
  matching: unknown[]
  meta: RunMeta
  summary: RunSummary
  onProgress?: (pct: number) => void
}

export interface OpenRunResult {
  info: RunInfo
  results: unknown[]
  matching: unknown[]
  meta: RunMeta
}

async function parseErrorCode(res: Response): Promise<string> {
  try {
    const b = await res.json() as unknown
    if (b && typeof b === 'object' && 'error' in b && typeof (b as { error: unknown }).error === 'string')
      return (b as { error: string }).error
  } catch { /* ignore */ }
  return 'unknown'
}

/** Fetch wrapper that throws ApiError (or UnauthorizedError) on non-2xx. */
async function apiFetch(url: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, { ...init, credentials: 'same-origin' })
  if (res.status === 401) throw new UnauthorizedError()
  if (!res.ok) throw new ApiError(res.status, await parseErrorCode(res))
  return res
}

export async function login(username: string, password: string): Promise<void> {
  const res = await fetch('/api/login', {
    method: 'POST', credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  })
  if (!res.ok) throw new ApiError(res.status, await parseErrorCode(res))
}

export async function logout(): Promise<void> { await apiFetch('/api/logout', { method: 'POST' }) }
export async function me(): Promise<void> { await apiFetch('/api/me') }

export async function listRuns(): Promise<RunInfo[]> {
  const res = await apiFetch('/api/runs')
  return res.json() as Promise<RunInfo[]>
}

async function createRun(name: string, period: string): Promise<{ id: string }> {
  const res = await apiFetch('/api/runs', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, period }),
  })
  return res.json() as Promise<{ id: string }>
}

async function uploadChunk(id: string, kind: string, seq: number, data: Uint8Array<ArrayBuffer>): Promise<void> {
  await apiFetch(`/api/runs/${encodeURIComponent(id)}/chunks/${kind}/${seq}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: data,
  })
}

/** Upload a full run (encode → upload chunks → complete). Deletes the partial run on any failure. */
export async function uploadRun(options: UploadOptions): Promise<string> {
  const { id } = await createRun(options.name, options.period)
  try {
    const [rChunks, mChunks, [metaChunk]] = await Promise.all([
      encodeChunks(options.results),
      encodeChunks(options.matching),
      encodeChunks([options.meta]),  // wrap in array; decoded as [meta]
    ])
    const total = rChunks.length + mChunks.length + 1
    let done = 0
    for (let i = 0; i < rChunks.length; i++) {
      await uploadChunk(id, 'results', i, rChunks[i])
      options.onProgress?.(++done / total)
    }
    for (let i = 0; i < mChunks.length; i++) {
      await uploadChunk(id, 'matching', i, mChunks[i])
      options.onProgress?.(++done / total)
    }
    await uploadChunk(id, 'meta', 0, metaChunk!)
    options.onProgress?.(++done / total)
    await apiFetch(`/api/runs/${encodeURIComponent(id)}/complete`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        summary: options.summary,
        chunks: { results: rChunks.length, matching: mChunks.length, meta: 1 },
      }),
    })
    return id
  } catch (err) {
    await deleteRun(id).catch(() => { /* best-effort cleanup */ })
    throw err
  }
}

async function downloadChunks(id: string, kind: string, count: number): Promise<unknown[]> {
  const all: unknown[] = []
  for (let i = 0; i < count; i++) {
    const res = await apiFetch(`/api/runs/${encodeURIComponent(id)}/chunks/${kind}/${i}`)
    all.push(...await decodeChunk(new Uint8Array(await res.arrayBuffer())))
  }
  return all
}

export async function openRun(id: string): Promise<OpenRunResult> {
  const res = await apiFetch(`/api/runs/${encodeURIComponent(id)}`)
  const info = (await res.json()) as RunInfo
  const [results, matching, metaArr] = await Promise.all([
    downloadChunks(id, 'results', info.chunks.results),
    downloadChunks(id, 'matching', info.chunks.matching),
    downloadChunks(id, 'meta', info.chunks.meta),
  ])
  return { info, results, matching, meta: metaArr[0] as RunMeta }
}

export async function deleteRun(id: string): Promise<void> {
  await apiFetch(`/api/runs/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export async function deleteAll(): Promise<void> {
  await apiFetch('/api/runs', { method: 'DELETE' })
}
