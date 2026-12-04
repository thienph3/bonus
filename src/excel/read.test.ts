// @vitest-environment node
/**
 * readWorkbook tests: T-030, T-031 and data/input.xlsx row-count check.
 * See test-plan.md T-030, T-031.
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Mock read-excel-file/web-worker with the Node version
vi.mock('read-excel-file/web-worker', async () => import('read-excel-file/node'));

import { readWorkbook } from './read';

// Build a minimal xlsx using write-excel-file/node
async function makeWorkbook(dataRows: unknown[][]): Promise<Uint8Array> {
  const { default: write } = await import('write-excel-file/node');
  const result = await (write as Function)([
    { sheet: 'Data', data: dataRows },
    { sheet: 'level_config', data: [[{ value: 'header', type: String }]] },
    { sheet: 'holiday_config', data: [[{ value: 'date', type: String }]] },
  ] as never);
  return new Uint8Array(await result.toBuffer());
}

describe('readWorkbook header detection and empty-row stop', () => {

  it('T-030 — header detected as first row with >= 17 non-empty cells', async () => {
    // Rows 0-2 have < 17 cells, row 3 has 17 non-empty cells (the header), row 4 is first data
    const headerRow = Array.from({length: 17}, (_, i) => ({ value: `H${i}`, type: String }));
    const sparseRow = (n: number) => Array.from({length: n}, (_, i) => ({ value: `x${i}`, type: String }));
    const data = [
      sparseRow(5),    // row 0: 5 cells — not the header
      sparseRow(10),   // row 1: 10 cells — not the header
      sparseRow(16),   // row 2: 16 cells — not the header
      headerRow,       // row 3: 17 cells — this is the header
      [{ value: 'data-row-1', type: String }],  // row 4: first data row
    ];
    const bytes = await makeWorkbook(data);
    const result = await readWorkbook(bytes, 'f.xlsx');
    // Only 1 data row (row 4) should be returned
    expect(result.mainRows).toHaveLength(1);
  });

  it('T-031 — empty-row stop: iteration halts at a completely blank row', async () => {
    const headerRow = Array.from({length: 17}, (_, i) => ({ value: `H${i}`, type: String }));
    const dataRow = (n: number) => [{ value: `row${n}`, type: String }];
    const data = [
      headerRow,       // row 0: header
      dataRow(1),      // row 1: data
      dataRow(2),      // row 2: data
      dataRow(3),      // row 3: data
      Array(17).fill(null) as null[],  // row 4: completely empty → stop
      dataRow(5),      // row 5: should NOT be returned
      dataRow(6),      // row 6: should NOT be returned
    ];
    const bytes = await makeWorkbook(data);
    const result = await readWorkbook(bytes, 'f.xlsx');
    expect(result.mainRows).toHaveLength(3);
  });
});

describe('readWorkbook — data/input.xlsx row counts', () => {
  it('reads Data (31 979 rows), level_config (43 rows), holiday_config (15 rows)', async () => {
    const filePath = join(process.cwd(), 'data', 'input.xlsx');
    const bytes = new Uint8Array(readFileSync(filePath));
    const result = await readWorkbook(bytes, 'input.xlsx');
    // 31 979 raw rows include header area rows; minus the header row(s) already stripped
    // The tech.md says readSheet returned 31,979 rows total; after header detection
    // the parser skips the header and any pre-header rows, so mainRows count is less.
    // We just assert reasonable counts (the parity test checks exact matching).
    expect(result.mainRows.length).toBeGreaterThan(30_000);
    expect(result.mainRows.length).toBeLessThan(32_000);
    expect(result.levels.length).toBe(42);     // 43 raw rows − 1 header
    expect(result.holidays.length).toBe(14);   // 15 raw rows − 1 header
  }, 30_000);
});

// ── S43: 1 000-character cap for level_config and holiday_config cells ────────

async function makeWorkbookWithLevel(levelCell: unknown): Promise<Uint8Array> {
  const { default: write } = await import('write-excel-file/node');
  const header = Array.from({ length: 17 }, (_, i) => ({ value: `H${i}`, type: String }));
  const result = await (write as Function)([
    { sheet: 'Data', data: [header] },
    { sheet: 'level_config', data: [
      [{ value: 'header', type: String }],
      [{ value: levelCell, type: String }],
    ]},
    { sheet: 'holiday_config', data: [[{ value: 'date', type: String }]] },
  ] as never);
  return new Uint8Array(await result.toBuffer());
}

async function makeWorkbookWithHoliday(holidayCell: unknown): Promise<Uint8Array> {
  const { default: write } = await import('write-excel-file/node');
  const header = Array.from({ length: 17 }, (_, i) => ({ value: `H${i}`, type: String }));
  const result = await (write as Function)([
    { sheet: 'Data', data: [header] },
    { sheet: 'level_config', data: [[{ value: 'header', type: String }]] },
    { sheet: 'holiday_config', data: [
      [{ value: 'date', type: String }],
      [{ value: holidayCell, type: String }],
    ]},
  ] as never);
  return new Uint8Array(await result.toBuffer());
}

describe('S43: 1 000-character cap for level_config and holiday_config cells', () => {
  it('S43: level_config seasonalCode > 1000 chars → LimitError', async () => {
    const bytes = await makeWorkbookWithLevel('x'.repeat(1001));
    await expect(readWorkbook(bytes, 'f.xlsx')).rejects.toThrow('1 000 characters');
  });

  it('S43: level_config seasonalCode = 1000 chars → accepted', async () => {
    const bytes = await makeWorkbookWithLevel('x'.repeat(1000));
    const result = await readWorkbook(bytes, 'f.xlsx');
    expect(result.levels[0]?.seasonalCode).toHaveLength(1000);
  });

  it('S43: holiday_config cell > 1000 chars → LimitError', async () => {
    const bytes = await makeWorkbookWithHoliday('x'.repeat(1001));
    await expect(readWorkbook(bytes, 'f.xlsx')).rejects.toThrow('1 000 characters');
  });
});
