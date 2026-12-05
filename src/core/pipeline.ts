/**
 * runPipeline — orchestrates parse→validate→build→sort→FIFO→totals.
 * Pure: no DOM. See plan.md "Pipeline" and docs/port-spec.md §3–§9.
 */
import type { ImportData, BonusRate } from './types'
import { preValidate } from './preValidate'
import { validateAndMap } from './validate'
import { buildResultRows } from './buildResults'
import { sortResults } from './sort'
import { computeFifo, type MatchingDetail } from './fifo'
import { buildRateMap, findRateFromMap, mkRateKey, computeCustomerFinals } from './rates'

export type { MatchingDetail }
export interface PipelineRow {
  id: string; mainDataId: string; originalIdx: number; sourceRow: number
  sortedIdx?: number | null
  type: -1 | 0 | 1
  bonusDecrease: number; nonBonusDecrease: number; bonusIncrease: number; nonBonusIncrease: number
  paymentDueDate: number; paymentDueDate1: number|null; paymentDueDate2: number|null; paymentDueDate3: number|null
  bonus1: number; bonus2: number; bonus3: number; rateKey?: string | null
  calculateStatus: 'valid'|'invalid'|'opening_balance'; calculateMessage: string
  // MainRow input fields needed by the Result sheet (port-spec §10.1)
  idx: number|null; customerCode: string; customerName: string|null; branch: string
  seasonalCode: string; documentNumber: string|null; documentDate: number|null
  description: string|null; correspondingAccount: string|null
  increase: number|null; decrease: number|null
  adjustIncrease: number|null; adjustDecrease: number|null; endAmount: number|null
  paymentPeriod: number|null; code: string|null; salesMethod: string
}

export interface PipelineResult {
  rows: PipelineRow[]
  matchingDetails: MatchingDetail[]
  totals: { totalBonus: number; pushed: number; consumed: number; remaining: number; recon: boolean }
  warnings: {
    invalid: number; openingBalance: number
    invalidReasons: { message: string; count: number }[]
    duplicateDocNumbers: number; duplicateDocs: string[]
    skipped: { main: number; levels: number }
  }
  summary: { customerCode: string; customerName: string; records: number; bonus1: number; bonus2: number; bonus3: number; totalBonus: number
             final1?: number | null; final2?: number | null; final3?: number | null; finalTotal?: number | null; rateKey?: string | null }[]
  validationMessage: string
  rates?: BonusRate[]
}

function buildWarnings(rows: PipelineRow[], report: ReturnType<typeof preValidate>['report'], skipped: ImportData['skipped']) {
  let invalid = 0, openingBalance = 0
  const reasons = new Map<string, number>()
  for (const r of rows) {
    if (r.calculateStatus === 'invalid') { invalid++; reasons.set(r.calculateMessage, (reasons.get(r.calculateMessage) ?? 0) + 1) }
    if (r.calculateStatus === 'opening_balance') openingBalance++
  }
  return {
    invalid, openingBalance,
    invalidReasons: [...reasons.entries()].map(([message, count]) => ({ message, count })).sort((a, b) => b.count - a.count),
    duplicateDocNumbers: report.duplicateDocNumbers, duplicateDocs: report.duplicateDocs, skipped,
  }
}

function buildSummary(rows: PipelineRow[]) {
  type G = { name: string; count: number; b1: number; b2: number; b3: number }
  const m = new Map<string, G>()
  for (const r of rows) {
    const g = m.get(r.customerCode) ?? { name: r.customerName ?? '', count: 0, b1: 0, b2: 0, b3: 0 }
    g.count++; g.b1 += r.bonus1; g.b2 += r.bonus2; g.b3 += r.bonus3
    m.set(r.customerCode, g)
  }
  return [...m.entries()]
    .map(([customerCode, g]) => ({
      customerCode, customerName: g.name, records: g.count, bonus1: g.b1, bonus2: g.b2, bonus3: g.b3, totalBonus: g.b1 + g.b2 + g.b3,
    }))
    .sort((a, b) => b.totalBonus - a.totalBonus)
}

/**
 * Run the full calculation pipeline synchronously.
 * @param data - parsed workbook from readWorkbook
 * @param onProgress - optional progress callback (step 1-7, message)
 */
