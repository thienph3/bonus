// @vitest-environment node
/**
 * Round-trip test: read data/input.xlsx, run the pipeline, save via the
 * Worker API (fetch routed to worker.fetch backed by an in-memory D1), reopen
 * and assert that results, matching and meta are deep-equal to what was saved,
 * and that at most 50 D1 rows are written for the whole save.
 */
import { vi, describe, it, expect, beforeAll, afterAll } from 'vitest'
vi.mock('read-excel-file/web-worker', async () => import('read-excel-file/node'))

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { testDb } from '../worker/testDb.ts'
import { makeEnv, makeCookie, MIGRATION } from '../worker/testEnv.ts'
import worker from '../worker/index.ts'
import { readWorkbook } from '../src/excel/read'
import { runPipeline } from '../src/core/pipeline'
import { uploadRun, openRun } from '../src/api/client'
import { flatSummary } from '../src/ui/flatSummary'
import type { RunMeta } from '../src/api/types'

const DATA = join(process.cwd(), 'data')

let pr: ReturnType<typeof runPipeline>
let workerEnv: ReturnType<typeof makeEnv>
let sessionCookie: string
let dbState: ReturnType<typeof testDb>['state']

beforeAll(async () => {
  // Load parity dataset
  const bytes = new Uint8Array(readFileSync(join(DATA, 'input.xlsx')))
  const data = await readWorkbook(bytes, 'input.xlsx')
  pr = runPipeline(data)
  // Set up in-memory D1 and session
  const { db, state } = testDb(MIGRATION)
  dbState = state
  workerEnv = makeEnv({ DB: db })
  sessionCookie = await makeCookie(workerEnv)
  // Route fetch to the Worker
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const rawUrl = input instanceof Request ? input.url : String(input)
    const fullUrl = rawUrl.startsWith('/') ? `https://example.com${rawUrl}` : rawUrl
    const baseInit: RequestInit = input instanceof Request
      ? { method: input.method, body: input.body, headers: Object.fromEntries(input.headers.entries()), duplex: 'half' } as RequestInit
      : (init ?? {})
    const headers: Record<string, string> = { ...(baseInit.headers as Record<string, string> ?? {}), Cookie: sessionCookie }
    const method = (baseInit.method ?? 'GET').toUpperCase()
    if (['POST', 'PUT', 'DELETE', 'PATCH'].includes(method)) headers['Origin'] = 'https://example.com'
    const req = new Request(fullUrl, { ...baseInit, headers } as RequestInit)
    return worker.fetch(req, workerEnv)
  })
}, 120_000)

afterAll(() => { vi.unstubAllGlobals() })

describe('roundtrip via Worker', () => {
  it('save and reopen parity run: results/matching/meta deep-equal, ≤ 50 D1 writes', async () => {
    // Build summary from pipeline result
    const meta: RunMeta = {
      warnings: pr.warnings,
      summaryRows: pr.summary,
      validationMessage: pr.validationMessage,
      totals: pr.totals,
    }
    // Reset write counter
    dbState.writes = 0
    const id = await uploadRun({
      name: 'parity-roundtrip', period: '2024-01',
      results: pr.rows, matching: pr.matchingDetails,
      meta, summary: flatSummary(pr),
    })
    expect(dbState.writes).toBeLessThanOrEqual(50)
    // Reopen and compare
    const opened = await openRun(id)
    expect(opened.results).toEqual(pr.rows)
    expect(opened.matching).toEqual(pr.matchingDetails)
    expect(opened.meta).toEqual(meta)
  }, 120_000)
})
