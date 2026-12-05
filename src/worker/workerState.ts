/**
 * Worker state — the parsed/merged ImportData held between messages.
 * storedData: set on 'parse', holds the unmodified workbook data.
 * currentData: set on 'remerge', holds the merged data; null means no merge was applied.
 * export_issues uses getActiveData() (currentData ?? storedData) so it always reflects
 * the latest confirmed merges, matching what 'calculate' computes.
 */
import type { ImportData } from '../core/types'

let stored: ImportData | null = null
let current: ImportData | null = null

/** Set on 'parse': stores raw data, clears any previously merged state. */
export function setState(data: ImportData): void { stored = data; current = null }

/** Set on 'remerge': stores the merged data (storedData is unchanged). */
export function setMerged(data: ImportData): void { current = data }

/**
 * Returns currentData when a merge has been applied, otherwise storedData.
 * Used by export_issues to match what 'calculate' would use with the same merges.
 */
export function getActiveData(): ImportData | null { return current ?? stored }

/** Returns the unmodified parsed data (what 'calculate' applies merges on top of). */
export function getStoredData(): ImportData | null { return stored }

/** Clears all state; called at the start of each 'parse' and in tests. */
export function resetState(): void { stored = null; current = null }
