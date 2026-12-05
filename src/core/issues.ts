/**
 * buildIssueRows — produce one IssueRow per data-quality problem for the CKTT_can_sua.xlsx export.
 * Problems: missing required field, no level, below period, look-alike spelling, no discount rate.
 * See plan.md #2.
 */
import type { ImportData, MainRow, Level, BonusRate } from './types'
import { sortLevelsForMatching, findLevel } from './validate'
import { buildRateMap, findRateFromMap, isEligibleForRateCheck } from './rates'

export interface IssueRow {
  sourceRow: number
  customerCode: string
  documentNumber: string | null
  field: string
  value: string
  problem: string
}

// ---- helpers ----

const normalize = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase()

/** Rows missing any required field value. */
function collectMissing(rows: MainRow[]): IssueRow[] {
  const out: IssueRow[] = []
  const checks: Array<[string, (r: MainRow) => boolean, (r: MainRow) => string]> = [
    ['document_number',  (r) => !r.documentNumber?.trim(),  () => ''],
    ['payment_period',   (r) => r.paymentPeriod === null,    () => ''],
    ['seasonal_code',    (r) => !r.seasonalCode.trim(),      () => ''],
    ['sales_method',     (r) => !r.salesMethod.trim(),       () => ''],
  ]
  for (const r of rows) {
    for (const [field, test, val] of checks) {
      if (test(r)) out.push({ sourceRow: r.sourceRow, customerCode: r.customerCode, documentNumber: r.documentNumber, field, value: val(r), problem: 'Thiếu trường bắt buộc' })
    }
  }
  return out
}

/** Rows where the (seasonalCode, salesMethod) pair has no matching level at all. */
function collectNoLevel(rows: MainRow[], levels: Level[]): IssueRow[] {
  const sorted = sortLevelsForMatching(levels)
  const out: IssueRow[] = []
  const pairExists = (sc: string, sm: string) => sorted.some((lv) => sc.toLowerCase() === lv.seasonalCode.toLowerCase() && sm.toLowerCase() === lv.salesMethod.toLowerCase())
  for (const r of rows) {
    if (!r.documentNumber?.trim() || r.paymentPeriod === null || r.paymentPeriod < 0 || !r.seasonalCode.trim() || !r.salesMethod.trim()) continue
    if (findLevel(r.seasonalCode, r.salesMethod, r.paymentPeriod, sorted) !== null) continue
    const noLevel = !pairExists(r.seasonalCode, r.salesMethod)
    out.push({ sourceRow: r.sourceRow, customerCode: r.customerCode, documentNumber: r.documentNumber,
      field: noLevel ? 'seasonal_code/sales_method' : 'payment_period',
      value: noLevel ? `${r.seasonalCode}/${r.salesMethod}` : String(r.paymentPeriod),
      problem: noLevel ? 'Không có cấu hình cấp độ cho cặp này' : 'Kỳ hạn thấp hơn mọi cấp độ',
    })
  }
  return out
}

/** Rows whose field value is a non-canonical spelling within a look-alike group (suggesting the canonical). */
function collectLookAlikes(rows: MainRow[]): IssueRow[] {
  const fields: Array<{ key: 'seasonalCode' | 'salesMethod' | 'branch'; label: string }> = [
    { key: 'seasonalCode', label: 'seasonal_code' },
    { key: 'salesMethod', label: 'sales_method' },
    { key: 'branch', label: 'branch' },
  ]
  const out: IssueRow[] = []
  for (const { key, label } of fields) {
    const counts = new Map<string, number>()
    for (const r of rows) counts.set(r[key], (counts.get(r[key]) ?? 0) + 1)
    // Group by normalized value
    const groups = new Map<string, string[]>()  // normalized → spellings[]
    for (const v of counts.keys()) { const n = normalize(v); if (!groups.has(n)) groups.set(n, []); groups.get(n)!.push(v) }
    // For each group with > 1 spelling, canonical = most frequent
    for (const spellings of groups.values()) {
      if (spellings.length < 2) continue
      const canonical = spellings.sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0))[0]
      for (const r of rows) {
        if (r[key] !== canonical && normalize(r[key]) === normalize(canonical))
          out.push({ sourceRow: r.sourceRow, customerCode: r.customerCode, documentNumber: r.documentNumber, field: label, value: r[key], problem: `Cách viết giống: gợi ý "${canonical}"` })
      }
    }
  }
  return out
}

/** Valid rows whose (seasonalCode, salesMethod) pair has no matching bonus rate. */
function collectNoRate(rows: MainRow[], rates: BonusRate[]): IssueRow[] {
  if (!rates.length) return []
  const rateMap = buildRateMap(rates)
  return rows
    .filter(r => isEligibleForRateCheck(r) && findRateFromMap(r.seasonalCode, r.salesMethod, rateMap) === null)
    .map(r => ({ sourceRow: r.sourceRow, customerCode: r.customerCode, documentNumber: r.documentNumber,
      field: 'seasonal_code/sales_method', value: `${r.seasonalCode}/${r.salesMethod}`, problem: 'Không có tỷ lệ % chiết khấu' }))
}

/** Build the full issue list from imported data. Used by export_issues in the web worker. */
export function buildIssueRows(data: ImportData): IssueRow[] {
  return [
    ...collectMissing(data.mainRows),
    ...collectNoLevel(data.mainRows, data.levels),
    ...collectLookAlikes(data.mainRows),
    ...collectNoRate(data.mainRows, data.rates ?? []),
  ]
}
