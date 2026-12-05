/**
 * profileData — build a DataProfile from imported workbook data.
 * Pure, no DOM. See plan.md §2.
 */
import type { ImportData, MainRow, Level, BonusRate } from './types'
import { sortLevelsForMatching, findLevel } from './validate'
import { EPOCH_FALLBACK } from './dates'
import { buildPairsWithoutRate } from './rates'
import { computeQualityScore } from './qualityScore'

export interface ValueCount { value: string; count: number }
/** more = omitted distinct values; moreRows = rows from those omitted values */
export interface FieldStats { values: ValueCount[]; more: number; moreRows: number }
export interface LookAlikeGroup { normalized: string; spellings: { value: string; count: number }[]; spellingsMore: number }
export interface LookAlikeStats { groups: LookAlikeGroup[]; more: number }
export type TextFieldKey = 'seasonalCode' | 'salesMethod' | 'branch' | 'correspondingAccount' | 'paymentPeriod'
export type RequiredFieldKey = 'documentNumber' | 'documentDate' | 'paymentPeriod' | 'seasonalCode' | 'salesMethod' | 'customerCode' | 'branch'
export interface LevelCoverage {
  pairsWithNoLevel: { seasonalCode: string; salesMethod: string; rowCount: number }[]
  pairsWithNoLevelMore: number
  belowPeriodRows: { seasonalCode: string; salesMethod: string; rowCount: number }[]
  belowPeriodRowsMore: number
}
export interface DataProfile {
  rowCount: number; distinctCustomers: number; distinctBranches: number
  dateRange: { min: number | null; max: number | null }
  totalIncrease: number; totalDecrease: number
  fields: Record<TextFieldKey, FieldStats>
  emptyCounts: Record<RequiredFieldKey, number>
  lookAlikes: Record<TextFieldKey, LookAlikeStats>
  levelCoverage: LevelCoverage
  levelConfigSummary: { rowCount: number; seasonalCodes: string[]; seasonalCodesMore: number }
  holidaySummary: { count: number; dateRange: { min: number | null; max: number | null } }
  ratesFound?: number; noRateCount?: number; qualityScore?: 'green' | 'yellow' | 'red'; rates?: BonusRate[]
  pairsWithoutRate?: { seasonalCode: string; salesMethod: string; rows: number }[]; pairsWithoutRateMore?: number
  ratesWarnings?: string[]  // import warnings for invalid/duplicate bonus_rates rows
}

// === helpers ===

const CAP = 200
function inc(m: Map<string, number>, v: string) { m.set(v, (m.get(v) ?? 0) + 1) }

function buildFieldStats(counts: Map<string, number>): FieldStats {
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1])
  const overflow = sorted.slice(CAP)
  return {
    values: sorted.slice(0, CAP).map(([value, count]) => ({ value, count })),
    more: overflow.length,
    moreRows: overflow.reduce((s, [, c]) => s + c, 0),
  }
}

function normalize(s: string): string { return s.trim().replace(/\s+/g, ' ').toLowerCase() }

const SPELL_CAP = 10, GROUP_CAP = 50

function findLookAlikes(counts: Map<string, number>): LookAlikeStats {
  const g = new Map<string, Map<string, number>>()
  for (const [v, c] of counts) {
    const n = normalize(v); if (!g.has(n)) g.set(n, new Map()); g.get(n)!.set(v, c)
  }
  const all = [...g.entries()].filter(([, m]) => m.size > 1)
    .map(([normalized, m]) => {
      const spellings = [...m.entries()].map(([value, count]) => ({ value, count }))
      return { normalized, spellings: spellings.slice(0, SPELL_CAP), spellingsMore: Math.max(0, spellings.length - SPELL_CAP) }
    })
  return { groups: all.slice(0, GROUP_CAP), more: Math.max(0, all.length - GROUP_CAP) }
}

function buildLevelCoverage(rows: MainRow[], levels: Level[]): LevelCoverage {
  const sorted = sortLevelsForMatching(levels)
  const noLevelPairs = new Map<string, { seasonalCode: string; salesMethod: string; rowCount: number }>()
  const belowPairs = new Map<string, { seasonalCode: string; salesMethod: string; rowCount: number }>()
  for (const row of rows) {
    if (!row.documentNumber?.trim() || row.paymentPeriod === null || row.paymentPeriod < 0 ||
        !row.seasonalCode.trim() || !row.salesMethod.trim()) continue
    if (findLevel(row.seasonalCode, row.salesMethod, row.paymentPeriod, sorted) !== null) continue
    const pairExists = sorted.some(lv =>
      row.seasonalCode.toLowerCase() === lv.seasonalCode.toLowerCase() &&
      row.salesMethod.toLowerCase() === lv.salesMethod.toLowerCase()
    )
    const k = `${row.seasonalCode}\0${row.salesMethod}`
    const target = pairExists ? belowPairs : noLevelPairs
    const cur = target.get(k) ?? { seasonalCode: row.seasonalCode, salesMethod: row.salesMethod, rowCount: 0 }
    cur.rowCount++; target.set(k, cur)
  }
  const noPairs = [...noLevelPairs.values()]
  const belPairs = [...belowPairs.values()]
  return {
    pairsWithNoLevel: noPairs.slice(0, CAP),
    pairsWithNoLevelMore: Math.max(0, noPairs.length - CAP),
    belowPeriodRows: belPairs.slice(0, CAP),
    belowPeriodRowsMore: Math.max(0, belPairs.length - CAP),
  }
}

