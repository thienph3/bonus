/**
 * OverviewView level coverage tests: pairs with no level, rows below period, config summary.
 * Split from Overview.test.tsx to keep each file ≤200 LOC.
 */
import { render, screen } from '@testing-library/react'
import { vi, describe, it, expect } from 'vitest'
import { ThemeProvider } from '@mui/material/styles'
import { theme } from '../../theme'
import OverviewView from './OverviewView'
import type { DataProfile } from '../../core/profile'

vi.mock('write-excel-file/browser', async () => import('write-excel-file/node'))

function makeProfile(overrides: Partial<DataProfile> = {}): DataProfile {
  return {
    rowCount: 100, distinctCustomers: 20, distinctBranches: 3,
    dateRange: { min: null, max: null }, totalIncrease: 1000, totalDecrease: 500,
    fields: {
      seasonalCode: { values: [{ value: 'VV001', count: 80 }], more: 0, moreRows: 0 },
      salesMethod: { values: [], more: 0, moreRows: 0 },
      branch: { values: [], more: 0, moreRows: 0 },
      correspondingAccount: { values: [], more: 0, moreRows: 0 },
      paymentPeriod: { values: [], more: 0, moreRows: 0 },
    },
    emptyCounts: { documentNumber: 0, documentDate: 0, paymentPeriod: 0, seasonalCode: 0, salesMethod: 0, customerCode: 0, branch: 0 },
    lookAlikes: {
      seasonalCode: { groups: [], more: 0 }, salesMethod: { groups: [], more: 0 },
      branch: { groups: [], more: 0 }, correspondingAccount: { groups: [], more: 0 }, paymentPeriod: { groups: [], more: 0 },
    },
    levelCoverage: { pairsWithNoLevel: [], pairsWithNoLevelMore: 0, belowPeriodRows: [], belowPeriodRowsMore: 0 },
    levelConfigSummary: { rowCount: 5, seasonalCodes: ['VV001'], seasonalCodesMore: 0 },
    holidaySummary: { count: 10, dateRange: { min: null, max: null } },
    ...overrides,
  }
}

function wrap(profile: DataProfile) {
  return render(
    <ThemeProvider theme={theme}>
      <OverviewView profile={profile} onCalculate={vi.fn()} onNewFile={vi.fn()} />
    </ThemeProvider>
  )
}

describe('OverviewView level coverage', () => {
  it('shows error alert for pairs with no level', () => {
    const profile = makeProfile({
      levelCoverage: {
        pairsWithNoLevel: [{ seasonalCode: 'VV001', salesMethod: 'DL', rowCount: 15 }],
        pairsWithNoLevelMore: 0, belowPeriodRows: [], belowPeriodRowsMore: 0,
      },
    })
    wrap(profile)
    expect(screen.getByText(/không có cấu hình mức thưởng/)).toBeInTheDocument()
    expect(screen.getByText(/VV001.*DL.*15|15.*VV001/)).toBeInTheDocument()
  })

  it('shows warning alert for rows below period', () => {
    const profile = makeProfile({
      levelCoverage: {
        pairsWithNoLevel: [], pairsWithNoLevelMore: 0,
        belowPeriodRows: [{ seasonalCode: 'VV002', salesMethod: 'TT', rowCount: 7 }],
        belowPeriodRowsMore: 0,
      },
    })
    wrap(profile)
    expect(screen.getByText(/thấp hơn mọi mức/)).toBeInTheDocument()
    expect(screen.getByText(/VV002.*TT.*7|7.*VV002/)).toBeInTheDocument()
  })

  it('shows level config and holiday summary', () => {
    wrap(makeProfile())
    expect(screen.getByText(/Cấu hình mức thưởng.*5 dòng/)).toBeInTheDocument()
    expect(screen.getByText(/Ngày lễ.*10 ngày/)).toBeInTheDocument()
  })
})
