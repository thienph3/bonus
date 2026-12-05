// Builds a copy of an xlsx workbook with an extra bonus_rates sheet injected using
// fflate zip manipulation — no re-encoding of the original cell data.
// bonus_rates sheet: header row + one wildcard row (*,*) with rate_1=1, rate_2=0.5, rate_3=0.2.
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate'
import fs from 'node:fs'

// Minimal OOXML worksheet: header row + one *,* wildcard row (rates: 1 %, 0.5 %, 0.2 %).
// Uses inlineStr for text cells so no shared-strings table is needed.
const SHEET_XML =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
  '<sheetData>' +
  '<row r="1">' +
  '<c r="A1" t="inlineStr"><is><t>seasonal_code</t></is></c>' +
  '<c r="B1" t="inlineStr"><is><t>sales_method</t></is></c>' +
  '<c r="C1" t="inlineStr"><is><t>rate_1</t></is></c>' +
  '<c r="D1" t="inlineStr"><is><t>rate_2</t></is></c>' +
  '<c r="E1" t="inlineStr"><is><t>rate_3</t></is></c>' +
  '</row>' +
  '<row r="2">' +
  '<c r="A2" t="inlineStr"><is><t>*</t></is></c>' +
  '<c r="B2" t="inlineStr"><is><t>*</t></is></c>' +
  '<c r="C2"><v>1</v></c>' +
  '<c r="D2"><v>0.5</v></c>' +
  '<c r="E2"><v>0.2</v></c>' +
  '</row>' +
  '</sheetData>' +
  '</worksheet>'

/**
 * Copy srcPath, inject a bonus_rates sheet (*,* row: rate_1=1 rate_2=0.5 rate_3=0.2 percent).
 * Writes the result to dstPath. Uses fflate to splice into the zip without decoding data.
 */
export function makeRatesXlsx(srcPath, dstPath) {
  const bytes = new Uint8Array(fs.readFileSync(srcPath))
  const files = unzipSync(bytes)
  const wb   = strFromU8(files['xl/workbook.xml'])
  const rels = strFromU8(files['xl/_rels/workbook.xml.rels'])
  const ct   = strFromU8(files['[Content_Types].xml'])
  // Find next free sheetId and rId numbers.
  const maxSid = Math.max(...[...wb.matchAll(/sheetId="(\d+)"/g)].map(m => +m[1]))
  const maxRid = Math.max(...[...rels.matchAll(/Id="rId(\d+)"/g)].map(m => +m[1]))
  const sid = maxSid + 1
  const rid = `rId${maxRid + 1}`
  const sf  = `xl/worksheets/sheet${sid}.xml`
  const out = {
    ...files,
    'xl/workbook.xml': strToU8(
      wb.replace('</sheets>', `<sheet state="visible" name="bonus_rates" sheetId="${sid}" r:id="${rid}"/></sheets>`)),
    'xl/_rels/workbook.xml.rels': strToU8(
      rels.replace('</Relationships>',
        `<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet"` +
        ` Target="worksheets/sheet${sid}.xml"/></Relationships>`)),
    '[Content_Types].xml': strToU8(
      ct.replace('</Types>',
        `<Override ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"` +
        ` PartName="/${sf}"/></Types>`)),
    [sf]: strToU8(SHEET_XML),
  }
  // level: 6 (standard deflate) — keep the output under the app's 64 MiB upload limit.
  // level: 0 (stored) would expand the original 10 MB xlsx to ~110 MB, exceeding the limit.
  fs.writeFileSync(dstPath, zipSync(
    Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [v, { level: 6 }]]))))
}
