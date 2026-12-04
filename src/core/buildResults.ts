/**
 * buildResultRows — exact port of calculate_result_builder.dart `buildResultRows`.
 * Computes type, amounts, opening-balance status, and all payment-due dates.
 * See docs/port-spec.md §5 and §6.
 */

import type { MainRow, Level } from './types';
import type { ValidateResult } from './validate';
import { EPOCH_FALLBACK } from './dates';
import { changeDateByHolidays } from './holidays';

/** One computed result row (pre-FIFO). Bonus fields (bonus1/2/3) are added by the FIFO module. */
export interface ResultRow {
  sourceRow: number;
  /** −1 = zero amounts, 0 = decrease/payment, 1 = increase/invoice. */
  type: -1 | 0 | 1;
  bonusDecrease: number;
  nonBonusDecrease: number;
  bonusIncrease: number;
  nonBonusIncrease: number;
  /** Sort key date = documentDate + paymentPeriod (port-spec §6.1, §13 B4). */
  paymentDueDate: number;
  paymentDueDate1: number | null;
  paymentDueDate2: number | null;
  paymentDueDate3: number | null;
  calculateStatus: 'valid' | 'invalid' | 'opening_balance';
  calculateMessage: string;
  /** The matched Level, or null for invalid rows (needed by pipeline for export). */
  level: Level | null;
}

type Amounts = { bd: number; nd: number; bi: number; ni: number };

function computeAmounts(r: MainRow): Amounts {
  const bi = r.adjustIncrease ?? 0;
  const nd = r.adjustDecrease ?? 0;
  return {
    bd: (r.decrease ?? 0) - nd,
    nd,
    bi,
    ni: (r.increase ?? 0) - bi,
  };
}

function assignType(a: Amounts): -1 | 0 | 1 {
  if (a.bd > 0 || a.nd > 0) return 0;
  if (a.bi > 0 || a.ni > 0) return 1;
  return -1;
}

/** §6.1 — always produces a date, never null. */
function sortDueDate(r: MainRow): number {
  return r.documentDate !== null ? r.documentDate + (r.paymentPeriod ?? 0) : EPOCH_FALLBACK;
}

/** Compute one tier due date with fixed-date priority and holiday adjustment (port-spec §6.2). */
function tierDate(
  fixed: number | null,
  docDate: number | null,
  period: number,
  hs: ReadonlySet<number>,
): number {
  const base = fixed !== null ? fixed : docDate !== null ? docDate + period : EPOCH_FALLBACK;
  // changeDateByHolidays returns null only when input is null; base is always a number here
  return changeDateByHolidays(base, hs) as number;
}

/**
 * Build result rows in original import order.
 * `validated` must be parallel to `rows` (same length, same order).
 */
export function buildResultRows(
  rows: MainRow[],
  validated: ValidateResult[],
  holidays: ReadonlySet<number>,
): ResultRow[] {
  const results: ResultRow[] = [];
  let prevKey = '';
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const vr = validated[i];
    const a = computeAmounts(row);
    const type = assignType(a);
    const groupKey = `${row.customerCode}|${row.branch}|${row.seasonalCode}`;

    let calcStatus: ResultRow['calculateStatus'] = vr.status;
    let calcMessage = vr.message;

    // §5.3: opening_balance override for zero-amount valid rows
    if (type === -1 && calcStatus === 'valid') {
      if (i === 0 || groupKey !== prevKey) {
        calcStatus = 'opening_balance';
        calcMessage = 'Số dư đầu kỳ';
      } else {
        calcStatus = 'invalid';
        calcMessage = 'Không có phát sinh';
      }
    }
    // prevKey updated unconditionally (every row, incl. invalid) — bug B5 preserved
    prevKey = groupKey;

    // §6.2: tier dates only for valid type=1 rows with a matched level
    let pdd1: number | null = null;
    let pdd2: number | null = null;
    let pdd3: number | null = null;
    if (type === 1 && vr.status === 'valid' && vr.level !== null) {
      const lv = vr.level;
      pdd1 = tierDate(lv.paymentDueDate1, row.documentDate, lv.paymentPeriod1, holidays);
      pdd2 = tierDate(lv.paymentDueDate2, row.documentDate, lv.paymentPeriod2, holidays);
      pdd3 = tierDate(lv.paymentDueDate3, row.documentDate, lv.paymentPeriod3, holidays);
    }

    results.push({
      sourceRow: row.sourceRow,
      type,
      bonusDecrease: a.bd,
      nonBonusDecrease: a.nd,
      bonusIncrease: a.bi,
      nonBonusIncrease: a.ni,
      paymentDueDate: sortDueDate(row),
      paymentDueDate1: pdd1,
      paymentDueDate2: pdd2,
      paymentDueDate3: pdd3,
      calculateStatus: calcStatus,
      calculateMessage: calcMessage,
      level: vr.level,
    });
  }
  return results;
}
