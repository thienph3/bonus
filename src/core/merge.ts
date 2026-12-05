/**
 * applyMerges — replace look-alike spellings in parsed data before pipeline runs.
 * Matching is case-insensitive and trimmed (same as level matching). See plan.md #6.
 */
import type { ImportData, Merge } from './types'

/**
 * Apply a list of confirmed merges to the imported data, replacing non-canonical spellings.
 * Returns the same object unchanged when merges is empty (parity guarantee).
 */
export function applyMerges(data: ImportData, merges: Merge[]): ImportData {
  if (!merges.length) return data
  // Build field → (lowercased-from → to) lookup
  type FieldMap = Map<string, string>  // lowercased trimmed source → canonical
  const fieldMaps = new Map<string, FieldMap>()
  for (const m of merges) {
    let fm = fieldMaps.get(m.field)
    if (!fm) { fm = new Map(); fieldMaps.set(m.field, fm) }
    for (const f of m.from) fm.set(f.trim().toLowerCase(), m.to)
  }
  const remap = (val: string, field: string): string => {
    const fm = fieldMaps.get(field)
    return fm ? (fm.get(val.trim().toLowerCase()) ?? val) : val
  }
  return {
    ...data,
    mainRows: data.mainRows.map((r) => ({
      ...r,
      seasonalCode: remap(r.seasonalCode, 'seasonalCode'),
      salesMethod: remap(r.salesMethod, 'salesMethod'),
      branch: remap(r.branch, 'branch'),
    })),
  }
}
