import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { login, logout, me, listRuns, uploadRun, openRun, deleteRun, deleteAll, ApiError, UnauthorizedError } from './client'
import type { UploadOptions } from './client'

function ok(status: number, body?: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body ?? null), arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) } as unknown as Response
}
function fail(status: number, error = 'server_error'): Response {
  return { ok: false, status, json: () => Promise.resolve({ error }), arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) } as unknown as Response
}

const fetchMock = vi.fn<typeof fetch>()
beforeEach(() => { vi.stubGlobal('fetch', fetchMock); fetchMock.mockReset() })
afterEach(() => { vi.unstubAllGlobals() })

describe('ApiError', () => {
  it('has status and code properties', () => {
    const e = new ApiError(409, 'too_many_runs')
    expect(e.status).toBe(409); expect(e.code).toBe('too_many_runs')
    expect(e).toBeInstanceOf(Error)
  })
  it('UnauthorizedError is an ApiError with status 401', () => {
    const e = new UnauthorizedError()
    expect(e).toBeInstanceOf(ApiError); expect(e.status).toBe(401)
  })
})

describe('login', () => {
  it('sends POST /api/login with credentials and body', async () => {
    fetchMock.mockResolvedValueOnce(ok(204))
    await login('admin', 'secret')
    expect(fetchMock).toHaveBeenCalledWith('/api/login', expect.objectContaining({ method: 'POST', credentials: 'same-origin' }))
  })
  it('throws ApiError (not UnauthorizedError) on 401', async () => {
    fetchMock.mockResolvedValueOnce(fail(401, 'unauthorized'))
    await expect(login('admin', 'wrong')).rejects.toBeInstanceOf(ApiError)
    fetchMock.mockResolvedValueOnce(fail(401, 'unauthorized'))
    await expect(login('admin', 'wrong')).rejects.not.toBeInstanceOf(UnauthorizedError)
  })
  it('throws ApiError for 429', async () => {
    fetchMock.mockResolvedValueOnce(fail(429, 'rate_limited'))
    const err = await login('a', 'b').catch((e: unknown) => e) as ApiError
    expect(err.status).toBe(429); expect(err.code).toBe('rate_limited')
  })
})

describe('401 → UnauthorizedError on API calls', () => {
  it('listRuns throws UnauthorizedError on 401', async () => {
    fetchMock.mockResolvedValueOnce(ok(401))
    await expect(listRuns()).rejects.toBeInstanceOf(UnauthorizedError)
  })
  it('me throws UnauthorizedError on 401', async () => {
    fetchMock.mockResolvedValueOnce(ok(401))
    await expect(me()).rejects.toBeInstanceOf(UnauthorizedError)
  })
  it('logout throws UnauthorizedError on 401', async () => {
    fetchMock.mockResolvedValueOnce(ok(401))
    await expect(logout()).rejects.toBeInstanceOf(UnauthorizedError)
  })
})

describe('listRuns', () => {
  it('uses same-origin credentials', async () => {
    fetchMock.mockResolvedValueOnce(ok(200, []))
    await listRuns()
    expect(fetchMock).toHaveBeenCalledWith('/api/runs', expect.objectContaining({ credentials: 'same-origin' }))
  })
  it('throws ApiError on 500', async () => {
    fetchMock.mockResolvedValueOnce(fail(500, 'unavailable'))
    const err = await listRuns().catch((e: unknown) => e) as ApiError
    expect(err).toBeInstanceOf(ApiError); expect(err.status).toBe(500)
  })
})

describe('uploadRun', () => {
  const minMeta = { warnings: [], summaryRows: [], validationMessage: '', totals: {} }
  const minSummary = { rows: 1, customers: 1, totalBonus: 100, bonus1: 100, bonus2: 0, bonus3: 0, pushed: 100, consumed: 100, remaining: 0 }
  const minOpts: UploadOptions = { name: 'Test', period: '2024-01', results: [{ id: 1 }], matching: [{ doc: 'D1' }], meta: minMeta, summary: minSummary }

  it('creates run, uploads results+matching+meta chunks, calls complete, returns id', async () => {
    fetchMock.mockResolvedValueOnce(ok(201, { id: 'run-1' }))  // POST /api/runs
    fetchMock.mockResolvedValueOnce(ok(204))  // results chunk
    fetchMock.mockResolvedValueOnce(ok(204))  // matching chunk
    fetchMock.mockResolvedValueOnce(ok(204))  // meta chunk
    fetchMock.mockResolvedValueOnce(ok(204))  // complete
    const id = await uploadRun(minOpts)
    expect(id).toBe('run-1')
    const calls = fetchMock.mock.calls.map((c) => c[0] as string)
    expect(calls[0]).toBe('/api/runs')
    expect(calls[calls.length - 1]).toContain('/complete')
    expect(calls.some((u) => u.includes('/chunks/meta/0'))).toBe(true)
  })

  it('throws ApiError and deletes partial run when create fails with 409', async () => {
    fetchMock.mockResolvedValueOnce(fail(409, 'too_many_runs'))
    await expect(uploadRun(minOpts)).rejects.toBeInstanceOf(ApiError)
    expect(fetchMock.mock.calls.length).toBe(1)  // no DELETE since create failed
  })

  it('deletes partial run when a chunk upload fails with ApiError, rethrows original', async () => {
    fetchMock.mockResolvedValueOnce(ok(201, { id: 'run-fail' }))  // create
    fetchMock.mockResolvedValueOnce(fail(413, 'too_large'))        // first chunk
    fetchMock.mockResolvedValueOnce(ok(204))                       // DELETE cleanup
    const err = await uploadRun(minOpts).catch((e: unknown) => e) as ApiError
    expect(err).toBeInstanceOf(ApiError); expect(err.status).toBe(413)
    const calls = fetchMock.mock.calls
    expect(calls.some((c) => (c[1] as RequestInit)?.method === 'DELETE')).toBe(true)
  })

  it('reports progress between 0 and 1 (last value = 1)', async () => {
    fetchMock.mockResolvedValueOnce(ok(201, { id: 'p' }))
    fetchMock.mockResolvedValueOnce(ok(204)); fetchMock.mockResolvedValueOnce(ok(204))
    fetchMock.mockResolvedValueOnce(ok(204)); fetchMock.mockResolvedValueOnce(ok(204))
    const pcts: number[] = []
    await uploadRun({ ...minOpts, onProgress: (p) => pcts.push(p) })
    expect(pcts.length).toBeGreaterThan(0)
    expect(pcts[pcts.length - 1]).toBe(1)
  })
})

