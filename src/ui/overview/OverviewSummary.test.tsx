/**
 * OverviewSummary — rates table and pairsWithoutRate list.
 * Tests that the new DataProfile fields are rendered correctly.
 */
import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import { ThemeProvider } from '@mui/material/styles'
import { theme } from '../../theme'
import OverviewSummary from './OverviewSummary'
import type { DataProfile } from '../../core/profile'
import type { BonusRate } from '../../core/types'

function makeProfile(overrides: Partial<DataProfile> = {}): DataProfile {
  return {
    rowCount: 10, distinctCustomers: 2, distinctBranches: 1,
    dateRange: { min: null, max: null }, totalIncrease: 0, totalDecrease: 0,
    fields: { seasonalCode: { values: [], more: 0, moreRows: 0 }, salesMethod: { values: [], more: 0, moreRows: 0 }, branch: { values: [], more: 0, moreRows: 0 }, correspondingAccount: { values: [], more: 0, moreRows: 0 }, paymentPeriod: { values: [], more: 0, moreRows: 0 } },
    emptyCounts: { documentNumber: 0, documentDate: 0, paymentPeriod: 0, seasonalCode: 0, salesMethod: 0, customerCode: 0, branch: 0 },
    lookAlikes: { seasonalCode: { groups: [], more: 0 }, salesMethod: { groups: [], more: 0 }, branch: { groups: [], more: 0 }, correspondingAccount: { groups: [], more: 0 }, paymentPeriod: { groups: [], more: 0 } },
    levelCoverage: { pairsWithNoLevel: [], pairsWithNoLevelMore: 0, belowPeriodRows: [], belowPeriodRowsMore: 0 },
    levelConfigSummary: { rowCount: 0, seasonalCodes: [], seasonalCodesMore: 0 },
    holidaySummary: { count: 0, dateRange: { min: null, max: null } },
    ...overrides,
  }
}

function wrap(profile: DataProfile) {
  return render(<ThemeProvider theme={theme}><OverviewSummary profile={profile} /></ThemeProvider>)
}

const rate1: BonusRate = { seasonalCode: '*', salesMethod: '*', rate1: 1, rate2: 0.5, rate3: 0.2 }
const rate2: BonusRate = { seasonalCode: 'VV1', salesMethod: 'SM1', rate1: 2, rate2: 1, rate3: 0.5 }

describe('OverviewSummary — rates table', () => {
  it('shows rates table heading when rates array is non-empty', () => {
    wrap(makeProfile({ ratesFound: 1, rates: [rate1] }))
    expect(screen.getByText('Tỷ lệ % chiết khấu')).toBeInTheDocument()
  })

  it('shows each rate row with seasonalCode, salesMethod and rate values', () => {
    wrap(makeProfile({ ratesFound: 2, rates: [rate1, rate2] }))
    expect(screen.getByText('VV1')).toBeInTheDocument()
    expect(screen.getByText('SM1')).toBeInTheDocument()
    // wildcard row
    const starCells = screen.getAllByText('*')
    expect(starCells.length).toBeGreaterThanOrEqual(2)
  })

  it('does not show rates table when rates is undefined', () => {
    wrap(makeProfile({ ratesFound: 0 }))
    expect(screen.queryByText('Tỷ lệ % chiết khấu')).not.toBeInTheDocument()
  })

  it('does not show rates table when rates is empty', () => {
    wrap(makeProfile({ ratesFound: 0, rates: [] }))
    expect(screen.queryByText('Tỷ lệ % chiết khấu')).not.toBeInTheDocument()
  })
})

describe('OverviewSummary — pairsWithoutRate list', () => {
  it('shows the pairs table when pairsWithoutRate has entries', () => {
    wrap(makeProfile({
      ratesFound: 1, rates: [rate1],
      pairsWithoutRate: [{ seasonalCode: 'SC2', salesMethod: 'SM2', rows: 5 }],
      pairsWithoutRateMore: 0,
    }))
    expect(screen.getByText(/không có tỷ lệ/)).toBeInTheDocument()
    expect(screen.getByText('SC2')).toBeInTheDocument()
    expect(screen.getByText('SM2')).toBeInTheDocument()
  })

  it('shows overflow footer when pairsWithoutRateMore > 0', () => {
    wrap(makeProfile({
      ratesFound: 1, rates: [rate1],
      pairsWithoutRate: [{ seasonalCode: 'SC2', salesMethod: 'SM2', rows: 3 }],
      pairsWithoutRateMore: 7,
    }))
    expect(screen.getByText(/còn.*7.*cặp/)).toBeInTheDocument()
  })

  it('does not show pairs table when pairsWithoutRate is undefined', () => {
    wrap(makeProfile({ ratesFound: 1, rates: [rate1] }))
    expect(screen.queryByText(/không có tỷ lệ/)).not.toBeInTheDocument()
  })

  it('does not show pairs table when pairsWithoutRate is empty', () => {
    wrap(makeProfile({ ratesFound: 1, rates: [rate1], pairsWithoutRate: [], pairsWithoutRateMore: 0 }))
    expect(screen.queryByText(/Cặp.*không có tỷ lệ/)).not.toBeInTheDocument()
  })
})

describe('OverviewSummary — ratesWarnings', () => {
  it('shows warning messages when ratesWarnings is non-empty', () => {
    wrap(makeProfile({ ratesWarnings: ['bonus_rates dòng 2: giá trị tỷ lệ không hợp lệ'] }))
    expect(screen.getByText('bonus_rates dòng 2: giá trị tỷ lệ không hợp lệ')).toBeInTheDocument()
  })

  it('shows multiple warnings', () => {
    wrap(makeProfile({ ratesWarnings: ['cảnh báo 1', 'cảnh báo 2'] }))
    expect(screen.getByText('cảnh báo 1')).toBeInTheDocument()
    expect(screen.getByText('cảnh báo 2')).toBeInTheDocument()
  })

  it('shows nothing when ratesWarnings is undefined', () => {
    wrap(makeProfile())
    expect(screen.queryByText(/bonus_rates/)).not.toBeInTheDocument()
  })
})
