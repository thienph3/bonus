// @vitest-environment node
/**
 * export.test.ts — export roundtrip: run readWorkbook+runPipeline on data/input.xlsx,
 * build the workbook, read the Result sheet back and assert input columns are filled.
 * See tasks.md Fix Group 1 item 2 (export test).
 */
import { describe, it, expect, vi, beforeAll } from 'vitest'
import { readSheet } from 'read-excel-file/node'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

vi.mock('read-excel-file/web-worker', async () => import('read-excel-file/node'))
vi.mock('write-excel-file/browser', async () => import('write-excel-file/node'))

import { readWorkbook } from './read'
import { runPipeline, type PipelineResult } from '../core/pipeline'
import { buildExportWorkbook, pipelineRowToExport } from './write'

const INPUT_PATH = join(__dirname, '../../data/input.xlsx')

// Column indices in the Result sheet (0-based, row 0 = headers)
const COL = {
  idx: 0, documentDate: 1, documentNumber: 2, description: 3, correspondingAccount: 4,
  increase: 5, decrease: 6, adjustIncrease: 7, adjustDecrease: 8, endAmount: 9,
  seasonalCode: 10, paymentPeriod: 11, customerCode: 12, customerName: 13, branch: 14,
  code: 15, salesMethod: 16,
}

let result: PipelineResult
let resultSheet: unknown[][]

beforeAll(async () => {
  const bytes = new Uint8Array(readFileSync(INPUT_PATH))
  const data = await readWorkbook(bytes, 'input.xlsx')
  result = runPipeline(data)
  const exportRows = result.rows.map(pipelineRowToExport)
  const details = result.matchingDetails.map(m => ({
    increaseDoc: m.increaseDoc, decreaseDoc: m.decreaseDoc,
    decreaseDate: m.decreaseDate, amount: m.amount, tier: m.tier,
  }))
  const wb = await buildExportWorkbook(exportRows, details, '2024-01')
  const buffer = await (wb as unknown as { toBuffer(): Promise<Buffer> }).toBuffer()
  resultSheet = await readSheet(buffer, 'Result') as unknown[][]
}, 60_000)

describe('Export roundtrip — input columns in Result sheet', () => {
  it('Result sheet has data rows', () => {
    expect(resultSheet.length).toBeGreaterThan(1)
  })

  it('seasonalCode column matches parsed MainRow values', () => {
    // Find first row with non-null idx
    const firstRow = result.rows.find(r => r.idx !== null)
    expect(firstRow).toBeDefined()
    if (!firstRow) return

    const exportedRow = resultSheet.slice(1).find(r => r[COL.idx] === firstRow.idx)
    expect(exportedRow).toBeDefined()
    if (!exportedRow) return

    if (firstRow.seasonalCode) expect(exportedRow[COL.seasonalCode]).toBe(firstRow.seasonalCode)
    if (firstRow.customerCode) expect(exportedRow[COL.customerCode]).toBe(firstRow.customerCode)
  })

  it('increase column is a number when present', () => {
    const rowWithIncrease = result.rows.find(r => (r.increase ?? 0) > 0 && r.idx !== null)
    if (!rowWithIncrease) return

    const exportedRow = resultSheet.slice(1).find(r => r[COL.idx] === rowWithIncrease.idx)
    expect(exportedRow).toBeDefined()
    if (!exportedRow) return
    expect(typeof exportedRow[COL.increase]).toBe('number')
    expect(exportedRow[COL.increase]).toBe(rowWithIncrease.increase)
  })
})
