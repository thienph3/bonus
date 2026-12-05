/**
 * Shared types of the calculation pipeline. Dates are epoch-days (whole days since 1970-01-01 UTC), never `Date`
 * objects, so time zones and DST cannot shift a due date. Money is integer VND. See docs/port-spec.md §1 and §2.
 */

/** One row of the `Data` sheet (columns A-Q). `sourceRow` is the 1-based row number in the workbook. */
export interface MainRow {
  sourceRow: number
  idx: number | null
  documentDate: number | null
  documentNumber: string | null
  description: string | null
  correspondingAccount: string | null
  increase: number | null
  decrease: number | null
  adjustIncrease: number | null
  adjustDecrease: number | null
  endAmount: number | null
  seasonalCode: string
  paymentPeriod: number | null
  customerCode: string
  customerName: string | null
  branch: string
  code: string | null
  salesMethod: string
}

/** One row of the `level_config` sheet. Due dates are optional fixed dates (epoch-days). */
export interface Level {
  seasonalCode: string
  salesMethod: string
  paymentPeriod: number
  paymentPeriod1: number
  paymentPeriod2: number
  paymentPeriod3: number
  paymentDueDate1: number | null
  paymentDueDate2: number | null
  paymentDueDate3: number | null
}

/** One row from the `bonus_rates` sheet. `*` in seasonalCode/salesMethod is a wildcard. */
export interface BonusRate {
  seasonalCode: string
  salesMethod: string
  rate1: number  // 0..100
  rate2: number
  rate3: number
}

/** Merge instruction: replace `from` spellings with `to` for `field` before calculation. */
export interface Merge {
  field: 'seasonalCode' | 'salesMethod' | 'branch'
  from: string[]
  to: string
}

/** Everything read from the workbook. `holidays` are epoch-days from `holiday_config`. */
export interface ImportData {
  mainRows: MainRow[]
  levels: Level[]
  holidays: number[]
  skipped: { main: number; levels: number }
  /** Parsed bonus_rates sheet rows. Empty when the sheet is absent. */
  rates?: BonusRate[]
  /** Import warnings for invalid or duplicate bonus_rates rows. */
  ratesWarnings?: string[]
}
