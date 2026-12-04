import { test, expect } from 'vitest'
import { computeFifo, type FifoResultRow, type FifoDataRow } from './fifo'

function mkDec(id: string, did: string, bd: number, nd = 0): FifoResultRow {
  return { id, mainDataId: did, type: 0, bonusDecrease: bd, nonBonusDecrease: nd, bonusIncrease: 0, nonBonusIncrease: 0, paymentDueDate: null, paymentDueDate1: null, paymentDueDate2: null, paymentDueDate3: null }
}

function mkInc(id: string, did: string, bi: number, pdds: [number | null, number | null, number | null]): FifoResultRow {
  return { id, mainDataId: did, type: 1, bonusDecrease: 0, nonBonusDecrease: 0, bonusIncrease: bi, nonBonusIncrease: 0, paymentDueDate: null, paymentDueDate1: pdds[0], paymentDueDate2: pdds[1], paymentDueDate3: pdds[2] }
}

// All entries share group (CUST01, B01, DX23) unless overridden.
function mkMap(entries: [string, number | null, string][]): Map<string, FifoDataRow> {
  return new Map(entries.map(([id, docDate, docNum]) => [id, { customerCode: 'CUST01', branch: 'B01', seasonalCode: 'DX23', documentNumber: docNum, documentDate: docDate }]))
}

// T-090: decrease date <= pdd1 → bonus_1
test('T-090: tier 1 — decrease date 19732 <= pdd1 19737', () => {
  const rows = [mkDec('r1', 'd1', 60_000_000), mkInc('r2', 'd2', 100_000_000, [19737, 19742, 19747])]
  const dm = mkMap([['d1', 19732, 'DEC'], ['d2', null, 'INC']])
  const res = computeFifo(rows, dm)
  expect(res.matchingDetails[0]).toMatchObject({ amount: 60_000_000, tier: 'bonus_1' })
  expect(res.bonusUpdates.find(u => u.id === 'r2')).toMatchObject({ b1: 60_000_000, b2: 0, b3: 0 })
})

// T-091: decrease date > pdd1 AND <= pdd2 → bonus_2
test('T-091: tier 2 — decrease date 19738 > pdd1 19737, <= pdd2 19742', () => {
  const rows = [mkDec('r1', 'd1', 50_000_000), mkInc('r2', 'd2', 50_000_000, [19737, 19742, 19747])]
  const dm = mkMap([['d1', 19738, 'DEC'], ['d2', null, 'INC']])
  const res = computeFifo(rows, dm)
  expect(res.matchingDetails[0]).toMatchObject({ amount: 50_000_000, tier: 'bonus_2' })
  expect(res.bonusUpdates.find(u => u.id === 'r2')).toMatchObject({ b1: 0, b2: 50_000_000, b3: 0 })
})

// T-092: decrease date > pdd2 AND <= pdd3 → bonus_3
test('T-092: tier 3 — decrease date 19743 > pdd2 19742, <= pdd3 19747', () => {
  const rows = [mkDec('r1', 'd1', 30_000_000), mkInc('r2', 'd2', 30_000_000, [19737, 19742, 19747])]
  const dm = mkMap([['d1', 19743, 'DEC'], ['d2', null, 'INC']])
  const res = computeFifo(rows, dm)
  expect(res.matchingDetails[0]).toMatchObject({ amount: 30_000_000, tier: 'bonus_3' })
  expect(res.bonusUpdates.find(u => u.id === 'r2')).toMatchObject({ b1: 0, b2: 0, b3: 30_000_000 })
})

// T-093: decrease date > pdd3 → none
test('T-093: tier none — decrease date 19748 > pdd3 19747', () => {
  const rows = [mkDec('r1', 'd1', 20_000_000), mkInc('r2', 'd2', 20_000_000, [19737, 19742, 19747])]
  const dm = mkMap([['d1', 19748, 'DEC'], ['d2', null, 'INC']])
  const res = computeFifo(rows, dm)
  expect(res.matchingDetails[0]).toMatchObject({ tier: 'none' })
  expect(res.bonusUpdates.find(u => u.id === 'r2')).toMatchObject({ b1: 0, b2: 0, b3: 0 })
})

// T-094: non_bonus decrease → sub_type='non_bonus' → tier always 'none' even with pdd1 set
test('T-094: non_bonus decrease (bonusDec=0) forces tier=none', () => {
  const rows = [mkDec('r1', 'd1', 0, 40_000_000), mkInc('r2', 'd2', 20_000_000, [99999, null, null])]
  const dm = mkMap([['d1', 19732, 'DEC'], ['d2', null, 'INC']])
  const res = computeFifo(rows, dm)
  expect(res.matchingDetails[0]).toMatchObject({ tier: 'none' })
  expect(res.bonusUpdates.find(u => u.id === 'r2')).toMatchObject({ b1: 0, b2: 0, b3: 0 })
})

// T-100: partial consumption — stack item partially consumed, remainder stays on stack
test('T-100: partial consumption — 50M of 120M item consumed, 70M remains', () => {
  const rows = [mkDec('r1', 'd1', 120_000_000), mkInc('r2', 'd2', 50_000_000, [19737, null, null])]
  const dm = mkMap([['d1', 19732, 'DEC'], ['d2', null, 'INC']])
  const res = computeFifo(rows, dm)
  expect(res.matchingDetails[0]).toMatchObject({ amount: 50_000_000 })
  expect(res.totalPushed).toBe(120_000_000)
  expect(res.totalConsumed).toBe(50_000_000)
  expect(res.totalRemaining).toBe(70_000_000)
})

// T-101: group reset — different customerCode empties the stack before processing
test('T-101: group reset — CUST02 increase finds empty stack, no cross-group match', () => {
  const rows = [mkDec('r1', 'd1', 100_000_000), mkInc('r2', 'd2', 200_000_000, [99999, null, null])]
  const dm = new Map<string, FifoDataRow>([
    ['d1', { customerCode: 'CUST01', branch: 'B01', seasonalCode: 'DX23', documentNumber: 'DEC', documentDate: null }],
    ['d2', { customerCode: 'CUST02', branch: 'B01', seasonalCode: 'DX23', documentNumber: 'INC', documentDate: null }],
  ])
  const res = computeFifo(rows, dm)
  expect(res.matchingDetails).toHaveLength(0)
  expect(res.bonusUpdates.find(u => u.id === 'r2')).toMatchObject({ b1: 0, b2: 0, b3: 0 })
})

// T-102: nonBonusDecrease discard (B2) — when bonusDec > 0, nonBonusDec is silently dropped
test('T-102: B2 discard — bonusDec=80M, nonBonusDec=20M: totalPushed=80M only', () => {
  const rows = [mkDec('r1', 'd1', 80_000_000, 20_000_000)]
  const dm = mkMap([['d1', null, 'DEC']])
  const res = computeFifo(rows, dm)
  expect(res.totalPushed).toBe(80_000_000)
})

// T-103: reconciliation always-true (B1) — totalPushed === totalConsumed + totalRemaining
test('T-103: B1 reconciliation — recon is always true by construction', () => {
  const rows = [mkDec('r1', 'd1', 200_000_000), mkInc('r2', 'd2', 150_000_000, [null, null, null])]
  const dm = mkMap([['d1', null, 'DEC'], ['d2', null, 'INC']])
  const res = computeFifo(rows, dm)
  expect(res.totalPushed).toBe(200_000_000)
  expect(res.totalConsumed).toBe(150_000_000)
  expect(res.totalRemaining).toBe(50_000_000)
  expect(res.recon).toBe(true)
})
