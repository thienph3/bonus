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
    calculateStatus: 'valid', calculateMessage: '', originalIdx: 0,
    ...overrides,
  };
}
const noDetails: MatchingDetailRow[] = [];

/** Build the workbook and return raw bytes (via mocked node version). */
async function build(rows: ExportRow[], details = noDetails, period = '2024-01'): Promise<Uint8Array> {
  const result = await buildExportWorkbook(rows, details, period);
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
