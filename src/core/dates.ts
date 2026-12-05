/**
 * Epoch-day helpers. All dates in the pipeline are whole days since
 * 1970-01-01 UTC (epoch-days), so DST and time zones cannot shift a due date.
 * See docs/port-spec.md §2.2.
 */

/** Epoch-day of 1899-12-30 — the base for Excel serial-number conversion. */
export const EPOCH_EXCEL_BASE = -25569;

/** Epoch-day of 1900-01-01 — the fallback when documentDate is null (port-spec §6.1, §6.2). */
export const EPOCH_FALLBACK = -25567;

/**
 * Convert a Gregorian calendar date to an epoch-day integer.
 * Returns NaN for dates that do not exist (e.g. Feb 30).
 */
export function epochDay(year: number, month: number, day: number): number {
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

/** Format an epoch-day as 'dd/mm/yyyy' (UTC calendar day). */
export function formatDate(epochDay: number): string {
  const d = new Date(epochDay * 86_400_000)
  const dd = String(d.getUTCDate()).padStart(2, '0')
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0')
  return `${dd}/${mm}/${d.getUTCFullYear()}`
}
