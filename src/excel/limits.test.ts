// @vitest-environment node
/**
 * Parser-limit tests: T-120 through T-128.
 * Zip bombs and forged central directories are built with fflate.
 * Row/cell/amount fixtures are built with write-excel-file/node.
 * See test-plan.md T-120..T-128 and plan.md "Parser limits (W1)".
 */
import { describe, it, expect, vi } from 'vitest';
import { zipSync, strToU8 } from 'fflate';

// Mock read-excel-file/web-worker with the Node version for readWorkbook
vi.mock('read-excel-file/web-worker', async () => import('read-excel-file/node'));

import { checkUploadLimits, LimitError } from './limits';
import { readWorkbook } from './read';

// ---- zip CDR helpers for forgery ----------------------------------------
function readU32LE(b: Uint8Array, o: number) { return (b[o]|b[o+1]<<8|b[o+2]<<16|(b[o+3]<<24)>>>0); }
function writeU32LE(b: Uint8Array, o: number, v: number) { b[o]=v&0xFF;b[o+1]=(v>>8)&0xFF;b[o+2]=(v>>16)&0xFF;b[o+3]=(v>>24)&0xFF; }
function findCdOffset(zip: Uint8Array): number {
  for (let i = zip.length - 22; i >= 0; i--)
    if (zip[i]===0x50&&zip[i+1]===0x4B&&zip[i+2]===0x05&&zip[i+3]===0x06) return readU32LE(zip, i + 16);
  throw new Error('EOCD not found');
}

// Minimal zip for forgery tests (has PK magic, NOT a valid xlsx)
function minimalZip(): Uint8Array {
  return zipSync({ 'x.txt': strToU8('hello') });
}

// Build a 3-sheet xlsx (Data + level_config + holiday_config) via write-excel-file/node.
// dataRows is the rows written to the Data sheet AFTER the 17-cell header.
async function makeWorkbook(dataRows: unknown[][]): Promise<Uint8Array> {
  const { default: write } = await import('write-excel-file/node');
  const hdr17 = Array.from({length: 17}, (_, i) => ({ value: `H${i}`, type: String }));
  const result = await (write as Function)([
    { sheet: 'Data',           data: [hdr17, ...dataRows] },
    { sheet: 'level_config',   data: [[{ value: 'header', type: String }]] },
    { sheet: 'holiday_config', data: [[{ value: 'date',   type: String }]] },
  ]) as { toBuffer(): Promise<Buffer> };
  return new Uint8Array(await result.toBuffer());
}

// ---- tests ---------------------------------------------------------------
describe('Parser limits', () => {

  it('T-120 — file size > 64 MiB is rejected', () => {
    const big = new Uint8Array(65 * 1024 * 1024);
    expect(() => checkUploadLimits(big, 'file.xlsx')).toThrowError(/size/i);
    expect(() => checkUploadLimits(big, 'file.xlsx')).toThrow(LimitError);
  });

  it('T-121 — extension .xls is rejected', () => {
    const zip = minimalZip();
    expect(() => checkUploadLimits(zip, 'report.xls')).toThrowError(/xlsx/i);
    expect(() => checkUploadLimits(zip, 'report.xls')).toThrow(LimitError);
  });

  it('T-122 — missing PK magic bytes is rejected', () => {
    const bad = new Uint8Array([0xFF, 0xFE, 0x00, 0x00, ...new Array(100).fill(0)]);
    expect(() => checkUploadLimits(bad, 'file.xlsx')).toThrowError(/format|magic/i);
    expect(() => checkUploadLimits(bad, 'file.xlsx')).toThrow(LimitError);
  });

  it('T-123 — forged central directory (declared uncompressed > 1 GiB) is rejected before inflating', () => {
    // Forge BOTH sizes so that ratio = 1100 MiB / 20 MiB = 55 < 100 (ratio check won't fire first)
    // but total declared = 1100 MiB > 1 GiB (size check fires).
    const zip = new Uint8Array(minimalZip());
    const cd = findCdOffset(zip);
    writeU32LE(zip, cd + 20, 20 * 1024 * 1024);    // forge compressedSize = 20 MiB
    writeU32LE(zip, cd + 24, 1100 * 1024 * 1024);  // forge originalSize = 1100 MiB
    let caught: unknown;
    try { checkUploadLimits(zip, 'f.xlsx'); } catch (e) { caught = e; }
    expect(caught).toBeInstanceOf(LimitError);
    expect((caught as LimitError).message).toMatch(/uncompressed|size/i);
  });

  it('T-124 — compression ratio > 100:1 in central directory is rejected', () => {
    const zip = new Uint8Array(minimalZip());
    const cd = findCdOffset(zip);
    const compSz = readU32LE(zip, cd + 20);         // actual compressed size
    writeU32LE(zip, cd + 24, compSz * 101 + 1);    // forge ratio > 100:1
    expect(() => checkUploadLimits(zip, 'f.xlsx')).toThrow(LimitError);
    let caught: unknown;
    try { checkUploadLimits(zip, 'f.xlsx'); } catch (ex) { caught = ex; }
    expect((caught as LimitError).message).toMatch(/ratio/i);
  });

  it('T-125 — workbook with > 20 sheets is rejected', () => {
    const wbXml = '<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheets>'
      + Array.from({length: 21}, (_, i) => `<sheet name="S${i}" sheetId="${i}" r:id="rId${i}"/>`).join('')
      + '</sheets></workbook>';
    const zip = zipSync({
      '[Content_Types].xml': strToU8('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'),
      'xl/workbook.xml':     strToU8(wbXml),
    });
    let caught: unknown;
    try { checkUploadLimits(zip, 'f.xlsx'); } catch (ex) { caught = ex; }
    expect(caught).toBeInstanceOf(LimitError);
    expect((caught as LimitError).message).toMatch(/sheet/i);
  });

  it('T-126 — data sheet with > 200 000 data rows is rejected', async () => {
    const dataRows = Array.from({length: 200_001}, (_, i) => [{ value: `${i}`, type: String }]);
    const bytes = await makeWorkbook(dataRows);
    await expect(readWorkbook(bytes, 'f.xlsx')).rejects.toThrow(LimitError);
    await expect(readWorkbook(bytes, 'f.xlsx')).rejects.toThrowError(/row/i);
  }, 120_000);

  it('T-127 — cell text > 1 000 characters is rejected', async () => {
    const longStr = 'A'.repeat(1001);
    const dataRow = Array.from({length: 17}, () => null) as unknown[];
    dataRow[2] = { value: longStr, type: String };   // column C = documentNumber
    const bytes = await makeWorkbook([dataRow]);
    await expect(readWorkbook(bytes, 'f.xlsx')).rejects.toThrow(LimitError);
    await expect(readWorkbook(bytes, 'f.xlsx')).rejects.toThrowError(/cell/i);
  });

  it('T-128 — amount outside safe integer range is rejected', async () => {
    const dataRow = Array.from({length: 17}, () => null) as unknown[];
    dataRow[5] = { value: 1e20, type: Number };      // column F = increase
    const bytes = await makeWorkbook([dataRow]);
    await expect(readWorkbook(bytes, 'f.xlsx')).rejects.toThrow(LimitError);
    await expect(readWorkbook(bytes, 'f.xlsx')).rejects.toThrowError(/amount/i);
  });
});
