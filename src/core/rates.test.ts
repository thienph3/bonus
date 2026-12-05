// @vitest-environment node
/**
 * Tests for bonus-rate lookup, rounding, and final-amount computation.
 * See plan.md #1 (Test strategy: rates).
 */
import { vi, describe, it, expect, beforeAll } from 'vitest'
vi.mock('read-excel-file/web-worker', async () => import('read-excel-file/node'))
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readWorkbook } from '../excel/read'
import { runPipeline } from './pipeline'
import { findRate, mkRateKey, roundHalf, computeCustomerFinals, buildPairsWithoutRate, isEligibleForRateCheck } from './rates'
import type { BonusRate } from './types'

const r = (sc: string, sm: string, r1: number, r2: number, r3: number): BonusRate =>
  ({ seasonalCode: sc, salesMethod: sm, rate1: r1, rate2: r2, rate3: r3 })

// ---- roundHalf ----
describe('roundHalf', () => {
  it('rounds 0.5 up', () => { expect(roundHalf(0.5)).toBe(1) })
  it('rounds 0.4 down', () => { expect(roundHalf(0.4)).toBe(0) })
  it('rounds 2.5 up', () => { expect(roundHalf(2.5)).toBe(3) })
  it('handles 0', () => { expect(roundHalf(0)).toBe(0) })
  it('handles negative (guarded)', () => { expect(roundHalf(-0.5)).toBe(-1) })
})

// ---- findRate ----
describe('findRate — precedence and case/space', () => {
  const rates: BonusRate[] = [
    r('*', '*',    0, 0, 0),   // wildcard both
    r('*', 'bán', 1, 1, 1),   // wildcard sc
    r('vv1', '*', 2, 2, 2),   // wildcard sm
    r('vv1', 'bán', 3, 3, 3), // exact
  ]

  it('exact pair wins over all wildcards', () => {
    expect(findRate('VV1', 'Bán', rates)?.rate1).toBe(3)
  })
  it('(sc, *) wins over (*, sm) and (*,*)', () => {
    expect(findRate('VV1', 'other', rates)?.rate1).toBe(2)
  })
  it('(*, sm) wins over (*,*)', () => {
    expect(findRate('other', 'bán', rates)?.rate1).toBe(1)
  })
  it('(*,*) is returned when nothing else matches', () => {
    expect(findRate('other', 'other', rates)?.rate1).toBe(0)
  })
  it('returns null when no rates', () => {
    expect(findRate('VV1', 'Bán', [])).toBeNull()
  })
  it('case-insensitive and trimmed matching', () => {
    expect(findRate(' VV1 ', ' BÁN ', rates)?.rate1).toBe(3)
  })
})

// ---- mkRateKey ----
describe('mkRateKey', () => {
  it('formats key as seasonalCode,salesMethod', () => {
    expect(mkRateKey(r('VV1', 'Bán mặt', 0, 0, 0))).toBe('VV1,Bán mặt')
    expect(mkRateKey(r('*', '*', 0, 0, 0))).toBe('*,*')
  })
})

