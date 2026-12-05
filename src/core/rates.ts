/**
 * Bonus-rate lookup, final-amount computation, and pairs-without-rate aggregation.
 * Wildcard precedence: exact → (sc,*) → (*,sm) → (*,*). Case-insensitive + trimmed.
 * Rounding: half away from zero (Dart `round()`). See plan.md #1.
 */
import type { BonusRate } from './types'

/** Canonical key for a BonusRate (the matched rate's seasonalCode,salesMethod). */
export function mkRateKey(r: BonusRate): string { return `${r.seasonalCode},${r.salesMethod}` }

/** Round half away from zero (matches Dart's num.round()). Values are always ≥ 0 in practice. */
export function roundHalf(n: number): number { return Math.sign(n) * Math.floor(Math.abs(n) + 0.5) }

/**
 * Build a pre-normalised Map for O(1) precedence lookups.
 * Key: `${sc_norm}\0${sm_norm}`. First valid row wins (duplicates already filtered at parse).
 * Returns the same BonusRate object references — `computeCustomerFinals` identity grouping is preserved.
 */
export function buildRateMap(rates: BonusRate[]): Map<string, BonusRate> {
  const m = new Map<string, BonusRate>()
  for (const r of rates) m.set(`${r.seasonalCode.trim().toLowerCase()}\0${r.salesMethod.trim().toLowerCase()}`, r)
  return m
}

/** O(1) precedence lookup: exact → (sc,*) → (*,sm) → (*,*). */
export function findRateFromMap(sc: string, sm: string, m: Map<string, BonusRate>): BonusRate | null {
  const s = sc.trim().toLowerCase(), v = sm.trim().toLowerCase()
  return m.get(`${s}\0${v}`) ?? m.get(`${s}\0*`) ?? m.get(`*\0${v}`) ?? m.get(`*\0*`) ?? null
}

/**
 * Find the best matching BonusRate for (seasonalCode, salesMethod).
 * Precedence: exact → (sc, *) → (*, sm) → (*, *). Returns null when no rate matches.
 * Kept for tests and small callers; hot paths should use buildRateMap + findRateFromMap.
 */
export function findRate(sc: string, sm: string, rates: BonusRate[]): BonusRate | null {
  return findRateFromMap(sc, sm, buildRateMap(rates))
}

/**
 * Compute per-customer final bonus amounts using BonusRate object identity for grouping
 * (avoids string-key collision for codes/methods that contain the separator character).
 * Groups rows by (customer, matched BonusRate), sums bonuses, applies roundHalf per group, then sums groups.
 * Returns an empty Map when rates is empty (no rates → no finals → parity maintained).
 */
export function computeCustomerFinals(
  rows: { customerCode: string; seasonalCode: string; salesMethod: string; bonus1: number; bonus2: number; bonus3: number }[],
  rates: BonusRate[],
): Map<string, { final1: number; final2: number; final3: number; finalTotal: number; rateKey: string | null }> {
  if (!rates.length) return new Map()
  const rateMap = buildRateMap(rates)
  type G = { rateToB: Map<BonusRate, { b1: number; b2: number; b3: number }> }
  const customers = new Map<string, G>()
  for (const row of rows) {
    const rate = findRateFromMap(row.seasonalCode, row.salesMethod, rateMap)
    if (!rate) continue
    let g = customers.get(row.customerCode)
    if (!g) { g = { rateToB: new Map() }; customers.set(row.customerCode, g) }
    let entry = g.rateToB.get(rate)
    if (!entry) { entry = { b1: 0, b2: 0, b3: 0 }; g.rateToB.set(rate, entry) }
    entry.b1 += row.bonus1; entry.b2 += row.bonus2; entry.b3 += row.bonus3
  }
  const result = new Map<string, { final1: number; final2: number; final3: number; finalTotal: number; rateKey: string | null }>()
  for (const [code, g] of customers) {
    let f1 = 0, f2 = 0, f3 = 0
    for (const [r, { b1, b2, b3 }] of g.rateToB) {
      f1 += roundHalf(b1 * r.rate1 / 100)
      f2 += roundHalf(b2 * r.rate2 / 100)
      f3 += roundHalf(b3 * r.rate3 / 100)
    }
    const rk = g.rateToB.size === 0 ? null : [...g.rateToB.keys()].map(r => mkRateKey(r)).join(';')
    result.set(code, { final1: f1, final2: f2, final3: f3, finalTotal: f1 + f2 + f3, rateKey: rk })
  }
  return result
}

/** Returns true when a row qualifies for rate-miss checking (all required fields present). */
export function isEligibleForRateCheck(r: { documentNumber: string | null; paymentPeriod: number | null; seasonalCode: string; salesMethod: string }): boolean {
  return !!(r.documentNumber?.trim()) && r.paymentPeriod !== null && r.paymentPeriod >= 0 && !!r.seasonalCode.trim() && !!r.salesMethod.trim()
}

/**
 * Group rows by (seasonalCode, salesMethod) for rows that have no matching rate.
 * Rows that fail isEligibleForRateCheck are skipped.
 * Returns an empty array when rates is empty (no rates → parity maintained).
 */
export function buildPairsWithoutRate(
  rows: { documentNumber: string | null; paymentPeriod: number | null; seasonalCode: string; salesMethod: string }[],
  rates: BonusRate[],
): { seasonalCode: string; salesMethod: string; rows: number }[] {
  if (!rates.length) return []
  const rateMap = buildRateMap(rates)
  const m = new Map<string, { seasonalCode: string; salesMethod: string; rows: number }>()
  for (const r of rows) {
    if (!isEligibleForRateCheck(r)) continue
    if (findRateFromMap(r.seasonalCode, r.salesMethod, rateMap) !== null) continue
    const k = `${r.seasonalCode}\0${r.salesMethod}`
    const e = m.get(k) ?? { seasonalCode: r.seasonalCode, salesMethod: r.salesMethod, rows: 0 }
    e.rows++; m.set(k, e)
  }
  return [...m.values()]
}
