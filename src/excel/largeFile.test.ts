// @vitest-environment node
/**
 * Regression (.kiro/issues/2026-12-05-large-file-limit): real workbooks of about 36 MB with about 120k rows must be accepted, while the
 * zip-bomb defences stay in place (ratio and real inflated size are still capped).
 */
import { vi, describe, it, expect } from 'vitest'
vi.mock('read-excel-file/web-worker', async () => import('read-excel-file/node'))
import writeExcelFile from 'write-excel-file/node'
import { zipSync } from 'fflate'
import { checkUploadLimits, LimitError, MAX_ROWS } from './limits'
import { readWorkbook } from './read'

const codeOf = (fn: () => void) => { try { fn(); return null } catch (e) { return e instanceof LimitError ? e.code : 'other' } }

describe('large real workbooks are accepted', () => {
  it('a 36 MB upload is not rejected by the size check', () => {
    const bytes = new Uint8Array(36 * 1024 * 1024)
    bytes.set([0x50, 0x4b, 0x03, 0x04])
    expect(codeOf(() => checkUploadLimits(bytes, 'big.xlsx'))).not.toBe('size')
  })

  it('a 70 MB upload is still rejected by the size check', () => {
    const bytes = new Uint8Array(70 * 1024 * 1024)
    bytes.set([0x50, 0x4b, 0x03, 0x04])
    expect(codeOf(() => checkUploadLimits(bytes, 'big.xlsx'))).toBe('size')
  })

  it('the row cap allows at least 150,000 data rows', () => {
    expect(MAX_ROWS).toBeGreaterThanOrEqual(150_000)
  })

  it('a zip bomb is still rejected (ratio above 100:1)', () => {
    const bomb = zipSync({ 'xl/worksheets/sheet1.xml': new Uint8Array(50 * 1024 * 1024) }, { level: 9 })
    expect(codeOf(() => checkUploadLimits(bomb, 'bomb.xlsx'))).toBe('ratio')
  })

  it('a Data sheet with 120,000 rows is read completely', async () => {
    const header = Array.from({ length: 17 }, (_, i) => ({ value: `H${i}` }))
    const rows = [header, ...Array.from({ length: 120_000 }, (_, i) => [
      { value: i + 1 }, { value: new Date(Date.UTC(2024, 0, 1)), type: Date, format: 'dd/mm/yyyy' }, { value: `CT${i}` }, null, null,
      { value: 1000 }, null, { value: 1000 }, null, null, { value: 'VV1' }, { value: 30 }, { value: `KH${i % 500}` }, null, { value: 'A03' }, null,
      { value: 'Bán mặt' },
    ])]
    const bytes = new Uint8Array(await writeExcelFile([
      { sheet: 'Data', data: rows },
      { sheet: 'level_config', data: [[{ value: 'seasonal_code' }], [{ value: 'VV1' }, { value: 'Bán mặt' }, { value: 0 }, { value: 30 }, { value: 45 }, { value: 60 }]] },
      { sheet: 'holiday_config', data: [[{ value: 'date' }]] },
    ]).toBuffer())
    const data = await readWorkbook(bytes, 'big.xlsx')
    expect(data.mainRows).toHaveLength(120_000)
  }, 120_000)
})