// ---- computeCustomerFinals ----
describe('computeCustomerFinals', () => {
  it('returns empty map when rates is empty', () => {
    expect(computeCustomerFinals([{ customerCode: 'C1', seasonalCode: 'SC', salesMethod: 'SM', bonus1: 100, bonus2: 50, bonus3: 10 }], []).size).toBe(0)
  })
  it('computes final amounts with roundHalf', () => {
    // 1000 * 1/100 = 10, 500 * 0.5/100 = 2.5 → 3, 200 * 0.2/100 = 0.4 → 0
    const rows = [{ customerCode: 'C1', seasonalCode: '*', salesMethod: '*', bonus1: 1000, bonus2: 500, bonus3: 200 }]
    const rates = [r('*', '*', 1, 0.5, 0.2)]
    const m = computeCustomerFinals(rows, rates)
    expect(m.get('C1')).toEqual({ final1: 10, final2: 3, final3: 0, finalTotal: 13, rateKey: '*,*' })
  })
  it('rounds half away from zero: 1250 * 1/100 = 12.5 → 13', () => {
    const rows = [{ customerCode: 'C1', seasonalCode: '*', salesMethod: '*', bonus1: 1250, bonus2: 0, bonus3: 0 }]
    const rates = [r('*', '*', 1, 0, 0)]
    expect(computeCustomerFinals(rows, rates).get('C1')?.final1).toBe(13)
  })
  it('rows with no matching rate are skipped (contribute 0)', () => {
    const rows = [{ customerCode: 'C1', seasonalCode: 'SC_NOMATCH', salesMethod: 'SM_NOMATCH', bonus1: 1000, bonus2: 0, bonus3: 0 }]
    const rates = [r('VV1', 'SM1', 1, 0, 0)]
    expect(computeCustomerFinals(rows, rates).get('C1')?.final1 ?? 0).toBe(0)
  })
  it('groups by rate identity and sums per group before rounding', () => {
    const rows = [
      { customerCode: 'C1', seasonalCode: 'VV1', salesMethod: 'Bán', bonus1: 100, bonus2: 0, bonus3: 0 },
      { customerCode: 'C1', seasonalCode: 'other', salesMethod: 'other', bonus1: 200, bonus2: 0, bonus3: 0 },
    ]
    const rates = [r('VV1', 'Bán', 1, 0, 0), r('*', '*', 1, 0, 0)]
    const finals = computeCustomerFinals(rows, rates).get('C1')!
    // round(100 * 1/100) + round(200 * 1/100) = 1 + 2 = 3
    expect(finals.final1).toBe(3)
    expect(finals.rateKey).toContain('VV1,Bán')
    expect(finals.rateKey).toContain('*,*')
  })
  it('does not collide for comma-containing codes ("A,B","C") vs ("A","B,C")', () => {
    const finals = computeCustomerFinals(
      [{ customerCode: 'C1', seasonalCode: 'A,B', salesMethod: 'C', bonus1: 100, bonus2: 0, bonus3: 0 },
       { customerCode: 'C2', seasonalCode: 'A', salesMethod: 'B,C', bonus1: 100, bonus2: 0, bonus3: 0 }],
      [r('A,B', 'C', 10, 0, 0), r('A', 'B,C', 20, 0, 0)])
    expect(finals.get('C1')?.final1).toBe(10); expect(finals.get('C2')?.final1).toBe(20)
  })
})

// ---- buildPairsWithoutRate ----
describe('buildPairsWithoutRate', () => {
  const mkRow = (sc: string, sm: string, doc = 'D1', pp: number | null = 30) =>
    ({ documentNumber: doc, paymentPeriod: pp, seasonalCode: sc, salesMethod: sm })

  it('returns empty array when rates is empty (parity)', () => {
    expect(buildPairsWithoutRate([mkRow('SC1', 'SM1')], [])).toHaveLength(0)
  })

  it('returns empty array when all rows have a matching rate', () => {
    const rates = [r('*', '*', 1, 0, 0)]
    expect(buildPairsWithoutRate([mkRow('SC1', 'SM1'), mkRow('SC2', 'SM2')], rates)).toHaveLength(0)
  })

  it('groups rows by (sc, sm) and counts them', () => {
    const rates = [r('SC1', 'SM1', 1, 0, 0)]
    const rows = [mkRow('SC2', 'SM2'), mkRow('SC2', 'SM2'), mkRow('SC3', 'SM1')]
    const pairs = buildPairsWithoutRate(rows, rates)
    expect(pairs).toHaveLength(2)
    const sc2 = pairs.find(p => p.seasonalCode === 'SC2' && p.salesMethod === 'SM2')
    expect(sc2?.rows).toBe(2)
  })

  it('skips rows with no documentNumber or null paymentPeriod', () => {
    const rates = [r('SC1', 'SM1', 1, 0, 0)]
    const rows = [mkRow('SC2', 'SM2', '', 30), mkRow('SC2', 'SM2', 'D1', null)]
    expect(buildPairsWithoutRate(rows, rates)).toHaveLength(0)
  })

  it('noRateCount derived from result matches total rows', () => {
    const rates = [r('SC1', 'SM1', 1, 0, 0)]
    const rows = [mkRow('SC2', 'SM2'), mkRow('SC2', 'SM2'), mkRow('SC3', 'SM3')]
    const pairs = buildPairsWithoutRate(rows, rates)
    const total = pairs.reduce((s, p) => s + p.rows, 0)
    expect(total).toBe(3)
  })
})

