/**
 * WarningsPanel tests: opening_balance shown separately from invalid reasons.
 * See port-spec §9: opening_balance rows are a distinct category, not mixed into invalidReasons.
 */
import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import { ThemeProvider } from '@mui/material/styles'
import { theme } from '../theme'
import WarningsPanel from './WarningsPanel'
import type { PipelineResult } from '../core/pipeline'

function wrap(ui: React.ReactElement) {
  return render(<ThemeProvider theme={theme}>{ui}</ThemeProvider>)
}

type Warnings = PipelineResult['warnings']

describe('WarningsPanel — opening_balance shown separately', () => {
  it('opening_balance shown separately from invalid reasons', () => {
    const warnings: Warnings = {
      invalid: 1, openingBalance: 3,
      invalidReasons: [{ message: 'No matching level config', count: 1 }],
      duplicateDocNumbers: 0, duplicateDocs: [], skipped: { main: 0, levels: 0 },
    }
    wrap(<WarningsPanel warnings={warnings} />)

    // invalid reason shown — message translated to Vietnamese
    expect(screen.getByText(/không tìm được cấu hình mức thưởng/i)).toBeInTheDocument()

    // opening_balance shown separately (not mixed into invalid reasons)
    const obText = screen.getByText(/số dư đầu kỳ/i)
    expect(obText).toBeInTheDocument()
    expect(obText.textContent).toMatch(/3/)

    // They are separate elements, not merged
    const reasonEl = screen.getByText(/không tìm được cấu hình mức thưởng/i)
    expect(reasonEl).not.toBe(obText)
  })

  it('renders nothing when no warnings', () => {
    const warnings: Warnings = {
      invalid: 0, openingBalance: 0, invalidReasons: [],
      duplicateDocNumbers: 0, duplicateDocs: [], skipped: { main: 0, levels: 0 },
    }
    const { container } = wrap(<WarningsPanel warnings={warnings} />)
    expect(container.firstChild).toBeNull()
  })
})
