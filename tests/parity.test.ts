// @vitest-environment node
/**
 * Parity tests T-001..T-003 (test-plan.md): the TypeScript pipeline must reproduce the Dart app exactly.
 *
 * Reference: `data/dart_reference.json.gz`, produced by running the Dart app at tag `flutter-final` on `data/input.xlsx`
 * (`scripts/dart-reference/dump_reference_test.dart`, see docs/port-spec.md §15). `data/result.xlsx` is NOT the
 * reference: it was produced by an older Python version (its stack snapshots are Python `repr`) from a different
 * revision of the input, so it differs in rows and values.
 *
 * Rows are joined on `originalIdx` (0-based import order of the Data sheet), which both sides assign the same way.
 */
import { vi, describe, it, expect, beforeAll } from 'vitest'
vi.mock('read-excel-file/web-worker', async () => import('read-excel-file/node'))
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { join } from 'node:path'
import { readWorkbook } from '../src/excel/read'
import { runPipeline, type PipelineResult } from '../src/core/pipeline'

type RefRow = [number, number, string, string, number | null, number | null, number | null, number | null, number, number, number]
interface Ref { rows: RefRow[]; matching: [string, string, number | null, number, string][]; stats: Record<string, string> }

const DATA = join(process.cwd(), 'data')
let pr: PipelineResult
let ref: Ref

beforeAll(async () => {
  const data = await readWorkbook(new Uint8Array(readFileSync(join(DATA, 'input.xlsx'))), 'input.xlsx')
  pr = runPipeline(data)
  ref = JSON.parse(gunzipSync(readFileSync(join(DATA, 'dart_reference.json.gz'))).toString('utf8'))
}, 120_000)

describe('parity with the Dart app on data/input.xlsx', () => {
  it('T-002: same rows in the same import order', () => {
    expect(pr.rows.length).toBe(ref.rows.length)
    const idx = [...pr.rows].map((r) => r.originalIdx).sort((a, b) => a - b)
    expect(idx).toEqual(ref.rows.map((r) => r[0]))
  })

  it('T-001: every row has the same type, status, message, due dates and bonus_1/2/3', () => {
    const byIdx = new Map(pr.rows.map((r) => [r.originalIdx, r]))
    const diffs: string[] = []
    for (const [i, type, status, message, pdd, d1, d2, d3, b1, b2, b3] of ref.rows) {
      const t = byIdx.get(i)!
      const got = [t.type, t.calculateStatus, t.calculateMessage, t.paymentDueDate, t.paymentDueDate1, t.paymentDueDate2, t.paymentDueDate3, t.bonus1, t.bonus2, t.bonus3]
      const want = [type, status, message, pdd, d1, d2, d3, b1, b2, b3]
      if (JSON.stringify(got) !== JSON.stringify(want) && diffs.length < 5) diffs.push(`row ${i}`)
    }
    expect(diffs).toEqual([])
    expect(String(pr.totals.totalBonus)).toBe(ref.stats.total_bonus)
    expect(String(pr.totals.pushed)).toBe(ref.stats.total_pushed)
    expect(String(pr.totals.remaining)).toBe(ref.stats.total_remaining)
  })

  it('T-003: matching details are identical, row by row and in order', () => {
    expect(pr.matchingDetails.length).toBe(ref.matching.length)
    const got = pr.matchingDetails.map((m) => [m.increaseDoc, m.decreaseDoc, m.decreaseDate, m.amount, m.tier])
    const firstDiff = got.findIndex((g, i) => JSON.stringify(g) !== JSON.stringify(ref.matching[i]))
    expect(firstDiff).toBe(-1)
    expect(pr.totals.recon).toBe(true)
  })
})
