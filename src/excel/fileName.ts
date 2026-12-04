/**
 * exportFileName — tiny pure helper so the UI can build the download filename
 * without importing write-excel-file (which is a worker-only dependency).
 */

/** Returns `CKTT_{period}.xlsx`; throws if period is not YYYY-MM format. */
export function exportFileName(period: string): string {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) throw new Error('Invalid period: must be YYYY-MM')
  return `CKTT_${period}.xlsx`
}
