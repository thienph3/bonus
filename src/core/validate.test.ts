import { describe, it, expect } from 'vitest';
import type { MainRow, Level } from './types';
import { preValidate } from './preValidate';
import { validateAndMap } from './validate';

// ── Helpers ──────────────────────────────────────────────────────────────────

function row(overrides: Partial<MainRow> = {}): MainRow {
  return {
    sourceRow: 1,
    idx: 1,
    documentDate: 19_723,  // 2024-01-01
    documentNumber: 'INV001',
    description: null,
    correspondingAccount: null,
    increase: 100_000,
    decrease: null,
    adjustIncrease: null,
    adjustDecrease: null,
    endAmount: null,
    seasonalCode: 'DX23',
    paymentPeriod: 30,
    customerCode: 'CUST01',
    customerName: 'Customer One',
    branch: 'B01',
    code: null,
    salesMethod: 'Bán mặt',
    ...overrides,
  };
}

function level(overrides: Partial<Level> = {}): Level {
  return {
    seasonalCode: 'DX23',
    salesMethod: 'Bán mặt',
    paymentPeriod: 30,
    paymentPeriod1: 20,
    paymentPeriod2: 30,
    paymentPeriod3: 45,
    paymentDueDate1: null,
    paymentDueDate2: null,
    paymentDueDate3: null,
    ...overrides,
  };
}

// ── Pre-validation messages ───────────────────────────────────────────────────

describe('preValidate', () => {
  it('T-040 counts missing document numbers and includes the count in the message', () => {
    const rows = [
      row({ documentNumber: null }),
      row({ documentNumber: '', sourceRow: 2 }),
      row({ documentNumber: 'VALID001', sourceRow: 3 }),
    ];
    const { report, message } = preValidate(rows);
    expect(report.missingDocNumber).toBe(2);
    expect(message).toContain('2 dòng thiếu số chứng từ');
  });

  it('T-041 detects duplicate document numbers within the same composite key', () => {
    const dup = {
      customerCode: 'KHAGAC0001',
      branch: 'A03',
      seasonalCode: 'DONGXUAN2023',
      documentNumber: 'CXVT202/12',
    };
    const rows = [row({ ...dup, sourceRow: 1 }), row({ ...dup, sourceRow: 2 })];
    const { report } = preValidate(rows);
    expect(report.duplicateDocNumbers).toBe(1);
    expect(report.duplicateDocs).toContain('CXVT202/12');
  });

  it('T-042 "no issues" message when all 5 counters are zero', () => {
    const rows = Array.from({ length: 5 }, (_, i) =>
      row({ documentNumber: `INV${i + 1}`, sourceRow: i + 1 }),
    );
    const { report, message } = preValidate(rows);
    expect(report.hasIssues).toBe(false);
    expect(message).toBe('✅ Dữ liệu hợp lệ (5 dòng).');
  });
});

// ── Validation and level matching ─────────────────────────────────────────────

describe('validateAndMap', () => {
  it('T-050 negative paymentPeriod → invalid with exact message', () => {
    const rows = [row({ paymentPeriod: -1 })];
    const [result] = validateAndMap(rows, [level()]);
    expect(result.status).toBe('invalid');
    expect(result.message).toContain('Payment period must be >= 0');
  });

  it('T-051 empty seasonalCode → invalid with "Missing seasonal_code"', () => {
    const rows = [row({ seasonalCode: '' })];
    const [result] = validateAndMap(rows, [level()]);
    expect(result.status).toBe('invalid');
    expect(result.message).toContain('Missing seasonal_code');
  });

  it('T-052 level matched when paymentPeriod >= level.paymentPeriod (case-insensitive)', () => {
    // row has lowercase seasonalCode; level has uppercase — comparison is case-insensitive
    const rows = [row({ seasonalCode: 'dx23', salesMethod: 'bán mặt', paymentPeriod: 35 })];
    const [result] = validateAndMap(rows, [level({ seasonalCode: 'DX23', salesMethod: 'Bán mặt', paymentPeriod: 30 })]);
    expect(result.status).toBe('valid');
    expect(result.level).not.toBeNull();
    expect(result.level?.paymentPeriod).toBe(30);
  });

  it('T-053 no matching level → status invalid, message "No matching level config"', () => {
    // paymentPeriod=5 < level.paymentPeriod=30 → no match
    const rows = [row({ paymentPeriod: 5 })];
    const [result] = validateAndMap(rows, [level({ paymentPeriod: 30 })]);
    expect(result.status).toBe('invalid');
    expect(result.message).toBe('No matching level config');
  });

  it('errors from multiple fields are joined with "; "', () => {
    // Both documentNumber and paymentPeriod missing
    const rows = [row({ documentNumber: null, paymentPeriod: null })];
    const [result] = validateAndMap(rows, [level()]);
    expect(result.status).toBe('invalid');
    expect(result.message).toContain('Document number is empty');
    expect(result.message).toContain('Payment period is null');
  });
});