// === main ===

export function profileData(data: ImportData): DataProfile {
  const { mainRows, levels, holidays } = data
  const customers = new Set<string>(), branches = new Set<string>()
  let minDate: number | null = null, maxDate: number | null = null
  let totalIncrease = 0, totalDecrease = 0
  const fm: Record<TextFieldKey, Map<string, number>> = {
    seasonalCode: new Map(), salesMethod: new Map(), branch: new Map(),
    correspondingAccount: new Map(), paymentPeriod: new Map(),
  }
  const ec: Record<RequiredFieldKey, number> = {
    documentNumber: 0, documentDate: 0, paymentPeriod: 0,
    seasonalCode: 0, salesMethod: 0, customerCode: 0, branch: 0,
  }
  for (const r of mainRows) {
    customers.add(r.customerCode); branches.add(r.branch)
    // Dates on or before 1900-01-01 are placeholders (opening-balance rows use Excel serial 0), not real document dates.
    if (r.documentDate !== null && r.documentDate > EPOCH_FALLBACK) {
      if (minDate === null || r.documentDate < minDate) minDate = r.documentDate
      if (maxDate === null || r.documentDate > maxDate) maxDate = r.documentDate
    }
    totalIncrease += r.increase ?? 0; totalDecrease += r.decrease ?? 0
    inc(fm.seasonalCode, r.seasonalCode); inc(fm.salesMethod, r.salesMethod); inc(fm.branch, r.branch)
    if (r.correspondingAccount) inc(fm.correspondingAccount, r.correspondingAccount)
    if (r.paymentPeriod !== null) inc(fm.paymentPeriod, String(r.paymentPeriod))
    if (!r.documentNumber?.trim()) ec.documentNumber++
    if (r.documentDate === null) ec.documentDate++
    if (r.paymentPeriod === null) ec.paymentPeriod++
    if (!r.seasonalCode.trim()) ec.seasonalCode++
    if (!r.salesMethod.trim()) ec.salesMethod++
    if (!r.customerCode.trim()) ec.customerCode++
    if (!r.branch.trim()) ec.branch++
  }
  const keys: TextFieldKey[] = ['seasonalCode', 'salesMethod', 'branch', 'correspondingAccount', 'paymentPeriod']
  const fields = Object.fromEntries(keys.map(k => [k, buildFieldStats(fm[k])])) as Record<TextFieldKey, FieldStats>
  const lookAlikes = Object.fromEntries(keys.map(k => [k, findLookAlikes(fm[k])])) as Record<TextFieldKey, LookAlikeStats>
  const hs = [...holidays].sort((a, b) => a - b), allCodes = [...new Set(levels.map(l => l.seasonalCode))]
  const rates = data.rates ?? [], noRatePairs = buildPairsWithoutRate(mainRows, rates), noRateCount = noRatePairs.reduce((s, p) => s + p.rows, 0)
  const levelCoverage = buildLevelCoverage(mainRows, levels)
  const qualityScore = computeQualityScore({ pairsWithNoLevel: levelCoverage.pairsWithNoLevel.length, rowCount: mainRows.length, criticalEmptyCount: ec.documentNumber + ec.paymentPeriod + ec.seasonalCode + ec.salesMethod, hasLookAlikes: keys.some(k => lookAlikes[k].groups.length > 0), hasAnyEmpty: Object.values(ec).some(v => v > 0) })
  return {
    rowCount: mainRows.length, distinctCustomers: customers.size, distinctBranches: branches.size,
    dateRange: { min: minDate, max: maxDate }, totalIncrease, totalDecrease,
    fields, emptyCounts: ec, lookAlikes,
    levelCoverage,
    levelConfigSummary: { rowCount: levels.length, seasonalCodes: allCodes.slice(0, 50), seasonalCodesMore: Math.max(0, allCodes.length - 50) },
    holidaySummary: { count: holidays.length, dateRange: { min: hs[0] ?? null, max: hs[hs.length - 1] ?? null } },
    ratesFound: rates.length, noRateCount, qualityScore, rates: rates.length ? rates : undefined,
    pairsWithoutRate: noRatePairs.slice(0, CAP), pairsWithoutRateMore: Math.max(0, noRatePairs.length - CAP),
    ratesWarnings: data.ratesWarnings?.length ? data.ratesWarnings : undefined,
  }
}
