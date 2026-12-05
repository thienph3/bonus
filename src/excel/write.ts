/**
 * buildExportWorkbook — build the 3-sheet (or more) export xlsx.
 * Uses write-excel-file/browser. Node tests mock this import with write-excel-file/node.
 * See docs/port-spec.md §10 and plan.md #1 (rates), #6 (merges).
 */
import writeExcelFile from 'write-excel-file/browser'
import type { Cell, Sheet } from 'write-excel-file/node'
import type { MainRow, BonusRate, Merge } from '../core/types'
import type { PipelineRow } from '../core/pipeline'
import { strCell } from './escape'
import { summaryHeaders, buildSummaryRows } from './writeSummary'
import { findRate } from '../core/rates'

export { exportFileName } from './fileName'

// ---- exported input types -------------------------------------------
export interface ExportRow extends MainRow {
  type: number | null; paymentDueDate: number | null
  bonusDecrease: number | null; nonBonusDecrease: number | null
  bonusIncrease: number | null; nonBonusIncrease: number | null
  paymentDueDate1: number | null; paymentDueDate2: number | null; paymentDueDate3: number | null
  bonus1: number | null; bonus2: number | null; bonus3: number | null
  calculateStatus: string; calculateMessage: string; originalIdx: number
  rateKey: string | null
}
export interface MatchingDetailRow {
  increaseDoc: string; decreaseDoc: string; decreaseDate: number | null; amount: number; tier: string
}

// ---- cell helpers (never emit Formula type) -------------------------
const sc = (v: string | null | undefined): Cell =>
  v !== null && v !== undefined && v !== '' ? strCell(v) : null
const nc = (v: number | null | undefined): Cell =>
  v !== null && v !== undefined ? { value: v, type: Number } : null
const dc = (v: number | null | undefined): Cell =>
  v !== null && v !== undefined ? { value: new Date(v * 86_400_000), type: Date, format: 'dd/mm/yyyy' } : null

// ---- sheet headers ---------------------------------------------------
const MATCHING_HDR = ['increase_doc','decrease_doc','decrease_date','amount','bonus_tier']
const RESULT_BASE_HDR = [
  'idx','document_date','document_number','description','corresponding_account',
  'increase','decrease','adjust_increase','adjust_decrease','end_amount',
  'seasonal_code','payment_period','customer_code','customer_name','branch','code','sales_method',
  'type','payment_due_date','bonus_decrease','non_bonus_decrease','bonus_increase','non_bonus_increase',
  'payment_due_date_1','payment_due_date_2','payment_due_date_3','bonus_1','bonus_2','bonus_3',
  'calculate_status','calculate_message',
]

function rowToResult(r: ExportRow, rates: BonusRate[] | null): Cell[] {
  const base = [
    nc(r.idx), dc(r.documentDate), sc(r.documentNumber), sc(r.description),
    sc(r.correspondingAccount), nc(r.increase), nc(r.decrease),
    nc(r.adjustIncrease), nc(r.adjustDecrease), nc(r.endAmount),
    sc(r.seasonalCode), nc(r.paymentPeriod), sc(r.customerCode),
    sc(r.customerName), sc(r.branch), sc(r.code), sc(r.salesMethod),
    nc(r.type), dc(r.paymentDueDate), nc(r.bonusDecrease), nc(r.nonBonusDecrease),
    nc(r.bonusIncrease), nc(r.nonBonusIncrease),
    dc(r.paymentDueDate1), dc(r.paymentDueDate2), dc(r.paymentDueDate3),
    nc(r.bonus1), nc(r.bonus2), nc(r.bonus3), sc(r.calculateStatus), sc(r.calculateMessage),
  ]
  if (!rates) return base
  const rate = findRate(r.seasonalCode, r.salesMethod, rates)
  return [...base, nc(rate?.rate1 ?? null), nc(rate?.rate2 ?? null), nc(rate?.rate3 ?? null)]
}

/** Convert a PipelineRow (which carries all input fields) to an ExportRow. */
export function pipelineRowToExport(r: PipelineRow): ExportRow {
  return {
    sourceRow: r.sourceRow, idx: r.idx, documentDate: r.documentDate,
    documentNumber: r.documentNumber, description: r.description,
    correspondingAccount: r.correspondingAccount,
    increase: r.increase, decrease: r.decrease,
    adjustIncrease: r.adjustIncrease, adjustDecrease: r.adjustDecrease, endAmount: r.endAmount,
    seasonalCode: r.seasonalCode, paymentPeriod: r.paymentPeriod,
    customerCode: r.customerCode, customerName: r.customerName,
    branch: r.branch, code: r.code, salesMethod: r.salesMethod,
    type: r.type, paymentDueDate: r.paymentDueDate,
    bonusDecrease: r.bonusDecrease, nonBonusDecrease: r.nonBonusDecrease,
    bonusIncrease: r.bonusIncrease, nonBonusIncrease: r.nonBonusIncrease,
    paymentDueDate1: r.paymentDueDate1, paymentDueDate2: r.paymentDueDate2, paymentDueDate3: r.paymentDueDate3,
    bonus1: r.bonus1, bonus2: r.bonus2, bonus3: r.bonus3,
    calculateStatus: r.calculateStatus, calculateMessage: r.calculateMessage,
    originalIdx: r.originalIdx, rateKey: r.rateKey ?? null,
  }
}

/** Build a 3-sheet export workbook, plus optional Merges sheet when merges provided. */
export async function buildExportWorkbook(
  rows: ExportRow[],
  matchingDetails: MatchingDetailRow[],
  period: string,
  options?: { rates?: BonusRate[]; merges?: Merge[] },
) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) throw new Error('Invalid period: must be YYYY-MM')
  const sorted = [...rows].sort((a, b) => a.originalIdx - b.originalIdx)
  const hdr = (cols: string[]): Cell[] => cols.map((h) => strCell(h))
  const rates = options?.rates ?? []
  const ratesOrNull = rates.length ? rates : null
  const resultHdr = ratesOrNull ? [...RESULT_BASE_HDR, 'rate_1', 'rate_2', 'rate_3'] : RESULT_BASE_HDR
  const sheets: Sheet<Blob>[] = [
    { sheet: 'Summary', data: [summaryHeaders(!!ratesOrNull), ...buildSummaryRows(sorted, rates)] },
    { sheet: 'Result',  data: [hdr(resultHdr), ...sorted.map((r) => rowToResult(r, ratesOrNull))] },
    { sheet: 'Matching Detail', data: [hdr(MATCHING_HDR), ...matchingDetails.map((m) => [sc(m.increaseDoc), sc(m.decreaseDoc), dc(m.decreaseDate), nc(m.amount), sc(m.tier)])] },
  ]
  const merges = options?.merges ?? []
  if (merges.length) {
    const mergeHdr = hdr(['field', 'from', 'to'])
    const mergeRows = merges.flatMap((m) => m.from.map((f) => [sc(m.field), sc(f), sc(m.to)] as Cell[]))
    sheets.push({ sheet: 'Merges', data: [mergeHdr, ...mergeRows] })
  }
  return writeExcelFile(sheets)
}
