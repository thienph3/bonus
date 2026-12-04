/**
 * preValidate — exact port of pre_validation_service.dart `validate`.
 * Non-blocking: only produces warnings, never aborts.
 * See docs/port-spec.md §3.
 */

import type { MainRow } from './types';

/** Counts and duplicate lists returned by pre-validation. */
export interface ValidationReport {
  totalRecords: number;
  missingDocNumber: number;
  missingPaymentPeriod: number;
  missingSeasonalCode: number;
  missingSalesMethod: number;
  /** Sum of (count − 1) for each duplicate composite key. */
  duplicateDocNumbers: number;
  /** Up to 5 unique document numbers from duplicate keys (port-spec §3). */
  duplicateDocs: string[];
  hasIssues: boolean;
  totalIssues: number;
}

/** Build docCounts map; return duplicateDocNumbers count and up-to-5 doc numbers. */
function countDuplicates(rows: MainRow[]): { count: number; docs: string[] } {
  const docCounts = new Map<string, number>();
  for (const row of rows) {
    const doc = row.documentNumber?.trim();
    if (!doc) continue;
    const k = `${row.customerCode}|${row.branch}|${row.seasonalCode}|${doc}`;
    docCounts.set(k, (docCounts.get(k) ?? 0) + 1);
  }
  let count = 0;
  const docs: string[] = [];
  for (const [k, v] of docCounts) {
    if (v > 1) {
      count += v - 1;
      const docNum = k.split('|')[3];
      if (docs.length < 5) docs.push(docNum);
    }
  }
  return { count, docs };
}

/** Format the Vietnamese message string (port-spec §3). */
function buildMessage(r: ValidationReport): string {
  if (!r.hasIssues) return `✅ Dữ liệu hợp lệ (${r.totalRecords} dòng).`;
  const lines: string[] = [`⚠️ Phát hiện ${r.totalIssues} vấn đề:`];
  if (r.missingDocNumber > 0) lines.push(`   • ${r.missingDocNumber} dòng thiếu số chứng từ`);
  if (r.missingPaymentPeriod > 0) lines.push(`   • ${r.missingPaymentPeriod} dòng thiếu kỳ hạn thanh toán`);
  if (r.missingSeasonalCode > 0) lines.push(`   • ${r.missingSeasonalCode} dòng thiếu mã vụ việc`);
  if (r.missingSalesMethod > 0) lines.push(`   • ${r.missingSalesMethod} dòng thiếu phương thức bán hàng`);
  if (r.duplicateDocNumbers > 0) {
    const shown = r.duplicateDocs.slice(0, 3).join(', ');
    const tail = r.duplicateDocs.length > 3 ? '...' : '';
    lines.push(`   • ${r.duplicateDocNumbers} chứng từ trùng lặp (${shown}${tail})`);
  }
  lines.push('⚠️ Các dòng lỗi sẽ bị đánh dấu invalid khi tính toán.');
  return lines.join('\n');
}

/**
 * Run pre-validation over all rows and return a report and formatted message.
 * Does not modify the rows or abort processing.
 */
export function preValidate(rows: MainRow[]): { report: ValidationReport; message: string } {
  let missingDocNumber = 0;
  let missingPaymentPeriod = 0;
  let missingSeasonalCode = 0;
  let missingSalesMethod = 0;
  for (const row of rows) {
    if (!row.documentNumber?.trim()) missingDocNumber++;
    if (row.paymentPeriod === null) missingPaymentPeriod++;
    if (!row.seasonalCode.trim()) missingSeasonalCode++;
    if (!row.salesMethod.trim()) missingSalesMethod++;
  }
  const { count: duplicateDocNumbers, docs: duplicateDocs } = countDuplicates(rows);
  const totalIssues = missingDocNumber + missingPaymentPeriod + missingSeasonalCode + missingSalesMethod + duplicateDocNumbers;
  const report: ValidationReport = {
    totalRecords: rows.length,
    missingDocNumber,
    missingPaymentPeriod,
    missingSeasonalCode,
    missingSalesMethod,
    duplicateDocNumbers,
    duplicateDocs,
    hasIssues: totalIssues > 0,
    totalIssues,
  };
  return { report, message: buildMessage(report) };
}
