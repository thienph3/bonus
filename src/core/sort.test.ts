import { test, expect } from 'vitest'
import { sortResults, type SortResultRow, type SortDataRow } from './sort'

function mkRow(id: string, mid: string, type: 0 | 1 = 0, bd = 0): SortResultRow {
  return { id, mainDataId: mid, type, bonusDecrease: bd, nonBonusDecrease: 0, bonusIncrease: 0, nonBonusIncrease: 0, paymentDueDate: null, paymentDueDate1: null, paymentDueDate2: null, paymentDueDate3: null }
}

function mkData(cc: string, branch = 'B1', season = 'S1'): SortDataRow {
  return { customerCode: cc, branch, seasonalCode: season, documentNumber: null, documentDate: null }
}

// T-080: customerCode ASC sort
test('T-080: rows sort by customerCode ASC', () => {
  const rows = ['r1', 'r2', 'r3', 'r4'].map((id, i) => mkRow(id, `d${i + 1}`))
  const dm = new Map([
    ['d1', mkData('B')], ['d2', mkData('A')], ['d3', mkData('B')], ['d4', mkData('A')],
  ])
  const sorted = sortResults(rows, dm)
  expect(sorted.map(r => dm.get(r.mainDataId)!.customerCode)).toEqual(['A', 'A', 'B', 'B'])
})

// T-081: type ASC — decrease (0) sorts before increase (1) within same group
test('T-081: type=0 sorts before type=1 in same group', () => {
  const rows = [mkRow('r1', 'd1', 1), mkRow('r2', 'd2', 0)]
  const dm = new Map([['d1', mkData('A')], ['d2', mkData('A')]])
  const sorted = sortResults(rows, dm)
  expect(sorted[0].type).toBe(0)
  expect(sorted[1].type).toBe(1)
})

// T-082: bonusDecrease DESC — higher value sorts first when all earlier keys tie
test('T-082: bonusDecrease DESC: 100M row sorts before 50M row', () => {
  const rows = [mkRow('r1', 'd1', 0, 50_000_000), mkRow('r2', 'd2', 0, 100_000_000)]
  const dm = new Map([['d1', mkData('A')], ['d2', mkData('A')]])
  const sorted = sortResults(rows, dm)
  expect(sorted[0].bonusDecrease).toBe(100_000_000)
  expect(sorted[1].bonusDecrease).toBe(50_000_000)
})
