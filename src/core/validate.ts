/**
 * validateAndMap — exact port of calculate_validator.dart `validateAndMap`.
 * See docs/port-spec.md §4.
 */

import type { MainRow, Level } from './types';
import { dartSort } from './dartSort';

/** Result of validating one row and matching it to a level. */
export interface ValidateResult {
  status: 'valid' | 'invalid';
  /** Error message(s) or duplicate warning, empty string when valid with no duplicate. */
  message: string;
  /** The matched Level object, or null if the row is invalid / no level matched. */
  level: Level | null;
}

/** UTF-16 code-unit order, like Dart's `String.compareTo` (not locale-aware). */
const cu = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Sort levels: seasonalCode ASC → salesMethod ASC → paymentPeriod DESC (port-spec §4.1), with Dart's sort algorithm so
 * tied levels keep the Dart app's order (the first matching level wins).
 */
function sortedCopy(levels: Level[]): Level[] {
  const out = [...levels];
  dartSort(out, (a, b) => cu(a.seasonalCode, b.seasonalCode) || cu(a.salesMethod, b.salesMethod) || b.paymentPeriod - a.paymentPeriod);
  return out;
}

/** Build the set of duplicate composite keys (port-spec §4.3). */
function buildDuplicateSet(rows: MainRow[]): Set<string> {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const doc = row.documentNumber?.trim();
    if (!doc) continue;
    const k = `${row.customerCode}|${row.branch}|${row.seasonalCode}|${doc}`;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const dupes = new Set<string>();
  for (const [k, v] of counts) if (v > 1) dupes.add(k);
  return dupes;
}

/**
 * Validate one row and find its matching level.
 * Error conditions are checked in the exact order of the Dart source (port-spec §4.2).
 */
function validateRow(
  row: MainRow,
  sorted: Level[],
  dupeKeys: Set<string>,
): ValidateResult {
  const errors: string[] = [];
  if (!row.documentNumber?.trim()) errors.push('Document number is empty');
  if (row.paymentPeriod === null) errors.push('Payment period is null');
  if (row.paymentPeriod !== null && row.paymentPeriod < 0) errors.push('Payment period must be >= 0');
  if (!row.seasonalCode.trim()) errors.push('Missing seasonal_code');
  if (!row.salesMethod.trim()) errors.push('Missing sales_method');

  if (errors.length > 0) return { status: 'invalid', message: errors.join('; '), level: null };

  const sc = row.seasonalCode.toLowerCase();
  const sm = row.salesMethod.toLowerCase();
  const pp = row.paymentPeriod ?? 0;
  for (const lv of sorted) {
    if (sc === lv.seasonalCode.toLowerCase() && sm === lv.salesMethod.toLowerCase() && pp >= lv.paymentPeriod) {
      // Matched — append duplicate warning if applicable (port-spec §4.3)
      let msg = '';
      const doc = row.documentNumber!.trim();
      const dKey = `${row.customerCode}|${row.branch}|${row.seasonalCode}|${doc}`;
      if (dupeKeys.has(dKey)) msg = `Duplicate documentNumber: ${doc}`;
      return { status: 'valid', message: msg, level: lv };
    }
  }
  return { status: 'invalid', message: 'No matching level config', level: null };
}

/**
 * Validate every row and find its matching level config.
 * Levels are sorted internally before matching (port-spec §4.1).
 */
export function validateAndMap(rows: MainRow[], levels: Level[]): ValidateResult[] {
  const sorted = sortedCopy(levels);
  const dupeKeys = buildDuplicateSet(rows);
  return rows.map((row) => validateRow(row, sorted, dupeKeys));
}

/** Sorted copy of levels using the same comparator as validateAndMap. Exported for profile.ts. */
export function sortLevelsForMatching(levels: Level[]): Level[] { return sortedCopy(levels) }

/**
 * Find the first matching level for (sc, sm, pp) using the same logic as validateAndMap's inner loop.
 * Does NOT apply the per-row error checks. Exported for profile.ts.
 */
export function findLevel(sc: string, sm: string, pp: number, sorted: Level[]): Level | null {
  const scl = sc.toLowerCase(), sml = sm.toLowerCase()
  for (const lv of sorted)
    if (scl === lv.seasonalCode.toLowerCase() && sml === lv.salesMethod.toLowerCase() && pp >= lv.paymentPeriod)
      return lv
  return null
}
