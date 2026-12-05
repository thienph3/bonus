/**
 * readWorkbook — parse an xlsx Uint8Array into ImportData.
 *
 * Uses read-excel-file/web-worker (browser Web Worker context).
 * Node tests mock this import with read-excel-file/node.
 * See docs/port-spec.md §1 (sheet layout, header detection, column mapping A-Q).
 */
import { readSheet } from 'read-excel-file/web-worker';
import type { ImportData, MainRow, Level } from '../core/types';
import { parseNumber, parseDate } from '../core/parse';
import { checkUploadLimits, LimitError, MAX_ROWS, MAX_CELL_TEXT } from './limits';
import { slimWorkbook } from './slim';

/** level_config and holiday_config are small tables (the sample has 43 and 15 rows). */
export const MAX_CONFIG_ROWS = 10_000;

// ---- helpers ---------------------------------------------------------
function safeText(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim();
  if (!s) return null;
  if (s.length > MAX_CELL_TEXT) throw new LimitError('cell', 'Cell text exceeds 1 000 characters');
  return s;
}

function checkAmount(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number' && (!isFinite(raw) || Math.abs(raw) > Number.MAX_SAFE_INTEGER)) {
    throw new LimitError('amount', 'Amount value is not a finite integer within safe range');
  }
  return parseNumber(raw);
}

function isRowEmpty(row: (string | number | boolean | Date | null)[]): boolean {
  return row.every((c) => c === null || c === undefined || String(c).trim() === '');
}

// ---- Data sheet parsing (port-spec §1.1) ----------------------------
function parseDataRow(row: (string | number | boolean | Date | null)[], sourceRow: number): MainRow {
  const c = row;
  return {
    sourceRow,
    idx:                 parseNumber(c[0]),
    documentDate:        parseDate(c[1]),
    documentNumber:      safeText(c[2]),
    description:         safeText(c[3]),
    correspondingAccount:safeText(c[4]),
    increase:            checkAmount(c[5]),
    decrease:            checkAmount(c[6]),
    adjustIncrease:      checkAmount(c[7]),
    adjustDecrease:      checkAmount(c[8]),
    endAmount:           checkAmount(c[9]),
    seasonalCode:        safeText(c[10]) ?? '',
    paymentPeriod:       parseNumber(c[11]),
    customerCode:        safeText(c[12]) ?? '',
    customerName:        safeText(c[13]),
    branch:              safeText(c[14]) ?? '',
    code:                safeText(c[15]),
    salesMethod:         safeText(c[16]) ?? '',
  };
}

async function readDataSheet(bytes: Uint8Array): Promise<{ rows: MainRow[]; skipped: number }> {
  const rawRows = await readSheet(bytes, 'Data');

  // Header detection: first row (0–29) with >= 17 non-empty cells (port-spec §1.1)
  let startRow = -1;
  for (let i = 0; i < Math.min(30, rawRows.length); i++) {
    const nonEmpty = rawRows[i].filter((c) => c !== null && c !== undefined && String(c).trim() !== '').length;
    if (nonEmpty >= 17) { startRow = i + 1; break; }
  }
  if (startRow < 0) return { rows: [], skipped: 0 };

  const rows: MainRow[] = [];
  let skipped = 0;
  let count = 0;
  for (let i = startRow; i < rawRows.length; i++) {
    if (isRowEmpty(rawRows[i])) break;        // stop at completely empty row (port-spec §1.1)
    if (count >= MAX_ROWS) throw new LimitError('row', `Data sheet has more than ${MAX_ROWS} rows`);
    try {
      rows.push(parseDataRow(rawRows[i], i + 1));
    } catch (e) {
      if (e instanceof LimitError) throw e;   // propagate limit errors immediately
      skipped++;
    }
    count++;
  }
  return { rows, skipped };
}

// ---- level_config sheet (port-spec §1.2) ----------------------------
async function readLevelConfig(bytes: Uint8Array): Promise<{ levels: Level[]; skipped: number }> {
  const rawRows = await readSheet(bytes, 'level_config');
  if (rawRows.length > MAX_CONFIG_ROWS) throw new LimitError('config', 'level_config has too many rows');
  const levels: Level[] = [];
  let skipped = 0;
  for (let i = 1; i < rawRows.length; i++) {    // row 0 is header
    if (rawRows[i][0] === null || rawRows[i][0] === undefined) continue;
    try {
      levels.push({
        seasonalCode:    safeText(rawRows[i][0]) ?? '',
        salesMethod:     safeText(rawRows[i][1]) ?? '',
        paymentPeriod:   parseNumber(rawRows[i][2]) ?? 0,
        paymentPeriod1:  parseNumber(rawRows[i][3]) ?? 0,
        paymentPeriod2:  parseNumber(rawRows[i][4]) ?? 0,
        paymentPeriod3:  parseNumber(rawRows[i][5]) ?? 0,
        paymentDueDate1: rawRows[i].length > 6 ? parseDate(rawRows[i][6]) : null,
        paymentDueDate2: rawRows[i].length > 7 ? parseDate(rawRows[i][7]) : null,
        paymentDueDate3: rawRows[i].length > 8 ? parseDate(rawRows[i][8]) : null,
      });
    } catch (e) { if (e instanceof LimitError) throw e; skipped++; }
  }
  return { levels, skipped };
}

// ---- holiday_config sheet (port-spec §1.3) --------------------------
async function readHolidayConfig(bytes: Uint8Array): Promise<number[]> {
  const rawRows = await readSheet(bytes, 'holiday_config');
  if (rawRows.length > MAX_CONFIG_ROWS) throw new LimitError('config', 'holiday_config has too many rows');
  const holidays: number[] = [];
  for (let i = 1; i < rawRows.length; i++) {    // row 0 is header
    const rawCell = rawRows[i][0]
    if (rawCell !== null && rawCell !== undefined && String(rawCell).length > MAX_CELL_TEXT)
      throw new LimitError('cell', 'Cell text exceeds 1 000 characters')
    const d = parseDate(rawCell);
    if (d !== null) holidays.push(d);
  }
  return holidays;
}

// ---- public API -----------------------------------------------------
/**
 * Parse an xlsx workbook into ImportData.
 * Runs all zip-level and content-level limit checks.
 * Throws LimitError on violations; throws errors from read-excel-file for format issues.
 */
export async function readWorkbook(bytes: Uint8Array, fileName: string): Promise<ImportData> {
  checkUploadLimits(bytes, fileName);
  // Parse a slimmed copy (Data columns A-Q + the two config sheets), one sheet at a time, to bound peak memory.
  const slim = slimWorkbook(bytes);
  const { rows, skipped: mainSkipped } = await readDataSheet(slim);
  const { levels, skipped: levelSkipped } = await readLevelConfig(slim);
  const holidays = await readHolidayConfig(slim);
  return { mainRows: rows, levels, holidays, skipped: { main: mainSkipped, levels: levelSkipped } };
}