// ---- isEligibleForRateCheck ----
describe('isEligibleForRateCheck', () => {
  const baseR = { documentNumber: 'D1', paymentPeriod: 30, seasonalCode: 'SC1', salesMethod: 'SM1' }
  it('returns true for a complete row', () => { expect(isEligibleForRateCheck(baseR)).toBe(true) })
  it('returns false when documentNumber is empty', () => { expect(isEligibleForRateCheck({ ...baseR, documentNumber: '' })).toBe(false) })
  it('returns false when paymentPeriod is null', () => { expect(isEligibleForRateCheck({ ...baseR, paymentPeriod: null })).toBe(false) })
  it('returns false when paymentPeriod is negative', () => { expect(isEligibleForRateCheck({ ...baseR, paymentPeriod: -1 })).toBe(false) })
  it('returns false when seasonalCode is blank', () => { expect(isEligibleForRateCheck({ ...baseR, seasonalCode: ' ' })).toBe(false) })
  it('returns false when salesMethod is blank', () => { expect(isEligibleForRateCheck({ ...baseR, salesMethod: '' })).toBe(false) })
})

// ---- PipelineResult carries rates ----
describe('runPipeline carries rates in result', () => {
  it('result.rates is undefined when no rates in importData', async () => {
    const bytes = new Uint8Array(readFileSync(join(process.cwd(), 'data', 'input.xlsx')))
    const data = await readWorkbook(bytes, 'input.xlsx')
    const result = runPipeline(data)
    expect(result.rates).toBeUndefined()
  })

  it('result.rates equals importData.rates when rates provided', async () => {
    const bytes = new Uint8Array(readFileSync(join(process.cwd(), 'data', 'input.xlsx')))
    const data = await readWorkbook(bytes, 'input.xlsx')
    const rateRows = [r('*', '*', 1, 0.5, 0.2)]
    const result = runPipeline({ ...data, rates: rateRows })
    expect(result.rates).toEqual(rateRows)
  })
})
describe('flutter formula equality on data/input.xlsx with *,* row', () => {
  let summary: ReturnType<typeof runPipeline>['summary']

  beforeAll(async () => {
    const bytes = new Uint8Array(readFileSync(join(process.cwd(), 'data', 'input.xlsx')))
    // Add a single *,* rate: 1%, 0.5%, 0.2%
    const data = await readWorkbook(bytes, 'input.xlsx')
    const dataWithRate = { ...data, rates: [r('*', '*', 1, 0.5, 0.2)] }
    summary = runPipeline(dataWithRate).summary
  }, 120_000)

  it('final = roundHalf(totalBonus_N * rate_N / 100) for each customer (flutter formula)', () => {
    // With a single *,* rate all rows match the same key → groups collapse to one per customer
    expect(summary.length).toBeGreaterThan(0)
    expect(summary.some(s => (s.finalTotal ?? 0) > 0)).toBe(true)
    for (const s of summary) {
      // Skip only customers where all bonuses are genuinely zero (correctly yields finals of 0)
      if (s.bonus1 === 0 && s.bonus2 === 0 && s.bonus3 === 0) continue
      const exp1 = roundHalf(s.bonus1 * 1 / 100)
      const exp2 = roundHalf(s.bonus2 * 0.5 / 100)
      const exp3 = roundHalf(s.bonus3 * 0.2 / 100)
      expect(s.final1).toBe(exp1)
      expect(s.final2).toBe(exp2)
      expect(s.final3).toBe(exp3)
      expect(s.finalTotal).toBe(exp1 + exp2 + exp3)
    }
  })
})
