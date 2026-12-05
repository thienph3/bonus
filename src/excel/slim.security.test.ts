// @vitest-environment node
/**
 * Security review (.kiro/issues/2026-12-05-large-file-limit/security-review.md, cycle 1): crafted workbooks must fail fast and
 * cleanly inside the raised limits — no quadratic row scan, no unbounded non-Data part, no config sheet aliasing the Data part.
 */
import { describe, it, expect } from 'vitest'
import { zipSync, strToU8 } from 'fflate'
import { RowFilter, MAX_ROW_CHARS, MAX_ROW_ELEMENTS } from './slimRows'
import { slimWorkbook, sheetPaths, MAX_SHARED_STRINGS_BYTES, MAX_SMALL_PART_BYTES, MAX_META_BYTES } from './slim'
import { LimitError } from './limits'

const rel = (id: string, target: string, type = 'worksheet') =>
  `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/>`
const wb = `<workbook><sheets><sheet name="Data" sheetId="1" r:id="rId1"/><sheet name="level_config" sheetId="2" r:id="rId2"/></sheets></workbook>`
function book(files: Record<string, string | Uint8Array>, levelTarget = 'worksheets/sheet2.xml', level = 6) {
  const rels = `<Relationships>${rel('rId1', 'worksheets/sheet1.xml')}${rel('rId2', levelTarget)}${rel('rId3', 'sharedStrings.xml', 'sharedStrings')}</Relationships>`
  const all: Record<string, Uint8Array> = { 'xl/workbook.xml': strToU8(wb), 'xl/_rels/workbook.xml.rels': strToU8(rels) }
  for (const [k, v] of Object.entries(files)) all[k] = typeof v === 'string' ? strToU8(v) : v
  return zipSync(all, { level: level as 0 | 6 })
}
const codeOf = (fn: () => unknown) => { try { fn(); return null } catch (e) { return e instanceof LimitError ? e.code : String(e) } }

describe('slimming under crafted input', () => {
  it('a 1 MiB row of unterminated <c openers is handled in linear time', () => {
    const opener = '<c r="AA123456" s="1">'
    const row = '<row r="31">' + opener.repeat(Math.floor((MAX_ROW_CHARS - 40) / opener.length)) + '</row>'
    const t = Date.now()
    const out: string[] = []
    const f = new RowFilter((s) => out.push(s))
    f.push(row); f.end()
    expect(Date.now() - t).toBeLessThan(1000)
    expect(out.join('')).toBe(row) // malformed cells: row kept untouched
  })

  it('"<c" openers without ">" are also linear and left untouched', () => {
    const row = '<row r="31">' + '<c '.repeat(300_000) + '</row>'
    const t = Date.now()
    const out: string[] = []
    const f = new RowFilter((s) => out.push(s))
    f.push(row); f.end()
    expect(Date.now() - t).toBeLessThan(1000)
    expect(out.join('')).toBe(row)
  })

  it('more row elements than MAX_ROW_ELEMENTS are refused while streaming', () => {
    const f = new RowFilter(() => {})
    expect(() => { for (let i = 0; i <= MAX_ROW_ELEMENTS; i += 10_000) f.push('<row r="31"/>'.repeat(10_000)) }).toThrow(LimitError)
  })

  it('a config sheet pointing at the Data part is refused (no bypass of the Data filter)', () => {
    const bytes = book({ 'xl/worksheets/sheet1.xml': '<worksheet/>' }, 'worksheets/sheet1.xml')
    expect(codeOf(() => slimWorkbook(bytes))).toBe('format')
  })

  it('a shared-strings part inflating beyond its cap is refused while inflating', () => {
    const huge = new Uint8Array(MAX_SHARED_STRINGS_BYTES + 1024).fill(0x61)
    const bytes = book({ 'xl/worksheets/sheet1.xml': '<worksheet/>', 'xl/sharedStrings.xml': huge })
    expect(codeOf(() => slimWorkbook(bytes))).toBe('part')
  }, 60_000)

  it('a config sheet or the workbook file beyond its small cap is refused', () => {
    const cfg = book({ 'xl/worksheets/sheet1.xml': '<worksheet/>', 'xl/worksheets/sheet2.xml': new Uint8Array(MAX_SMALL_PART_BYTES + 1).fill(0x20) })
    expect(codeOf(() => slimWorkbook(cfg))).toBe('part')
    const bigWb = zipSync({ 'xl/workbook.xml': new Uint8Array(MAX_META_BYTES + 1).fill(0x20) })
    expect(codeOf(() => slimWorkbook(bigWb))).toBe('part')
  })

  it('unterminated <sheet / <Relationship tags in the workbook files are read in linear time', () => {
    const wbJunk = '<workbook><sheets>' + '<sheet name="x" '.repeat(200_000)
    const relJunk = '<Relationships>' + '<Relationship Id="r" '.repeat(150_000)
    const bytes = zipSync({ 'xl/workbook.xml': strToU8(wbJunk), 'xl/_rels/workbook.xml.rels': strToU8(relJunk) })
    const t = Date.now()
    expect(sheetPaths(bytes, ['Data'])).toEqual({ Data: null })
    expect(() => slimWorkbook(bytes)).not.toThrow()
    expect(Date.now() - t).toBeLessThan(1000)
  })

  it('stored (uncompressed) entries are read as well as deflated ones', () => {
    const data = '<worksheet><sheetData><row r="31"><c r="A31"><v>1</v></c><c r="R31"><v>2</v></c></row></sheetData></worksheet>'
    const files = { 'xl/worksheets/sheet1.xml': data, 'xl/worksheets/sheet2.xml': '<worksheet/>' }
    expect(slimWorkbook(book(files, undefined, 0)).length).toBe(slimWorkbook(book(files)).length)
  })

  it('a zip with a duplicate part name is refused (per-entry caps cannot be reset)', async () => {
    const { streamEntries, collect } = await import('./zipStream')
    const one = zipSync({ 'xl/sharedStrings.xml': strToU8('<sst/>') })
    // Concatenate two local entries with the same name ahead of one central directory: Unzip streams both local entries.
    const dup = new Uint8Array([...one.subarray(0, one.length - 22 - 56), ...one])
    expect(codeOf(() => streamEntries(dup, new Map([['xl/sharedStrings.xml', collect()]]), 1024))).toBe('format')
  })
})
