/**
 * Tests for workerState — verifies that export_issues uses confirmed-merge data (W2).
 * Core assertion: buildIssueRows on getActiveData() after a merge no longer lists
 * merged spellings as look-alike problems; using getStoredData() (unmerged) would fail.
 * Also confirms calculate's applyMerges and export_issues' getActiveData agree.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { setState, setMerged, getActiveData, getStoredData, resetState } from './workerState'
import { buildIssueRows } from '../core/issues'
import { applyMerges } from '../core/merge'
import type { ImportData, Merge } from '../core/types'

function makeData(seasonalCodes: string[]): ImportData {
  return {
    mainRows: seasonalCodes.map((seasonalCode, i) => ({
      sourceRow: i + 2, idx: null, documentDate: null, documentNumber: 'D1',
      description: null, correspondingAccount: null, increase: null, decrease: null,
      adjustIncrease: null, adjustDecrease: null, endAmount: null,
      seasonalCode, paymentPeriod: 30, customerCode: 'C1', customerName: null,
      branch: 'B1', code: null, salesMethod: 'SM1',
    })),
    levels: [], holidays: [], skipped: { main: 0, levels: 0 },
  }
}

const MERGE: Merge = { field: 'seasonalCode', from: ['hethu2024'], to: 'HETHU2024' }

// ---- state management ----
describe('workerState — state management', () => {
  beforeEach(() => { resetState() })

  it('after setState, getActiveData and getStoredData both return stored data', () => {
    const data = makeData(['X'])
    setState(data)
    expect(getActiveData()).toBe(data)
    expect(getStoredData()).toBe(data)
  })

  it('after setMerged, getActiveData returns merged; getStoredData still returns original', () => {
    const original = makeData(['X'])
    const merged = makeData(['Y'])
    setState(original)
    setMerged(merged)
    expect(getActiveData()).toBe(merged)
    expect(getStoredData()).toBe(original)
  })

  it('new setState clears the merged state', () => {
    const data = makeData(['X'])
    setState(data)
    setMerged(makeData(['Y']))
    setState(data)
    expect(getActiveData()).toBe(data)  // current was cleared by setState
  })

  it('after resetState, both accessors return null', () => {
    setState(makeData(['X']))
    resetState()
    expect(getActiveData()).toBeNull()
    expect(getStoredData()).toBeNull()
  })
})

// ---- W2: export_issues uses merged data (the fix under test) ----
describe('workerState — export_issues reflects confirmed merges (W2)', () => {
  beforeEach(() => { resetState() })

  it('buildIssueRows on getActiveData after merge has no look-alike for merged spellings', () => {
    setState(makeData(['HETHU2024', 'hethu2024', 'hethu2024']))
    setMerged(applyMerges(getStoredData()!, [MERGE]))
    const issues = buildIssueRows(getActiveData()!)
    expect(issues.filter(i => i.problem.includes('Cách viết giống'))).toHaveLength(0)
  })

  it('buildIssueRows on getStoredData (unmerged) still shows look-alike issues', () => {
    setState(makeData(['HETHU2024', 'hethu2024', 'hethu2024']))
    setMerged(applyMerges(getStoredData()!, [MERGE]))
    // Verify the test would fail if we mistakenly used storedData instead of getActiveData()
    const issuesFromStored = buildIssueRows(getStoredData()!)
    expect(issuesFromStored.filter(i => i.problem.includes('Cách viết giống')).length).toBeGreaterThan(0)
  })

  it('calculate (applyMerges on stored) and export_issues (getActiveData) use the same merged data', () => {
    const data = makeData(['HETHU2024', 'hethu2024', 'hethu2024'])
    setState(data)
    const calculateData = applyMerges(getStoredData()!, [MERGE])  // what 'calculate' would use
    setMerged(calculateData)
    const exportData = getActiveData()!  // what 'export_issues' uses
    expect(exportData.mainRows.map(r => r.seasonalCode))
      .toEqual(calculateData.mainRows.map(r => r.seasonalCode))
  })
})
