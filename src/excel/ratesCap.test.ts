// @vitest-environment node
/**
 * Security tests: bonus_rates cap (Warning 1) and strict decimal parseRateCell (Suggestion 2).
 * Each Warning test is written to fail before the fix and pass after:
 *   - W1a: 10 000-row rates sheet → capped at 500 + warning message emitted
 *   - S2a: blank text rate cell → invalid (was silently 0 before strict pattern)
 *   - S2b: "1e1" text rate → invalid (was 10 before)
 *   - S2c: "0x10" text rate → invalid (was 16 before)
 */
import { describe, it, expect, vi } from 'vitest'
vi.mock('read-excel-file/web-worker', async () => import('read-excel-file/node'))
import { readWorkbook, MAX_RATES_ROWS } from './read'

async function makeRatesWorkbook(extraRateRows: unknown[][]): Promise<Uint8Array> {
  const { default: write } = await import('write-excel-file/node')
  const header = Array.from({ length: 17 }, (_, i) => ({ value: `H${i}`, type: String }))
  const rateHdr = ['seasonal_code', 'sales_method', 'rate_1', 'rate_2', 'rate_3'].map(v => ({ value: v, type: String }))
  const result = await (write as Function)([
    { sheet: 'Data', data: [header] },
    { sheet: 'level_config', data: [[{ value: 'h', type: String }]] },
    { sheet: 'holiday_config', data: [[{ value: 'd', type: String }]] },
    { sheet: 'bonus_rates', data: [rateHdr, ...extraRateRows] },
  ] as never)
  return new Uint8Array(await result.toBuffer())
}

function makeRateRow(sc: string, sm: string): unknown[] {
  return [{ value: sc, type: String }, { value: sm, type: String },
    { value: 1, type: Number }, { value: 0.5, type: Number }, { value: 0.2, type: Number }]
}

describe('W1a: bonus_rates capped at 500 rows (Warning 1)', () => {
  it('10 000-row rates sheet → rates.length === MAX_RATES_ROWS and warning emitted', async () => {
    const rows = Array.from({ length: 10_000 }, (_, i) => makeRateRow(`SC${i}`, `SM${i}`))
    const bytes = await makeRatesWorkbook(rows)
    const result = await readWorkbook(bytes, 'f.xlsx')
    expect(result.rates!.length).toBe(MAX_RATES_ROWS)
    expect(result.ratesWarnings!.some(w => /hơn.*500|chỉ đọc.*500/i.test(w))).toBe(true)
  }, 60_000)

  it('501-row rates sheet → 500 rows kept, warning emitted, 501st row ignored', async () => {
    const rows = Array.from({ length: 501 }, (_, i) => makeRateRow(`SC${i}`, `SM${i}`))
    const bytes = await makeRatesWorkbook(rows)
    const result = await readWorkbook(bytes, 'f.xlsx')
    expect(result.rates!.length).toBe(MAX_RATES_ROWS)
    expect(result.ratesWarnings!.length).toBeGreaterThan(0)
  }, 30_000)

  it('500-row rates sheet → all 500 kept, no cap warning', async () => {
    const rows = Array.from({ length: 500 }, (_, i) => makeRateRow(`SC${i}`, `SM${i}`))
    const bytes = await makeRatesWorkbook(rows)
    const result = await readWorkbook(bytes, 'f.xlsx')
    expect(result.rates!.length).toBe(500)
    expect(result.ratesWarnings!.filter(w => /hơn.*500/i.test(w))).toHaveLength(0)
  }, 30_000)
})

describe('S2: strict decimal rate pattern (Suggestion 2)', () => {
  async function rateResult(cellValue: unknown, type: 'String' | 'Number') {
    const rows = [[{ value: '*', type: String }, { value: '*', type: String },
      { value: cellValue, type: type === 'String' ? String : Number },
      { value: 1, type: Number }, { value: 0, type: Number }]]
    const bytes = await makeRatesWorkbook(rows)
    return readWorkbook(bytes, 'f.xlsx')
  }

  it('S2a: blank string rate cell → warning (invalid, was silently 0)', async () => {
    const r = await rateResult('', 'String')
    expect(r.rates).toHaveLength(0)
    expect(r.ratesWarnings!.length).toBeGreaterThan(0)
  })

  it('S2b: "1e1" → warning (invalid, was 10)', async () => {
    const r = await rateResult('1e1', 'String')
    expect(r.rates).toHaveLength(0)
    expect(r.ratesWarnings!.length).toBeGreaterThan(0)
  })

  it('S2c: "0x10" → warning (invalid, was 16)', async () => {
    const r = await rateResult('0x10', 'String')
    expect(r.rates).toHaveLength(0)
    expect(r.ratesWarnings!.length).toBeGreaterThan(0)
  })

  it('valid integer "5" → accepted', async () => {
    const r = await rateResult('5', 'String')
    expect(r.rates!.length).toBe(1)
    expect(r.rates![0].rate1).toBe(5)
  })

  it('valid decimal "1.5" → accepted', async () => {
    const r = await rateResult('1.5', 'String')
    expect(r.rates!.length).toBe(1)
    expect(r.rates![0].rate1).toBe(1.5)
  })
})
