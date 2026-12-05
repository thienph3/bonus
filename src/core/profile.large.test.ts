// @vitest-environment node
/**
 * profileData — large-data bounds (look-alike group cap, spelling cap, seasonalCodes cap) and the date-range placeholder rule.
 */
import { describe, it, expect } from 'vitest'
import { profileData } from './profile'
import type { MainRow, Level, ImportData } from './types'

const baseRow = (): MainRow => ({
  sourceRow: 1, idx: null, documentDate: 19000, documentNumber: 'D001', description: null,
  correspondingAccount: null, increase: 1000, decrease: null, adjustIncrease: null, adjustDecrease: null,
  endAmount: null, seasonalCode: 'SC1', paymentPeriod: 30, customerCode: 'C001', customerName: null,
  branch: 'B01', code: null, salesMethod: 'SM1',
})
const baseLevel = (): Level => ({
  seasonalCode: 'SC1', salesMethod: 'SM1', paymentPeriod: 0,
  paymentPeriod1: 30, paymentPeriod2: 60, paymentPeriod3: 90,
  paymentDueDate1: null, paymentDueDate2: null, paymentDueDate3: null,
})
function makeData(mainRows: MainRow[], levels: Level[] = [baseLevel()]): ImportData {
  return { mainRows, levels, holidays: [], skipped: { main: 0, levels: 0 } }
}

describe('profileData — large bounds', () => {
  it('caps look-alike groups at 50 with more for > 1 000 pairs', () => {
    // 600 normalized groups, each with 2 spellings (Bn{i} and bn{i} both → bn{i})
    const rows: MainRow[] = []
    for (let i = 0; i < 600; i++) {
      rows.push({ ...baseRow(), sourceRow: 2 * i + 1, branch: `Bn${i}` })
      rows.push({ ...baseRow(), sourceRow: 2 * i + 2, branch: `bn${i}` })
    }
    const p = profileData(makeData(rows))
    expect(p.lookAlikes.branch.groups.length).toBe(50)
    expect(p.lookAlikes.branch.more).toBe(550)
  })

  it('caps spellings per group at 10 with spellingsMore ≥ 1', () => {
    // 11 spellings all normalizing to 'sm1' (varying case + surrounding spaces)
    const variants = ['sm1', 'SM1', 'Sm1', 'sM1', 'SM1 ', ' SM1', ' Sm1 ', ' sm1 ', 'sM1 ', ' sM1', '  SM1']
    const rows = variants.map((v, i) => ({ ...baseRow(), sourceRow: i + 1, salesMethod: v }))
    const p = profileData(makeData(rows))
    const grp = p.lookAlikes.salesMethod.groups.find(g => g.spellings.some(s => s.value === 'sm1'))
    expect(grp).toBeDefined()
    expect(grp!.spellings.length).toBe(10)
    expect(grp!.spellingsMore).toBe(1)
  })

  it('caps seasonalCodes at 50 with seasonalCodesMore', () => {
    const levels: Level[] = Array.from({ length: 55 }, (_, i) => ({ ...baseLevel(), seasonalCode: `SC${i}` }))
    const p = profileData(makeData([baseRow()], levels))
    expect(p.levelConfigSummary.seasonalCodes.length).toBe(50)
    expect(p.levelConfigSummary.seasonalCodesMore).toBe(5)
  })
})

describe('profileData — date range', () => {
  it('ignores placeholder dates on or before 1900-01-01 (opening-balance rows)', () => {
    const rows = [{ ...baseRow(), documentDate: -25568 }, { ...baseRow(), sourceRow: 2, documentDate: 19000 }]
    expect(profileData(makeData(rows)).dateRange).toEqual({ min: 19000, max: 19000 })
  })
})
