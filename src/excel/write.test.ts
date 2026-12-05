// @vitest-environment node
/**
 * Export workbook tests: T-110 through T-118.
 * Tests that string cells are never formula-type, that leading dangerous
 * characters round-trip unchanged, and that numbers stay numeric.
 * See test-plan.md T-110..T-118 and plan.md "Export escaping (W2)".
 */
import { describe, it, expect, vi } from 'vitest';
import { unzipSync } from 'fflate';
import { readSheet } from 'read-excel-file/node';
import type { BonusRate, Merge } from '../core/types';
import { mkRateKey } from '../core/rates';

// Mock write-excel-file/browser with the Node version for test execution
vi.mock('write-excel-file/browser', async () => import('write-excel-file/node'));

import { buildExportWorkbook, exportFileName, type ExportRow, type MatchingDetailRow } from './write';

// ---- minimal test fixtures -------------------------------------------
function row(overrides: Partial<ExportRow> = {}): ExportRow {
  return {
    sourceRow: 1, idx: 1, documentDate: null, documentNumber: null,
    description: null, correspondingAccount: null,
    increase: null, decrease: null, adjustIncrease: null, adjustDecrease: null, endAmount: null,
    seasonalCode: '', paymentPeriod: null, customerCode: 'CUST01', customerName: null,
    branch: 'B01', code: null, salesMethod: '',
    type: null, paymentDueDate: null, bonusDecrease: null, nonBonusDecrease: null,
    bonusIncrease: null, nonBonusIncrease: null,
    paymentDueDate1: null, paymentDueDate2: null, paymentDueDate3: null,
    bonus1: null, bonus2: null, bonus3: null,
    calculateStatus: 'valid', calculateMessage: '', originalIdx: 0, rateKey: null,
    ...overrides,
  };
}
const noDetails: MatchingDetailRow[] = [];

/** Build the workbook and return raw bytes (via mocked node version). */
async function build(rows: ExportRow[], details = noDetails, period = '2024-01', options?: { rates?: BonusRate[]; merges?: Merge[] }): Promise<Uint8Array> {
  const result = await buildExportWorkbook(rows, details, period, options);
  // The mocked node version returns an object with toBuffer()
  return new Uint8Array(await (result as unknown as { toBuffer(): Promise<Buffer> }).toBuffer());
}

/** Check that no sheet XML in the output contains a formula element. */
function hasNoFormula(bytes: Uint8Array): boolean {
  const files = unzipSync(bytes);
  return Object.entries(files)
    .filter(([name]) => name.startsWith('xl/worksheets/'))
    .every(([, content]) => {
      const text = new TextDecoder().decode(content);
      return !text.includes('<f>') && !text.includes('<f ');
    });
}

// ---- tests ------------------------------------------------------------
describe('Export escaping — string cells', () => {

  it('T-110 — cell starting with = is written as String, no <f> element', async () => {
    const bytes = await build([row({ documentNumber: '=SUM(A1:A10)' })]);
    expect(hasNoFormula(bytes)).toBe(true);
    const rows = await readSheet(bytes, 'Result');
    expect(rows[1][2]).toBe('=SUM(A1:A10)');  // row 1 (data), col 2 (documentNumber)
  });

  it('T-111 — cell starting with + reads back unchanged', async () => {
    const bytes = await build([row({ documentNumber: '+123' })]);
    const rows = await readSheet(bytes, 'Result');
    expect(rows[1][2]).toBe('+123');
  });

  it('T-112 — cell starting with - (string) is written as String, not negated', async () => {
    const bytes = await build([row({ documentNumber: '-CUST' })]);
    const rows = await readSheet(bytes, 'Result');
    expect(rows[1][2]).toBe('-CUST');
  });

  it('T-113 — cell starting with @ reads back unchanged', async () => {
    const bytes = await build([row({ documentNumber: '@SUM' })]);
    const rows = await readSheet(bytes, 'Result');
    expect(rows[1][2]).toBe('@SUM');
  });

  it('T-114 — cell starting with tab (\\t) reads back unchanged', async () => {
    const bytes = await build([row({ documentNumber: '\tTAB' })]);
    expect(hasNoFormula(bytes)).toBe(true);
    // read-excel-file trims leading whitespace, so verify via shared strings XML
    const files = unzipSync(bytes);
    const sharedStr = files['xl/sharedStrings.xml'] ?? files['xl/SharedStrings.xml'];
    expect(new TextDecoder().decode(sharedStr)).toContain('\tTAB');
  });

  it('T-115 — cell starting with CR (\\r) reads back unchanged', async () => {
    const bytes = await build([row({ documentNumber: '\rCR' })]);
    expect(hasNoFormula(bytes)).toBe(true);
    const files = unzipSync(bytes);
    const sharedStr = files['xl/sharedStrings.xml'] ?? files['xl/SharedStrings.xml'];
    expect(new TextDecoder().decode(sharedStr)).toContain('\rCR');
  });

  it('T-116 — cell starting with LF (\\n) reads back unchanged', async () => {
    const bytes = await build([row({ documentNumber: '\nLF' })]);
    expect(hasNoFormula(bytes)).toBe(true);
    const files = unzipSync(bytes);
    const sharedStr = files['xl/sharedStrings.xml'] ?? files['xl/SharedStrings.xml'];
    expect(new TextDecoder().decode(sharedStr)).toContain('\nLF');
  });
});

