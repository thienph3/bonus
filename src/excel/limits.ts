/**
 * Parser-limit checks for uploaded xlsx files. All checks are synchronous.
 * Uses fflate for zip structure inspection; no other Excel library imported here.
 * See plan.md "Parser limits (W1)" and design-review.md S9.
 */
import { unzipSync, Unzip, UnzipInflate } from 'fflate';

// ---- constants -------------------------------------------------------
// Sized from measurements on a 35.5 MB / 116,672-row copy of data/input.xlsx (.kiro/issues/2026-12-05-large-file-limit):
// parsing memory follows the slimmed Data sheet (columns A-Q only, src/excel/slim.ts), not the raw file. The Data sheet is
// streamed (counted while inflating, filtered, never held whole) up to MAX_INFLATED; every other part is capped at
// MAX_PART_BYTES in slim.ts and the config sheets at MAX_CONFIG_ROWS rows in read.ts. The 100:1 ratio cap is unchanged.
export const MAX_UPLOAD   = 64 * 1024 * 1024;    // 64 MiB file
export const MAX_INFLATED = 1024 * 1024 * 1024;  // 1 GiB of XML, streamed
const MAX_RATIO    = 100;
const MAX_SHEETS   = 20;
export const MAX_ROWS      = 200_000;
export const MAX_CELL_TEXT = 1_000;

// ---- typed error (never contains cell content) -----------------------
export class LimitError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'LimitError';
    this.code = code;
  }
}

// ---- phase 1: size, extension, magic bytes ---------------------------
function checkBasics(bytes: Uint8Array, fileName: string): void {
  if (bytes.length > MAX_UPLOAD) {
    throw new LimitError('size', 'File size exceeds the 64 MiB upload limit');
  }
  if (!fileName.toLowerCase().endsWith('.xlsx')) {
    throw new LimitError('extension', 'Only .xlsx files are accepted (.xls and .xlsm are not supported)');
  }
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4B || bytes[2] !== 0x03 || bytes[3] !== 0x04) {
    throw new LimitError('format', 'File is not a valid ZIP format (PK magic bytes missing)');
  }
}

// ---- phase 2: central-directory scan (declared sizes, ratio) ---------
function checkDeclared(bytes: Uint8Array): void {
  let total = 0;
  let ratioErr = false;
  unzipSync(bytes, {
    filter(file) {
      total += file.originalSize;
      if (file.size > 0 && file.originalSize / file.size > MAX_RATIO) ratioErr = true;
      return false; // do not inflate anything
    },
  });
  if (ratioErr) throw new LimitError('ratio', 'Compression ratio exceeds 100:1 (zip bomb suspected)');
  if (total > MAX_INFLATED) throw new LimitError('uncompressed', 'Declared uncompressed size exceeds 1 GiB');
}

// ---- phase 3: sheet count from workbook.xml -------------------------
function checkSheets(bytes: Uint8Array): void {
  const files = unzipSync(bytes, {
    filter: (f) => f.name === 'xl/workbook.xml',
  });
  const wb = files['xl/workbook.xml'];
  if (!wb) return; // no workbook.xml — read-excel-file will handle the error
  const text = new TextDecoder().decode(wb);
  const count = (text.match(/<sheet /g) ?? []).length;
  if (count > MAX_SHEETS) throw new LimitError('sheets', `Workbook has more than ${MAX_SHEETS} sheets`);
}

// ---- phase 4: streaming inflate — count actual bytes ----------------
function countInflated(bytes: Uint8Array): void {
  const uz = new Unzip();
  uz.register(UnzipInflate);
  let total = 0;
  let err: LimitError | null = null;

  uz.onfile = (file) => {
    if (err) return; // stop starting new files once a limit is hit
    file.ondata = (_e, chunk, _final) => {
      if (err) return;
      total += chunk.length;
      if (total > MAX_INFLATED) {
        err = new LimitError('uncompressed', 'Real uncompressed size exceeds 1 GiB');
        file.terminate();
      }
    };
    file.start();
  };

  uz.push(bytes, true); // synchronous: all callbacks fire before this returns
  if (err) throw err;
}

// ---- public API ------------------------------------------------------
/**
 * Run all zip-level pre-checks before parsing with read-excel-file.
 * Throws LimitError with a short `code` on any violation; never logs cell content.
 */
export function checkUploadLimits(bytes: Uint8Array, fileName: string): void {
  checkBasics(bytes, fileName);
  checkDeclared(bytes);
  checkSheets(bytes);
  countInflated(bytes);
}
