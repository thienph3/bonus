// @vitest-environment node
/**
 * slimWorkbook: part selection, path resolution and, most important, equivalence: on the real data/input.xlsx the reader sees
 * exactly the same A-Q values, row count and empty-row positions with and without slimming.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { zipSync, strToU8, unzipSync, strFromU8 } from 'fflate'
import { readSheet } from 'read-excel-file/node'
import { slimWorkbook, sheetPaths, resolveTarget } from './slim'
import { LimitError } from './limits'

const c = (ref: string, v: string) => `<c r="${ref}"><v>${v}</v></c>`
const row = (n: number, cells: string) => `<row r="${n}">${cells}</row>`
const sheet = (rows: string) => `<worksheet><sheetData>${rows}</sheetData></worksheet>`
const wb = `<workbook><sheets><sheet name="Data" sheetId="1" r:id="rId1"/><sheet name="Other" sheetId="2" r:id="rId2"/></sheets></workbook>`
const rel = (id: string, target: string, type = 'worksheet') =>
  `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/>`
const zip = (data: string | null, dataTarget = 'worksheets/sheet1.xml') => {
  const rels = `<Relationships>${rel('rId1', dataTarget)}${rel('rId2', 'worksheets/sheet2.xml')}${rel('rId3', 'strings/ss1.xml', 'sharedStrings')}</Relationships>`
  const files: Record<string, Uint8Array> = {
    'xl/workbook.xml': strToU8(wb), 'xl/_rels/workbook.xml.rels': strToU8(rels),
    'xl/worksheets/sheet2.xml': strToU8('<worksheet/>'), 'xl/strings/ss1.xml': strToU8('<sst/>'),
  }
  if (data !== null) files['xl/worksheets/sheet1.xml'] = strToU8(data)
  return zipSync(files)
}

describe('slimWorkbook', () => {
  it('resolves relative, ./, ../ and absolute Targets', () => {
    expect(resolveTarget('worksheets/sheet1.xml')).toBe('xl/worksheets/sheet1.xml')
    expect(resolveTarget('./worksheets/sheet1.xml')).toBe('xl/worksheets/sheet1.xml')
    expect(resolveTarget('../xl/worksheets/sheet1.xml')).toBe('xl/worksheets/sheet1.xml')
    expect(resolveTarget('/xl/worksheets/sheet1.xml')).toBe('xl/worksheets/sheet1.xml')
  })
  it('reports missing sheets as null', () => {
    expect(sheetPaths(zip('<worksheet/>'), ['Data', 'level_config'])).toEqual({ Data: 'xl/worksheets/sheet1.xml', level_config: null })
  })
  it('keeps only the needed parts (shared strings found through the rels), slims Data, drops other sheets', () => {
    const parts = unzipSync(slimWorkbook(zip(sheet(row(31, c('A31', '1') + c('R31', '2'))), '../xl/worksheets/sheet1.xml')))
    expect(Object.keys(parts).sort()).toEqual(['xl/_rels/workbook.xml.rels', 'xl/strings/ss1.xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml'])
    expect(strFromU8(parts['xl/worksheets/sheet1.xml'])).toBe(sheet(row(31, c('A31', '1'))))
  })
  it('a Data sheet listed in the workbook but missing from the zip is left out (the reader reports it)', () => {
    expect(Object.keys(unzipSync(slimWorkbook(zip(null)))).includes('xl/worksheets/sheet1.xml')).toBe(false)
  })
  it('throws LimitError("slim") above the parsing cap and passes under the default cap', () => {
    const data = sheet(Array.from({ length: 100 }, (_, i) => row(i + 31, c(`A${i + 31}`, 'x'.repeat(50)))).join(''))
    let code: string | null = null
    try { slimWorkbook(zip(data), 1000) } catch (e) { code = e instanceof LimitError ? e.code : 'other' }
    expect(code).toBe('slim')
    expect(() => slimWorkbook(zip(data))).not.toThrow()
  })
})

describe('slimWorkbook on the real file', () => {
  it('data/input.xlsx: same A-Q values, row count and empty rows as the full workbook, for all three sheets', async () => {
    const full = readFileSync('data/input.xlsx')
    const slim = Buffer.from(slimWorkbook(new Uint8Array(full)))
    for (const name of ['Data', 'level_config', 'holiday_config']) {
      const a = (await readSheet(full, name)).map((r) => r.slice(0, 17))
      const b = (await readSheet(slim, name)).map((r) => r.slice(0, 17))
      expect(b.length).toBe(a.length)
      expect(JSON.stringify(b)).toBe(JSON.stringify(a))
    }
  }, 120_000)
})
