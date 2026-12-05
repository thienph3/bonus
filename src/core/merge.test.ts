// @vitest-environment node
/**
 * Tests for applyMerges. See plan.md #6 (Test strategy: merges).
 */
import { vi, describe, it, expect, beforeAll } from 'vitest'
vi.mock('read-excel-file/web-worker', async () => import('read-excel-file/node'))
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readWorkbook } from '../excel/read'
import { runPipeline } from './pipeline'
import { applyMerges } from './merge'
import type { ImportData, Merge, MainRow } from './types'

function makeData(rows: Partial<MainRow>[]): ImportData {
  const base: MainRow = { sourceRow: 1, idx: null, documentDate: null, documentNumber: 'D1', description: null, correspondingAccount: null, increase: null, decrease: null, adjustIncrease: null, adjustDecrease: null, endAmount: null, seasonalCode: 'SC1', paymentPeriod: 30, customerCode: 'C1', customerName: null, branch: 'B01', code: null, salesMethod: 'SM1' }
  return { mainRows: rows.map((r, i) => ({ ...base, sourceRow: i + 1, ...r })), levels: [], holidays: [], skipped: { main: 0, levels: 0 }, rates: [] }
}

describe('applyMerges', () => {
  it('returns same object unchanged when merges is empty', () => {
    const data = makeData([{ seasonalCode: 'SC1' }])
    expect(applyMerges(data, [])).toBe(data)
  })

  it('replaces from-spellings with canonical in seasonalCode', () => {
    const data = makeData([{ seasonalCode: 'hethu2024' }, { seasonalCode: 'HETHU2024' }, { seasonalCode: 'SC_OTHER' }])
    const merges: Merge[] = [{ field: 'seasonalCode', from: ['hethu2024', 'HETHU2024'], to: 'HETHU2024' }]
    const result = applyMerges(data, merges)
    expect(result.mainRows[0].seasonalCode).toBe('HETHU2024')
    expect(result.mainRows[1].seasonalCode).toBe('HETHU2024')
    expect(result.mainRows[2].seasonalCode).toBe('SC_OTHER')  // unchanged
  })

  it('replaces salesMethod look-alikes', () => {
    const data = makeData([{ salesMethod: 'bán mặt' }, { salesMethod: 'Bán Mặt' }])
    const merges: Merge[] = [{ field: 'salesMethod', from: ['bán mặt', 'Bán Mặt'], to: 'Bán mặt' }]
    const result = applyMerges(data, merges)
    expect(result.mainRows.every(r => r.salesMethod === 'Bán mặt')).toBe(true)
  })

  it('replaces branch look-alikes', () => {
    const data = makeData([{ branch: 'hn' }, { branch: 'HN' }, { branch: 'HCM' }])
    const merges: Merge[] = [{ field: 'branch', from: ['hn', 'HN'], to: 'HN' }]
    const result = applyMerges(data, merges)
    expect(result.mainRows[0].branch).toBe('HN')
    expect(result.mainRows[1].branch).toBe('HN')
    expect(result.mainRows[2].branch).toBe('HCM')
  })

  it('matching is case-insensitive and trimmed', () => {
    const data = makeData([{ seasonalCode: ' HETHU2024 ' }])
    const merges: Merge[] = [{ field: 'seasonalCode', from: ['hethu2024'], to: 'HETHU2024' }]
    expect(applyMerges(data, merges).mainRows[0].seasonalCode).toBe('HETHU2024')
  })

  it('without merges: pipeline output is parity-identical', () => {
    const data = makeData([{ documentNumber: 'D1', paymentPeriod: 30, seasonalCode: 'SC1', salesMethod: 'SM1' }])
    const noMerge = runPipeline(data)
    const withEmpty = runPipeline(applyMerges(data, []))
    expect(JSON.stringify(noMerge.rows.map(r => r.bonus1))).toBe(JSON.stringify(withEmpty.rows.map(r => r.bonus1)))
  })
})

describe('applyMerges — real file: FIFO groups merge', () => {
  let importData: ImportData

  beforeAll(async () => {
    importData = await readWorkbook(new Uint8Array(readFileSync(join(process.cwd(), 'data', 'input.xlsx'))), 'input.xlsx')
  }, 120_000)

  it('after merging a look-alike seasonal code group, overview recomputes (fewer distinct values)', () => {
    // Find a look-alike group in seasonalCode
    const counts = new Map<string, number>()
    for (const r of importData.mainRows) counts.set(r.seasonalCode, (counts.get(r.seasonalCode) ?? 0) + 1)
    const groups = new Map<string, string[]>()
    for (const v of counts.keys()) { const n = v.trim().toLowerCase(); if (!groups.has(n)) groups.set(n, []); groups.get(n)!.push(v) }
    const lookalike = [...groups.values()].find(g => g.length > 1)
    if (!lookalike) { console.log('No look-alikes in this file; skipping'); return }
    const canonical = lookalike.sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0))[0]
    const merge: Merge = { field: 'seasonalCode', from: lookalike, to: canonical }
    const merged = applyMerges(importData, [merge])
    // After merging, only canonical spelling should remain (checked at original case)
    const remaining = new Set(merged.mainRows.map(r => r.seasonalCode))
    expect(remaining.has(canonical)).toBe(true)
    for (const v of lookalike) {
      if (v !== canonical) expect(remaining.has(v)).toBe(false)
    }
  })
})
