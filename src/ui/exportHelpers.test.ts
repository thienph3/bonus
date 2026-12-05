/**
 * Tests for reconstructResult, extractMerges, parseRates, and parseMerges.
 * Covers: rates restored from meta, missing rates → undefined, merges, backward compat,
 * and Warning 2 (meta from D1 trusted without validation).
 */
import { describe, it, expect } from 'vitest'
import { reconstructResult, extractMerges, parseRates, parseMerges } from './exportHelpers'
import type { OpenRunResult } from '../api/client'
import type { BonusRate, Merge } from '../core/types'

function makeRun(metaExtra: Record<string, unknown> = {}, results: unknown[] = [], matching: unknown[] = []): OpenRunResult {
  return {
    info: { id: 'run-1', name: 'Test', period: '2024-01', createdAt: 0, summary: { rows: 0, customers: 0, totalBonus: 0, bonus1: 0, bonus2: 0, bonus3: 0, pushed: 0, consumed: 0, remaining: 0 }, chunks: { results: 0, matching: 0, meta: 0 } },
    results,
    matching,
    meta: { warnings: null, summaryRows: [], validationMessage: '', totals: null, ...metaExtra },
  }
}

const sampleRate: BonusRate = { seasonalCode: '*', salesMethod: '*', rate1: 1, rate2: 0.5, rate3: 0.2 }
const sampleMerge: Merge = { field: 'seasonalCode', from: ['vv001'], to: 'VV001' }

describe('reconstructResult', () => {
  it('rates is undefined when meta has no rates (backward compat)', () => {
    const result = reconstructResult(makeRun())
    expect(result.rates).toBeUndefined()
  })

  it('rates is undefined when meta.rates is an empty array', () => {
    const result = reconstructResult(makeRun({ rates: [] }))
    expect(result.rates).toBeUndefined()
  })

  it('rates is restored when meta.rates is non-empty', () => {
    const result = reconstructResult(makeRun({ rates: [sampleRate] }))
    expect(result.rates).toEqual([sampleRate])
  })

  it('restores multiple rates', () => {
    const r2: BonusRate = { seasonalCode: 'VV1', salesMethod: 'SM1', rate1: 2, rate2: 1, rate3: 0.5 }
    const result = reconstructResult(makeRun({ rates: [sampleRate, r2] }))
    expect(result.rates).toHaveLength(2)
    expect(result.rates![1]).toEqual(r2)
  })

  it('totals fallback when meta.totals is undefined', () => {
    const result = reconstructResult(makeRun())
    expect(result.totals).toEqual({ totalBonus: 0, pushed: 0, consumed: 0, remaining: 0, recon: true })
  })

  it('summary restored from meta.summaryRows', () => {
    const row = { customerCode: 'C1', customerName: 'N1', records: 5, bonus1: 100, bonus2: 50, bonus3: 10, totalBonus: 160 }
    const result = reconstructResult(makeRun({ summaryRows: [row] }))
    expect(result.summary).toHaveLength(1)
    expect(result.summary[0]).toMatchObject({ customerCode: 'C1' })
  })
})

describe('extractMerges', () => {
  it('returns undefined when meta has no merges', () => {
    expect(extractMerges(makeRun())).toBeUndefined()
  })

  it('returns undefined for empty merges array', () => {
    expect(extractMerges(makeRun({ merges: [] }))).toBeUndefined()
  })

  it('returns merges when present', () => {
    expect(extractMerges(makeRun({ merges: [sampleMerge] }))).toEqual([sampleMerge])
  })
})

describe('reconstructResult — reopen-then-export with rates', () => {
  it('reopened result carries rates so startExport can pass them to the worker', () => {
    // Simulate a saved run that had rates: rates in meta → reconstructed → present in result
    const run = makeRun({ rates: [sampleRate] })
    const result = reconstructResult(run)
    // The export message would include result.rates
    expect(result.rates?.length).toBe(1)
    expect(result.rates?.[0].rate1).toBe(1)
  })

  it('without rates in saved run, reopened result has undefined rates (parity)', () => {
    const run = makeRun({})
    const result = reconstructResult(run)
    expect(result.rates).toBeUndefined()
  })
})