describe('Export — numeric cells and filename', () => {

  it('T-117 — numeric cell is not altered by escaping, reads back as number', async () => {
    const bytes = await build([row({ increase: -123456 })]);
    expect(hasNoFormula(bytes)).toBe(true);
    const rows = await readSheet(bytes, 'Result');
    // increase is column index 5 in the Result sheet
    expect(rows[1][5]).toBe(-123456);
    expect(typeof rows[1][5]).toBe('number');
  });

  it('T-118 — export filename is CKTT_{period}.xlsx', () => {
    expect(exportFileName('2024-01')).toBe('CKTT_2024-01.xlsx');
    expect(exportFileName('2024-12')).toBe('CKTT_2024-12.xlsx');
    expect(() => exportFileName('2024-13')).toThrow();
    expect(() => exportFileName('invalid')).toThrow();
  });
});

// ── W6: Summary and Result columns with/without rates; Merges sheet ──────────

describe('Export — Summary/Result rate columns and Merges sheet (W6)', () => {
  const wildRate: BonusRate = { seasonalCode: '*', salesMethod: '*', rate1: 1, rate2: 0.5, rate3: 0.2 };

  it('Summary header includes rate_key/final_bonus/final_total when rates provided', async () => {
    const rateKey = mkRateKey(wildRate);
    const bytes = await build([row({ bonus1: 1000, rateKey })], noDetails, '2024-01', { rates: [wildRate] });
    const hdr = (await readSheet(bytes, 'Summary') as unknown[][])[0] as unknown[];
    expect(hdr).toContain('rate_key');
    expect(hdr).toContain('final_bonus_1');
    expect(hdr).toContain('final_bonus_2');
    expect(hdr).toContain('final_bonus_3');
    expect(hdr).toContain('final_total');
  });

  it('Summary header omits rate columns without rates (parity)', async () => {
    const bytes = await build([row({ bonus1: 1000 })]);
    const hdr = (await readSheet(bytes, 'Summary') as unknown[][])[0] as unknown[];
    expect(hdr).not.toContain('rate_key');
    expect(hdr).not.toContain('final_bonus_1');
  });

  it('Summary final_total equals roundHalf(bonus * rate / 100)', async () => {
    const rateKey = mkRateKey(wildRate);
    const bytes = await build([row({ bonus1: 1000, bonus2: 500, bonus3: 200, rateKey })], noDetails, '2024-01', { rates: [wildRate] });
    const data = await readSheet(bytes, 'Summary') as unknown[][];
    const hdr = data[0] as unknown[];
    const finalIdx = (hdr as string[]).indexOf('final_total');
    expect(finalIdx).toBeGreaterThan(-1);
    // round(1000*1/100) + round(500*0.5/100) + round(200*0.2/100) = 10+3+0 = 13
    expect(data[1][finalIdx]).toBe(13);
  });

  it('Result header includes rate_1/rate_2/rate_3 when rates provided', async () => {
    const rateKey = mkRateKey(wildRate);
    const bytes = await build([row({ rateKey })], noDetails, '2024-01', { rates: [wildRate] });
    const hdr = (await readSheet(bytes, 'Result') as unknown[][])[0] as unknown[];
    expect(hdr).toContain('rate_1');
    expect(hdr).toContain('rate_2');
    expect(hdr).toContain('rate_3');
  });

  it('Result header omits rate columns without rates (parity)', async () => {
    const bytes = await build([row()]);
    const hdr = (await readSheet(bytes, 'Result') as unknown[][])[0] as unknown[];
    expect(hdr).not.toContain('rate_1');
  });

  it('Merges sheet present with correct data when merges provided', async () => {
    const merges: Merge[] = [{ field: 'seasonalCode', from: ['sc1', 'sc2'], to: 'SC1' }];
    const bytes = await build([row()], noDetails, '2024-01', { merges });
    const mergeData = await readSheet(bytes, 'Merges') as unknown[][];
    expect(mergeData[0][0]).toBe('field');
    expect(mergeData[1][0]).toBe('seasonalCode');
    expect(mergeData[1][1]).toBe('sc1');
    expect(mergeData[1][2]).toBe('SC1');
  });

  it('Merges sheet absent when no merges provided', async () => {
    const bytes = await build([row()]);
    await expect(readSheet(bytes, 'Merges')).rejects.toThrow();
  });
});