export function runPipeline(data: ImportData, onProgress?: (step: number, message: string) => void): PipelineResult {
  const { mainRows, levels, holidays, skipped } = data
  const hs = new Set(holidays)
  onProgress?.(1, 'Kiểm tra sơ bộ dữ liệu…')
  const { report, message: validationMessage } = preValidate(mainRows)
  onProgress?.(2, 'Kiểm tra và khớp cấp độ…')
  const validated = validateAndMap(mainRows, levels)
  onProgress?.(3, 'Tính loại và ngày hạn…')
  const resultRows = buildResultRows(mainRows, validated, hs)

  // Build PipelineRows with simple stable IDs
  const rates = data.rates ?? []
  const rateMap = buildRateMap(rates)
  const rows: PipelineRow[] = resultRows.map((rr, i) => {
    const mr = mainRows[i]
    const rt = rates.length ? findRateFromMap(mr.seasonalCode, mr.salesMethod, rateMap) : null
    return {
      id: `r${i}`, mainDataId: `r${i}`, originalIdx: i, sourceRow: rr.sourceRow,
      sortedIdx: null,
      type: rr.type, bonusDecrease: rr.bonusDecrease, nonBonusDecrease: rr.nonBonusDecrease,
      bonusIncrease: rr.bonusIncrease, nonBonusIncrease: rr.nonBonusIncrease,
      paymentDueDate: rr.paymentDueDate, paymentDueDate1: rr.paymentDueDate1,
      paymentDueDate2: rr.paymentDueDate2, paymentDueDate3: rr.paymentDueDate3,
      bonus1: 0, bonus2: 0, bonus3: 0, rateKey: rt ? mkRateKey(rt) : null,
      calculateStatus: rr.calculateStatus, calculateMessage: rr.calculateMessage,
      idx: mr.idx, customerCode: mr.customerCode, customerName: mr.customerName,
      branch: mr.branch, seasonalCode: mr.seasonalCode, documentNumber: mr.documentNumber,
      documentDate: mr.documentDate,
      description: mr.description, correspondingAccount: mr.correspondingAccount,
      increase: mr.increase, decrease: mr.decrease,
      adjustIncrease: mr.adjustIncrease, adjustDecrease: mr.adjustDecrease, endAmount: mr.endAmount,
      paymentPeriod: mr.paymentPeriod, code: mr.code, salesMethod: mr.salesMethod,
    }
  })

  onProgress?.(4, 'Sắp xếp hàng hợp lệ…')
  // Filter and sort valid type 0/1 rows (port-spec §7)
  const validRows = rows.filter((r): r is PipelineRow & { type: 0 | 1 } => r.calculateStatus === 'valid' && r.type > -1)
  const dataMap = new Map(mainRows.map((mr, i) => [`r${i}`, { customerCode: mr.customerCode, branch: mr.branch, seasonalCode: mr.seasonalCode, documentNumber: mr.documentNumber, documentDate: mr.documentDate }]))
  const sortedValid = sortResults(validRows, dataMap)
  // Assign sortedIdx via id lookup (sortResults returns SortResultRow[], not PipelineRow[])
  const idToRow = new Map(rows.map(r => [r.id, r]))
  sortedValid.forEach((r, i) => { idToRow.get(r.id)!.sortedIdx = i })

  onProgress?.(5, 'Tính FIFO và thưởng…')
  const fifoResult = computeFifo(sortedValid, dataMap)

  // Merge bonus updates back into rows (O(1) lookup via Map)
  const rowById = new Map(rows.map(r => [r.id, r]))
  for (const { id, b1, b2, b3 } of fifoResult.bonusUpdates) {
    const r = rowById.get(id)
    if (r) { r.bonus1 = b1; r.bonus2 = b2; r.bonus3 = b3 }
  }

  onProgress?.(6, 'Tổng hợp kết quả…')
  // Same definitions as calculate_service.dart `calculate` stats (bug B1 kept): pushed = sum of bonusDecrease +
  // nonBonusDecrease over valid decrease rows (not the FIFO-pushed amount), consumed = total bonus, remaining = the
  // difference, so the reconciliation indicator is always true.
  const pushed = sortedValid.filter((r) => r.type === 0).reduce((s, r) => s + r.bonusDecrease + r.nonBonusDecrease, 0)
  const consumed = fifoResult.totalBonus
  const totals = { totalBonus: fifoResult.totalBonus, pushed, consumed, remaining: pushed - consumed, recon: true }

  onProgress?.(7, 'Hoàn tất.')
  const summary = buildSummary(rows)
  const finalMap = computeCustomerFinals(rows.map((r) => ({ customerCode: r.customerCode, seasonalCode: r.seasonalCode, salesMethod: r.salesMethod, bonus1: r.bonus1, bonus2: r.bonus2, bonus3: r.bonus3 })), rates)
  for (const s of summary) { const f = finalMap.get(s.customerCode); if (f) Object.assign(s, f) }
  return { rows, matchingDetails: fifoResult.matchingDetails, totals, warnings: buildWarnings(rows, report, skipped), summary, validationMessage, rates: rates.length ? rates : undefined }
}