// ---- Warning 2: parseRates and parseMerges validate untrusted meta from D1 ----

describe('parseRates — W2: validates untrusted meta from D1', () => {
  it('non-array → empty', () => { expect(parseRates('not-array')).toHaveLength(0) })
  it('null → empty', () => { expect(parseRates(null)).toHaveLength(0) })

  it('meta with out-of-range rate (rate1 = 150) → entry dropped, no crash', () => {
    const bad = [{ seasonalCode: '*', salesMethod: '*', rate1: 150, rate2: 0, rate3: 0 }]
    expect(parseRates(bad)).toHaveLength(0)
  })

  it('meta with negative rate → entry dropped', () => {
    const bad = [{ seasonalCode: '*', salesMethod: '*', rate1: -1, rate2: 0, rate3: 0 }]
    expect(parseRates(bad)).toHaveLength(0)
  })

  it('meta with Infinity rate → entry dropped', () => {
    const bad = [{ seasonalCode: '*', salesMethod: '*', rate1: Infinity, rate2: 0, rate3: 0 }]
    expect(parseRates(bad)).toHaveLength(0)
  })

  it('meta with string rate field → entry dropped', () => {
    const bad = [{ seasonalCode: '*', salesMethod: '*', rate1: '1', rate2: 0, rate3: 0 }]
    expect(parseRates(bad)).toHaveLength(0)
  })

  it('valid entry → preserved exactly', () => {
    const good = [{ seasonalCode: 'VV1', salesMethod: 'SM1', rate1: 1, rate2: 0.5, rate3: 0.2 }]
    const result = parseRates(good)
    expect(result).toHaveLength(1)
    expect(result[0]).toEqual(good[0])
  })

  it('huge array → capped at 500, no crash', () => {
    const big = Array.from({ length: 1000 }, (_, i) => ({ seasonalCode: `SC${i}`, salesMethod: 'SM', rate1: 1, rate2: 1, rate3: 1 }))
    expect(parseRates(big).length).toBe(500)
  })

  it('string longer than 1000 chars → entry dropped', () => {
    const bad = [{ seasonalCode: 'x'.repeat(1001), salesMethod: '*', rate1: 1, rate2: 0, rate3: 0 }]
    expect(parseRates(bad)).toHaveLength(0)
  })
})

describe('parseMerges — W2: validates untrusted meta from D1', () => {
  it('non-array → empty', () => { expect(parseMerges('not-array')).toHaveLength(0) })
  it('null → empty', () => { expect(parseMerges(null)).toHaveLength(0) })

  it('from: "notarray" (string not array) → entry dropped, no crash', () => {
    const bad = [{ field: 'seasonalCode', from: 'notarray', to: 'VV1' }]
    expect(parseMerges(bad)).toHaveLength(0)
  })

  it('from: 42 (number not array) → entry dropped', () => {
    const bad = [{ field: 'seasonalCode', from: 42, to: 'VV1' }]
    expect(parseMerges(bad)).toHaveLength(0)
  })

  it('invalid field name → entry dropped', () => {
    const bad = [{ field: 'unknown', from: ['a'], to: 'b' }]
    expect(parseMerges(bad)).toHaveLength(0)
  })

  it('valid merge → preserved', () => {
    const good = [{ field: 'seasonalCode', from: ['vv001', 'VV001'], to: 'VV001' }]
    const result = parseMerges(good)
    expect(result).toHaveLength(1)
    expect(result[0].field).toBe('seasonalCode')
    expect(result[0].from).toEqual(['vv001', 'VV001'])
  })

  it('huge array → capped at 150, no crash', () => {
    const big = Array.from({ length: 300 }, (_, i) => ({ field: 'branch', from: [`v${i}`], to: 'B' }))
    expect(parseMerges(big).length).toBe(150)
  })

  it('from entry longer than 1000 chars → that entry dropped from from[]', () => {
    const m = [{ field: 'branch', from: ['valid', 'x'.repeat(1001)], to: 'B' }]
    const result = parseMerges(m)
    expect(result[0].from).toEqual(['valid'])
  })
})
