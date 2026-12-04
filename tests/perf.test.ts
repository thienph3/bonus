// @vitest-environment node
/**
 * Performance test T-210 (test-plan.md):
 * Time readWorkbook + runPipeline on data/input.xlsx.
 *
 * The pipeline runs synchronously in a Web Worker in the browser — the main thread is
 * never blocked. Here we measure node-process wall time as a proxy. The actual 100 ms
 * main-thread check requires a browser environment (e.g. Playwright measuring
 * `performance.measure` between postMessage and onmessage receipt); see test-plan.md T-210.
 *
 * Assertion: total elapsed < 60 s (a loose bound; real runtime is well under 30 s).
 */
import { vi, it, expect } from 'vitest'
vi.mock('read-excel-file/web-worker', async () => import('read-excel-file/node'))
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readWorkbook } from '../src/excel/read'
import { runPipeline } from '../src/core/pipeline'

it('T-210: readWorkbook + runPipeline on data/input.xlsx completes within 60 s', async () => {
  const bytes = new Uint8Array(readFileSync(join(process.cwd(), 'data', 'input.xlsx')))
  const start = performance.now()

  const data = await readWorkbook(bytes, 'input.xlsx')
  const result = runPipeline(data)

  const elapsed = (performance.now() - start) / 1000
  console.log(`T-210 elapsed: ${elapsed.toFixed(2)} s — ${result.rows.length} rows, totalBonus=${result.totals.totalBonus}`)

  expect(elapsed).toBeLessThan(60)
  expect(result.rows.length).toBeGreaterThan(0)
}, 120_000)
