/**
 * Builds a small workbook containing only what the app reads, before read-excel-file parses it: the `Data` sheet reduced to
 * columns A-Q (streamed through RowFilter, never inflated whole), the `level_config` and `holiday_config` sheets, shared strings,
 * styles and the workbook files. On a 35.5 MB real-shaped file this halves peak memory (.kiro/issues/2026-12-05-large-file-limit).
 * Every part has its own inflated-size cap, sized well above the real sample (shared strings 2.3 MB, styles 0.04 MB, config
 * sheets 0.01 MB). Missing sheets are left out (the reader reports them).
 */
import { zipSync, strFromU8, strToU8 } from 'fflate'
import { RowFilter } from './slimRows'
import { LimitError, MAX_INFLATED } from './limits'
import { streamEntries, collect, type EntrySink } from './zipStream'
import { sheetTargets, supportParts } from './workbookMeta'

export { resolveTarget } from './workbookMeta'

/** Cap on the slimmed Data sheet XML in characters, which is what parsing memory follows (about 104 M for 117k rows). */
export const MAX_SLIM_XML = 256 * 1024 * 1024
/** Per-part inflated caps. */
export const MAX_META_BYTES = 4 * 1024 * 1024
export const MAX_SHARED_STRINGS_BYTES = 64 * 1024 * 1024
export const MAX_SMALL_PART_BYTES = 8 * 1024 * 1024
const WB = 'xl/workbook.xml', RELS = 'xl/_rels/workbook.xml.rels'
const META_PARTS = ['[Content_Types].xml', '_rels/.rels', WB, RELS]

/** Reads workbook.xml and its rels (bounded). */
function readMeta(bytes: Uint8Array): { wb: string; rels: string } {
  const w = collect(MAX_META_BYTES), r = collect(MAX_META_BYTES)
  streamEntries(bytes, new Map<string, EntrySink>([[WB, w], [RELS, r]]), MAX_META_BYTES)
  const text = (b: Uint8Array | null) => (b ? strFromU8(b) : '')
  return { wb: text(w.result()), rels: text(r.result()) }
}

/** Zip path of each named sheet (null when the workbook has no such sheet). */
export function sheetPaths(bytes: Uint8Array, names: string[]): Record<string, string | null> {
  const meta = readMeta(bytes)
  return sheetTargets(meta.wb, meta.rels, names)
}

/** Sink that streams the Data sheet through RowFilter into slimmed XML pieces, refusing more than `maxXml` characters. */
function dataSink(maxXml: number): EntrySink & { result(): Uint8Array | null } {
  const pieces: string[] = []
  let size = 0, done = false
  const filter = new RowFilter((s) => {
    size += s.length
    if (size > maxXml) throw new LimitError('slim', 'Data sheet (columns A-Q) exceeds the parsing limit')
    pieces.push(s)
  })
  const dec = new TextDecoder()
  return {
    max: MAX_INFLATED,
    data(chunk, final) { filter.push(dec.decode(chunk, { stream: !final })); if (final) { filter.end(); done = true } },
    result: () => (done ? strToU8(pieces.join('')) : null),
  }
}

/**
 * The slimmed workbook as zip bytes (stored, not recompressed). One streaming pass over the file after reading the workbook
 * files. Throws LimitError('format') when the three sheets do not point to distinct worksheet parts.
 */
export function slimWorkbook(bytes: Uint8Array, maxXml = MAX_SLIM_XML): Uint8Array {
  const meta = readMeta(bytes)
  const paths = sheetTargets(meta.wb, meta.rels, ['Data', 'level_config', 'holiday_config', 'bonus_rates'])
  const support = meta.rels ? supportParts(meta.rels)
    : [{ path: 'xl/sharedStrings.xml', kind: 'sharedStrings' as const }, { path: 'xl/styles.xml', kind: 'styles' as const }]
  const sheets = Object.values(paths).filter((p): p is string => !!p)
  const fixed = new Set([...META_PARTS, ...support.map((s) => s.path)])
  if (new Set(sheets).size !== sheets.length || sheets.some((p) => fixed.has(p)))
    throw new LimitError('format', 'Workbook sheets do not point to distinct parts')
  const sinks = new Map<string, EntrySink & { result(): Uint8Array | null }>()
  for (const p of META_PARTS) sinks.set(p, collect(MAX_META_BYTES))
  for (const s of support) sinks.set(s.path, collect(s.kind === 'sharedStrings' ? MAX_SHARED_STRINGS_BYTES : MAX_SMALL_PART_BYTES))
  for (const p of [paths.level_config, paths.holiday_config, paths.bonus_rates]) if (p) sinks.set(p, collect(MAX_SMALL_PART_BYTES))
  if (paths.Data) sinks.set(paths.Data, dataSink(maxXml))
  streamEntries(bytes, sinks, MAX_SMALL_PART_BYTES)
  const parts: Record<string, Uint8Array> = {}
  for (const [name, sink] of sinks) { const b = sink.result(); if (b) parts[name] = b }
  return zipSync(Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, [v, { level: 0 }]])) as Parameters<typeof zipSync>[0])
}