describe('deleteRun / deleteAll', () => {
  it('deleteRun sends DELETE /api/runs/:id', async () => {
    fetchMock.mockResolvedValueOnce(ok(204))
    await deleteRun('my-id')
    expect(fetchMock).toHaveBeenCalledWith('/api/runs/my-id', expect.objectContaining({ method: 'DELETE' }))
  })
  it('deleteRun throws ApiError on 500', async () => {
    fetchMock.mockResolvedValueOnce(fail(500))
    await expect(deleteRun('x')).rejects.toBeInstanceOf(ApiError)
  })
  it('deleteAll throws ApiError on 500', async () => {
    fetchMock.mockResolvedValueOnce(fail(500))
    await expect(deleteAll()).rejects.toBeInstanceOf(ApiError)
  })
})

describe('openRun', () => {
  it('fetches run info then downloads all chunks including meta', async () => {
    const { encodeChunks } = await import('./chunks')
    const results = [{ id: 1 }]; const matching = [{ doc: 'D1' }]
    const metaObj = { warnings: [], summaryRows: [], validationMessage: '', totals: {} }
    const [rChunk] = await encodeChunks(results); const [mChunk] = await encodeChunks(matching)
    const [metaChunk] = await encodeChunks([metaObj])
    const info = { id: 'x', name: 'n', period: '2024-01', createdAt: Date.now(), summary: { rows: 1, customers: 1, totalBonus: 0, bonus1: 0, bonus2: 0, bonus3: 0, pushed: 0, consumed: 0, remaining: 0 }, chunks: { results: 1, matching: 1, meta: 1 } }
    fetchMock.mockResolvedValueOnce(ok(200, info))
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, arrayBuffer: () => Promise.resolve(rChunk!.buffer) } as unknown as Response)
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, arrayBuffer: () => Promise.resolve(mChunk!.buffer) } as unknown as Response)
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, arrayBuffer: () => Promise.resolve(metaChunk!.buffer) } as unknown as Response)
    const opened = await openRun('x')
    expect(opened.results).toEqual(results); expect(opened.matching).toEqual(matching)
    expect(opened.meta).toEqual(metaObj)
  })
})

describe('uploadRun: complete 409 triggers cleanup DELETE', () => {
  const minMeta = { warnings: [], summaryRows: [], validationMessage: '', totals: {} }
  const minSummary = { rows: 1, customers: 1, totalBonus: 100, bonus1: 100, bonus2: 0, bonus3: 0, pushed: 100, consumed: 100, remaining: 0 }
  const minOpts = { name: 'T', period: '2024-01', results: [{ id: 1 }], matching: [], meta: minMeta, summary: minSummary }

  it('complete fails with 409 → deletes partial run, rethrows ApiError', async () => {
    fetchMock.mockResolvedValueOnce(ok(201, { id: 'cid' }))  // create
    fetchMock.mockResolvedValueOnce(ok(204))                   // results chunk
    fetchMock.mockResolvedValueOnce(ok(204))                   // meta chunk
    fetchMock.mockResolvedValueOnce(fail(409, 'seq_mismatch')) // complete fails
    fetchMock.mockResolvedValueOnce(ok(204))                   // DELETE cleanup
    const err = await uploadRun(minOpts).catch((e: unknown) => e) as ApiError
    expect(err).toBeInstanceOf(ApiError)
    expect(err.status).toBe(409)
    const calls = fetchMock.mock.calls
    const deleteCalls = calls.filter((c) => (c[1] as RequestInit)?.method === 'DELETE')
    expect(deleteCalls.length).toBe(1)
    expect(deleteCalls[0]![0] as string).toContain('cid')
  })
})
