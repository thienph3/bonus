/**
 * readWorkbook — parse an xlsx Uint8Array into ImportData. Browser Web Worker context;
 * Node tests mock with read-excel-file/node. See docs/port-spec.md §1.
 */
import { readSheet } from 'read-excel-file/web-worker';
import type { ImportData, MainRow, Level, BonusRate } from '../core/types';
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
  if (raw === null || raw === undefined) return null
  if (typeof raw === 'number' && (!isFinite(raw) || Math.abs(raw) > Number.MAX_SAFE_INTEGER))
    throw new LimitError('amount', 'Amount value is not a finite integer within safe range')
  return parseNumber(raw)
}

function isRowEmpty(row: (string | number | boolean | Date | null)[]): boolean {
  return row.every((c) => c === null || c === undefined || String(c).trim() === '');
}

// ---- Data sheet parsing (port-spec §1.1) ----------------------------
function parseDataRow(row: (string | number | boolean | Date | null)[], sourceRow: number): MainRow {
  const c = row;
  return {
    sourceRow, idx: parseNumber(c[0]), documentDate: parseDate(c[1]),
    documentNumber: safeText(c[2]), description: safeText(c[3]), correspondingAccount: safeText(c[4]),
    increase: checkAmount(c[5]), decrease: checkAmount(c[6]),
    adjustIncrease: checkAmount(c[7]), adjustDecrease: checkAmount(c[8]), endAmount: checkAmount(c[9]),
    seasonalCode: safeText(c[10]) ?? '', paymentPeriod: parseNumber(c[11]),
    customerCode: safeText(c[12]) ?? '', customerName: safeText(c[13]),
    branch: safeText(c[14]) ?? '', code: safeText(c[15]), salesMethod: safeText(c[16]) ?? '',
  };
}

async function readDataSheet(bytes: Uint8Array): Promise<{ rows: MainRow[]; skipped: number }> {
  const rawRows = await readSheet(bytes, 'Data');
  // Header detection: first row (0–29) with >= 17 non-empty cells (port-spec §1.1)
  let startRow = -1;
  for (let i = 0; i < Math.min(30, rawRows.length); i++) {
    if (rawRows[i].filter((c) => c !== null && c !== undefined && String(c).trim() !== '').length >= 17) { startRow = i + 1; break; }
  }
  if (startRow < 0) return { rows: [], skipped: 0 };
  const rows: MainRow[] = []; let skipped = 0, count = 0;
  for (let i = startRow; i < rawRows.length; i++) {
    if (isRowEmpty(rawRows[i])) break;
    if (count >= MAX_ROWS) throw new LimitError('row', `Data sheet has more than ${MAX_ROWS} rows`);
    try { rows.push(parseDataRow(rawRows[i], i + 1)) } catch (e) { if (e instanceof LimitError) throw e; skipped++ }
    count++;
  }
  return { rows, skipped };
}

// ---- level_config sheet (port-spec §1.2) ----------------------------
async function readLevelConfig(bytes: Uint8Array): Promise<{ levels: Level[]; skipped: number }> {
  const rawRows = await readSheet(bytes, 'level_config');
  if (rawRows.length > MAX_CONFIG_ROWS) throw new LimitError('config', 'level_config has too many rows');
  const levels: Level[] = []; let skipped = 0;
  for (let i = 1; i < rawRows.length; i++) {
    if (rawRows[i][0] === null || rawRows[i][0] === undefined) continue;
    try {
      levels.push({ seasonalCode: safeText(rawRows[i][0]) ?? '', salesMethod: safeText(rawRows[i][1]) ?? '',
        paymentPeriod: parseNumber(rawRows[i][2]) ?? 0, paymentPeriod1: parseNumber(rawRows[i][3]) ?? 0,
        paymentPeriod2: parseNumber(rawRows[i][4]) ?? 0, paymentPeriod3: parseNumber(rawRows[i][5]) ?? 0,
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

// ---- bonus_rates sheet (plan.md #1) --------------------------------
/** Row cap for bonus_rates; exceeded rows emit a warning and are ignored (not a LimitError). */
export const MAX_RATES_ROWS = 500;
/** Strict decimal rate cell: finite number, "1,5"→1.5; blank/"1e1"/"0x10" invalid. decisions.md. */
function parseRateCell(v: unknown): number | null {
  if (v == null) return null
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v !== 'string') return null
  const s = v.trim()
  return s && /^\d+([.,]\d+)?$/.test(s) ? Number(s.includes(',') ? s.replace(',', '.') : s) : null
}

async function readBonusRates(bytes: Uint8Array): Promise<{ rates: BonusRate[]; warnings: string[] }> {
  const rates: BonusRate[] = [], warnings: string[] = [], seen = new Set<string>()
  try {
    const rawRows = await readSheet(bytes, 'bonus_rates')
    if (rawRows.length > MAX_RATES_ROWS + 1) warnings.push(`bonus_rates: hơn ${MAX_RATES_ROWS} dòng; chỉ đọc ${MAX_RATES_ROWS} dòng đầu`)
    for (let i = 1; i < Math.min(rawRows.length, MAX_RATES_ROWS + 1); i++) {
      if (rawRows[i][0] === null || rawRows[i][0] === undefined) continue
      try {
        const sc2 = safeText(rawRows[i][0]) ?? '*', sm2 = safeText(rawRows[i][1]) ?? '*'
        const r1 = parseRateCell(rawRows[i][2]), r2 = parseRateCell(rawRows[i][3]), r3 = parseRateCell(rawRows[i][4])
        if (r1 === null || r2 === null || r3 === null || [r1,r2,r3].some(v => !isFinite(v) || v < 0 || v > 100))
          { warnings.push(`bonus_rates dòng ${i + 1}: giá trị tỷ lệ không hợp lệ`); continue }
        const key = `${sc2.trim().toLowerCase()}\0${sm2.trim().toLowerCase()}`
        if (seen.has(key)) { warnings.push(`bonus_rates dòng ${i + 1}: cặp trùng lặp "${sc2}/${sm2}"`); continue }
        seen.add(key); rates.push({ seasonalCode: sc2, salesMethod: sm2, rate1: r1, rate2: r2, rate3: r3 })
      } catch (e) { if (e instanceof LimitError) throw e; warnings.push(`bonus_rates dòng ${i + 1}: lỗi đọc`) }
    }
  } catch (e) { if (e instanceof LimitError) throw e; if (!(e instanceof Error) || !/not found/i.test(e.message)) throw e }
  return { rates, warnings }
}

/**
 * Parse an xlsx workbook into ImportData.
 * Runs all zip-level and content-level limit checks.
 * Throws LimitError on violations; throws errors from read-excel-file for format issues.
 */
export async function readWorkbook(bytes: Uint8Array, fileName: string): Promise<ImportData> {
  checkUploadLimits(bytes, fileName);
  // Parse a slimmed copy (Data columns A-Q + config sheets), one sheet at a time, to bound peak memory.
  const slim = slimWorkbook(bytes);
  const { rows, skipped: mainSkipped } = await readDataSheet(slim);
  const { levels, skipped: levelSkipped } = await readLevelConfig(slim);
  const holidays = await readHolidayConfig(slim);
  const { rates, warnings: ratesWarnings } = await readBonusRates(slim);
  return { mainRows: rows, levels, holidays, skipped: { main: mainSkipped, levels: levelSkipped }, rates, ratesWarnings };
}
