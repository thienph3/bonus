/**
 * parseNumber and parseDate — exact port of parse_utils.dart.
 * See docs/port-spec.md §2.1 and §2.2.
 */

import { EPOCH_EXCEL_BASE } from './dates';

/** Dart's `.round()` rounds half away from zero; JS Math.round rounds half towards +∞. */
function roundHalfAwayFromZero(n: number): number {
  return n < 0 ? -Math.round(-n) : Math.round(n);
}

/**
 * Parse any cell value to an integer (VND). Mirrors Dart `parseNumber`.
 * Returns null for null, non-numeric strings, or non-finite values.
 * Rejects values whose magnitude exceeds Number.MAX_SAFE_INTEGER (port-spec plan "Parser limits").
 */
export function parseNumber(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') {
    if (!isFinite(v)) return null;
    const r = roundHalfAwayFromZero(v);
    if (Math.abs(r) > Number.MAX_SAFE_INTEGER) return null;
    return r;
  }
  if (typeof v === 'string') {
    const s = v.trim();
    if (!s) return null;
    const n = parseFloat(s);
    if (!isFinite(n)) return null;
    const r = roundHalfAwayFromZero(n);
    if (Math.abs(r) > Number.MAX_SAFE_INTEGER) return null;
    return r;
  }
  return null;
}

/** Validate y/m/d and return epoch-day, or null if the date is invalid. */
function strictEpochDay(y: number, m: number, d: number): number | null {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const ms = Date.UTC(y, m - 1, d);
  const dt = new Date(ms);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== m || dt.getUTCDate() !== d) return null;
  return ms / 86_400_000;
}

/** Try parsing string s with the six Dart formats in order. Returns epoch-day or null. */
function parseStringDate(s: string): number | null {
  // ISO 8601 with T (DateTime.tryParse in Dart)
  if (s.includes('T')) {
    const d = new Date(s);
    if (!isNaN(d.getTime())) return strictEpochDay(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }
  // dd/MM/yyyy
  let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (m) { const r = strictEpochDay(+m[3], +m[2], +m[1]); if (r !== null) return r; }
  // yyyy-MM-dd
  m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) { const r = strictEpochDay(+m[1], +m[2], +m[3]); if (r !== null) return r; }
  // yyyy-MM-dd HH:mm:ss
  m = /^(\d{4})-(\d{2})-(\d{2}) \d{2}:\d{2}:\d{2}$/.exec(s);
  if (m) { const r = strictEpochDay(+m[1], +m[2], +m[3]); if (r !== null) return r; }
  // dd-MM-yyyy
  m = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(s);
  if (m) { const r = strictEpochDay(+m[3], +m[2], +m[1]); if (r !== null) return r; }
  // MM/dd/yyyy (tried last — after dd/MM/yyyy fails)
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (m) { const r = strictEpochDay(+m[3], +m[1], +m[2]); if (r !== null) return r; }
  return null;
}

/**
 * Parse any cell value to an epoch-day integer. Mirrors Dart `parseDate`.
 * Handles: Date objects (UTC midnight from read-excel-file), Excel serial numbers
 * (with the 1900 leap-year quirk), and six text date formats. Returns null on failure.
 */
export function parseDate(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) {
    // read-excel-file returns Date objects at UTC midnight
    return Math.floor(v.getTime() / 86_400_000);
  }
  if (typeof v === 'number') {
    // Excel serial number (may be a float from spreadsheet)
    const serial = roundHalfAwayFromZero(v);
    if (serial <= 0) return null;
    // Serials ≤ 59: shift by +1 to fix 1900 leap-year bug (port-spec §2.2)
    return EPOCH_EXCEL_BASE + (serial > 59 ? serial : serial + 1);
  }
  if (typeof v === 'string') {
    const s = v.trim();
    if (!s) return null;
    return parseStringDate(s);
  }
  return null;
}
