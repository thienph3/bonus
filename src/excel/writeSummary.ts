/**
 * buildSummarySheet — per-customer Summary rows, optionally with final bonus columns when rates exist.
 * Reuses computeCustomerFinals from core/rates to avoid duplicating the grouping logic.
 * See docs/port-spec.md §10.2 and plan.md #1.
 */
import type { Cell } from 'write-excel-file/node'
import type { BonusRate } from '../core/types'
import { computeCustomerFinals } from '../core/rates'
import { strCell } from './escape'

const sc = (v: string | null | undefined): Cell =>
  v !== null && v !== undefined && v !== '' ? strCell(v) : null
const nc = (v: number | null | undefined): Cell =>
  v !== null && v !== undefined ? { value: v, type: Number } : null

export type SummaryInputRow = {
  customerCode: string; customerName: string | null; bonus1: number | null; bonus2: number | null; bonus3: number | null
  seasonalCode: string; salesMethod: string; rateKey?: string | null
}

/** Headers for the Summary sheet — base 7 columns + 5 extra when rates provided. */
export function summaryHeaders(withRates: boolean): Cell[] {
  const base = ['customer_code','customer_name','records','bonus_1','bonus_2','bonus_3','total_bonus'].map(h => strCell(h))
  if (!withRates) return base
  return [...base, ...['rate_key','final_bonus_1','final_bonus_2','final_bonus_3','final_total'].map(h => strCell(h))]
}

/**
 * Build Summary rows from ExportRow array.
 * When rates are provided, final bonus columns are appended via computeCustomerFinals.
 */
export function buildSummaryRows(rows: SummaryInputRow[], rates: BonusRate[]): Cell[][] {
  type G = { name: string; count: number; b1: number; b2: number; b3: number }
  const groups = new Map<string, G>()
  for (const r of rows) {
    let g = groups.get(r.customerCode)
    if (!g) { g = { name: r.customerName ?? '', count: 0, b1: 0, b2: 0, b3: 0 }; groups.set(r.customerCode, g) }
    g.count++; g.b1 += r.bonus1 ?? 0; g.b2 += r.bonus2 ?? 0; g.b3 += r.bonus3 ?? 0
  }
  // computeCustomerFinals groups by BonusRate identity (no string-key collision) and returns empty Map when rates is empty
  const finals = computeCustomerFinals(
    rows.map(r => ({ customerCode: r.customerCode, seasonalCode: r.seasonalCode, salesMethod: r.salesMethod, bonus1: r.bonus1 ?? 0, bonus2: r.bonus2 ?? 0, bonus3: r.bonus3 ?? 0 })),
    rates,
  )
  return [...groups.entries()]
    .sort((a, b) => (b[1].b1+b[1].b2+b[1].b3) - (a[1].b1+a[1].b2+a[1].b3))
    .map(([code, g]) => {
      const base = [sc(code), sc(g.name), nc(g.count), nc(g.b1), nc(g.b2), nc(g.b3), nc(g.b1+g.b2+g.b3)]
      if (!rates.length) return base
      const f = finals.get(code)
      return [...base, sc(f?.rateKey ?? null), nc(f?.final1 ?? null), nc(f?.final2 ?? null), nc(f?.final3 ?? null), nc(f?.finalTotal ?? null)]
    })
}
