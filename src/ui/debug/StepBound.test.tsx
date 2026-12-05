/**
 * StepList bounded rendering: stack views show at most 50 items + "+K khoản khác" notice.
 */
import { render, screen } from '@testing-library/react'
import { vi, describe, it, expect } from 'vitest'
import { ThemeProvider } from '@mui/material/styles'
import { theme } from '../../theme'
import StepList from './StepList'
import type { TraceStep } from '../../core/trace'
import type { StackItem } from '../../core/fifo'

vi.mock('write-excel-file/browser', async () => import('write-excel-file/node'))

function makeItems(n: number): StackItem[] {
  return Array.from({ length: n }, (_, i) => ({ sub_type: 'bonus' as const, amount: 1000, date: 19000, doc: `D${i}` }))
}

const SK = { customerCode: 'C1', branch: 'B1', seasonalCode: 'SC1', type: 0 as const,
  paymentDueDate: 0, bonusDecrease: 0, nonBonusDecrease: 0, bonusIncrease: 0, nonBonusIncrease: 0 }

function makeStep(overrides: Partial<TraceStep> = {}): TraceStep {
  return {
    sourceRow: 1, sortedIdx: 0, documentNumber: 'DEC001', documentDate: null,
    type: 0, bonusDecrease: 1000, nonBonusDecrease: 0, bonusIncrease: 0, nonBonusIncrease: 0,
    paymentDueDate: 0, paymentDueDate1: null, paymentDueDate2: null, paymentDueDate3: null, sortKey: SK,
    stackBefore: [], stackBeforeMore: 0, stackBeforeTotal: 0,
    stackAfter: makeItems(50), stackAfterMore: 7, stackAfterTotal: 57_000,
    matches: [], matchesMore: 0, bonus1: 0, bonus2: 0, bonus3: 0,
    ...overrides,
  }
}

function wrap(steps: TraceStep[]) {
  return render(<ThemeProvider theme={theme}><StepList steps={steps} /></ThemeProvider>)
}

describe('StepList — bounded rendering', () => {
  it('renders ≤ 50 stack items and "+K khoản khác (tổng X)" notice', () => {
    wrap([makeStep()])
    // 50 stack item lines rendered by StackView (each has [T] D<n>)
    const stackLines = screen.getAllByText(/^\[T\] D\d/)
    expect(stackLines.length).toBeLessThanOrEqual(50)
    // "+7 khoản khác" notice
    expect(screen.getByText(/7 khoản khác/)).toBeInTheDocument()
    expect(screen.getByText(/tổng.*57/)).toBeInTheDocument()
  })

  it('shows "+K lần đối trừ khác" when matchesMore > 0', () => {
    const step = makeStep({
      type: 1, bonusIncrease: 1000, bonusDecrease: 0,
      stackBefore: makeItems(10), stackBeforeMore: 0, stackBeforeTotal: 10_000,
      stackAfter: [], stackAfterMore: 0, stackAfterTotal: 0,
      matches: [{ decreaseDoc: 'D0', decreaseDate: 19000, amount: 1000, tier: 'bonus_1', tierReason: 'mốc 1' }],
      matchesMore: 3,
    })
    wrap([step])
    expect(screen.getByText(/3 lần đối trừ khác/)).toBeInTheDocument()
  })

  it('no "+K khoản khác" when more = 0', () => {
    wrap([makeStep({ stackAfter: makeItems(5), stackAfterMore: 0, stackAfterTotal: 5_000 })])
    expect(screen.queryByText(/khoản khác/)).not.toBeInTheDocument()
  })
})
