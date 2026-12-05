// @vitest-environment node
/**
 * Large-trace test: 3,000 decreases + 2,000 increases for one customer.
 * Asserts snapshot lengths ≤ 50, exact totals, correct bonus computation, and < 5 s runtime.
 */
import { describe, it, expect } from 'vitest'
import { traceCustomer } from './trace'
import type { PipelineRow } from './pipeline'
import { epochDay } from './dates'

function makeRow(overrides: Partial<PipelineRow>): PipelineRow {
  return {
    id: 'r0', mainDataId: 'r0', originalIdx: 0, sourceRow: 1, sortedIdx: 0,
    type: 1, bonusDecrease: 0, nonBonusDecrease: 0, bonusIncrease: 100_000, nonBonusIncrease: 0,
    paymentDueDate: epochDay(2024, 1, 31), paymentDueDate1: epochDay(2024, 1, 15),
    paymentDueDate2: epochDay(2024, 1, 31), paymentDueDate3: epochDay(2024, 2, 28),
    bonus1: 0, bonus2: 0, bonus3: 0, rateKey: null, calculateStatus: 'valid', calculateMessage: '',
    idx: null, customerCode: 'C001', customerName: null, branch: 'B01', seasonalCode: 'SC1',
    documentNumber: 'INC001', documentDate: null, description: null, correspondingAccount: null,
    increase: 100_000, decrease: null, adjustIncrease: 100_000, adjustDecrease: null, endAmount: null,
    paymentPeriod: 30, code: null, salesMethod: 'SM1',
    ...overrides,
  }
}

const DEC_DATE = epochDay(2024, 1, 5)
const DUE1 = epochDay(2024, 1, 15)
const N_DEC = 3_000, DEC_AMT = 1_000
const N_INC = 2_000, INC_AMT = 1_500

function buildRows(): PipelineRow[] {
  const rows: PipelineRow[] = []
  for (let i = 0; i < N_DEC; i++)
    rows.push(makeRow({ id: `d${i}`, sortedIdx: i, type: 0,
      bonusDecrease: DEC_AMT, bonusIncrease: 0, nonBonusIncrease: 0,
      documentNumber: `DEC${i}`, documentDate: DEC_DATE,
      increase: null, decrease: DEC_AMT, adjustIncrease: null, adjustDecrease: DEC_AMT }))
  for (let i = 0; i < N_INC; i++)
    rows.push(makeRow({ id: `i${i}`, sortedIdx: N_DEC + i, type: 1,
      bonusIncrease: INC_AMT, bonusDecrease: 0, nonBonusDecrease: 0,
      documentNumber: `INC${i}`, documentDate: null,
      paymentDueDate1: DUE1, paymentDueDate2: null, paymentDueDate3: null,
      increase: INC_AMT, decrease: null, adjustIncrease: INC_AMT, adjustDecrease: null }))
  return rows
}

describe('traceCustomer — large (5 000 rows)', () => {
  const start = performance.now()
  const trace = traceCustomer(buildRows(), 'C001')
  const elapsed = performance.now() - start
  const steps = trace.groups[0].steps
  const decSteps = steps.filter(s => s.type === 0)
  const incSteps = steps.filter(s => s.type === 1)

  it('runs in under 5 s', () => { expect(elapsed).toBeLessThan(5_000) })

  it('step counts correct', () => {
    expect(decSteps.length).toBe(N_DEC)
    expect(incSteps.length).toBe(N_INC)
  })

  it('every snapshot length ≤ 50', () => {
    for (const s of steps) {
      expect(s.stackBefore.length).toBeLessThanOrEqual(50)
      expect(s.stackAfter.length).toBeLessThanOrEqual(50)
    }
  })

  it('stackBeforeTotal and stackAfterTotal exact for decrease steps', () => {
    for (let i = 0; i < decSteps.length; i++) {
      expect(decSteps[i].stackBeforeTotal).toBe(i * DEC_AMT)
      expect(decSteps[i].stackAfterTotal).toBe((i + 1) * DEC_AMT)
    }
  })

  it('stackBeforeTotal and stackAfterTotal exact for increase steps', () => {
    const totalDec = N_DEC * DEC_AMT
    for (let j = 0; j < incSteps.length; j++) {
      expect(incSteps[j].stackBeforeTotal).toBe(totalDec - j * INC_AMT)
      expect(incSteps[j].stackAfterTotal).toBe(totalDec - (j + 1) * INC_AMT)
    }
  })

  it('replayed bonus1 sum equals total decrease (all tier=bonus_1)', () => {
    expect(incSteps.reduce((a, s) => a + s.bonus1, 0)).toBe(N_DEC * DEC_AMT)
  })

  it('stackBeforeMore is correct at boundary (step 50 → 0, step 51 → 1)', () => {
    expect(decSteps[50].stackBefore.length).toBe(50)
    expect(decSteps[50].stackBeforeMore).toBe(0)
    expect(decSteps[51].stackBefore.length).toBe(50)
    expect(decSteps[51].stackBeforeMore).toBe(1)
  })
})
