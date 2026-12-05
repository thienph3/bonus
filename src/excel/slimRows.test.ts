// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { RowFilter } from './slimRows'
import { LimitError } from './limits'

const run = (xml: string, chunk = xml.length) => {
  const out: string[] = []
  const f = new RowFilter((s) => out.push(s))
  for (let i = 0; i < xml.length; i += chunk) f.push(xml.slice(i, i + chunk))
  f.end()
  return out.join('')
}
const c = (ref: string, v: string) => `<c r="${ref}"><v>${v}</v></c>`
const row = (n: number, cells: string) => `<row r="${n}">${cells}</row>`
const sheet = (rows: string) => `<worksheet><sheetData>${rows}</sheetData></worksheet>`

describe('RowFilter', () => {
  it('drops cells beyond column Q and keeps A-Q', () => {
    const xml = sheet(row(31, c('A31', '1') + c('Q31', '2') + c('R31', '3') + c('AU31', '4')))
    expect(run(xml)).toBe(sheet(row(31, c('A31', '1') + c('Q31', '2'))))
  })
  it('keeps the first 30 rows untouched (header detection)', () => {
    const xml = sheet(row(14, c('A14', 'h') + c('R14', 'x')))
    expect(run(xml)).toBe(xml)
  })
  it('a row whose A-Q cells are not surely non-empty is kept untouched', () => {
    for (const aq of [`<c r="A40"/>`, `<c r="A40"><v></v></c>`, `<c r="A40" t="s"><v>3</v></c>`, `<c r="A40" t="inlineStr"><is><t> </t></is></c>`]) {
      const xml = sheet(row(40, aq + c('S40', '9')))
      expect(run(xml)).toBe(xml)
    }
  })
  it('a row with a surely non-empty A-Q cell is slimmed', () => {
    const xml = sheet(row(41, `<c r="B41" t="s"><v>3</v></c>` + c('C41', '7') + c('S41', '9')))
    expect(run(xml)).toBe(sheet(row(41, `<c r="B41" t="s"><v>3</v></c>` + c('C41', '7'))))
  })
  it('a row without an r number, or with single-quoted attributes, is kept untouched', () => {
    for (const r of [`<row>${c('A1', '1')}${c('R1', '2')}</row>`, `<row r='45'><c r='A45'><v>1</v></c><c r='R45'><v>2</v></c></row>`]) {
      const xml = sheet(r)
      expect(run(xml)).toBe(xml)
    }
  })
  it('keeps markup after sheetData (e.g. rowBreaks)', () => {
    const xml = sheet(row(31, c('A31', '1') + c('R31', '2'))) + '<rowBreaks count="1"><brk id="5"/></rowBreaks>'
    expect(run(xml, 5)).toBe(sheet(row(31, c('A31', '1'))) + '<rowBreaks count="1"><brk id="5"/></rowBreaks>')
  })
  it('refuses an unterminated row larger than the row cap', async () => {
    const { MAX_ROW_CHARS } = await import('./slimRows')
    const f = new RowFilter(() => {})
    expect(() => f.push('<row r="31">' + 'x'.repeat(MAX_ROW_CHARS + 1))).toThrow(LimitError)
  })
  it('a row with cells lacking r= (even mixed with r= cells) is kept untouched', () => {
    const mixed = sheet(row(51, c('A51', '1') + '<c><v>2</v></c>' + c('R51', '3')))
    expect(run(mixed)).toBe(mixed)
    const xml = sheet(row(50, '<c><v>1</v></c><c><v>2</v></c>'))
    expect(run(xml)).toBe(xml)
  })
  it('keeps formulas, shared and inline strings in A-Q; self-closing rows pass through', () => {
    const cells = `<c r="P60" t="str"><f>A1&amp;B1</f><v>x</v></c><c r="B60" t="s"><v>3</v></c><c r="C60" t="inlineStr"><is><t>y</t></is></c>`
    const xml = sheet(row(60, cells + c('Z60', '1')) + '<row r="61"/>')
    expect(run(xml)).toBe(sheet(row(60, cells) + '<row r="61"/>'))
  })
  it('gives the same output for every chunk size (rows split across chunks)', () => {
    const xml = sheet(Array.from({ length: 50 }, (_, i) => row(i + 31, c(`A${i + 31}`, `${i}`) + c(`AB${i + 31}`, 'z'))).join(''))
    const whole = run(xml)
    for (const size of [1, 3, 7, 64, 1000]) expect(run(xml, size)).toBe(whole)
  })
})
