import { describe, it, expect } from 'vitest';
import type { MainRow, Level } from './types';
import type { ValidateResult } from './validate';
import { buildResultRows } from './buildResults';
import { epochDay } from './dates';

// ── Helpers ──────────────────────────────────────────────────────────────────

function row(overrides: Partial<MainRow> = {}): MainRow {
  return {
    sourceRow: 1, idx: 1, documentDate: null, documentNumber: 'INV001',
    description: null, correspondingAccount: null, increase: null, decrease: null,
    adjustIncrease: null, adjustDecrease: null, endAmount: null,
    seasonalCode: 'DX23', paymentPeriod: null, customerCode: 'CUST01',
    customerName: null, branch: 'B01', code: null, salesMethod: 'Bán mặt',
    ...overrides,
  };
}

function validResult(lv: Level | null = null): ValidateResult {
  return { status: 'valid', message: '', level: lv };
}
const invalidResult: ValidateResult = { status: 'invalid', message: 'some error', level: null };

function baseLevel(): Level {
  return {
    seasonalCode: 'DX23', salesMethod: 'Bán mặt', paymentPeriod: 30,
    paymentPeriod1: 20, paymentPeriod2: 30, paymentPeriod3: 45,
    paymentDueDate1: null, paymentDueDate2: null, paymentDueDate3: null,
  };
}

const NO_HOLIDAYS = new Set<number>();
const ED_20240101 = epochDay(2024, 1, 1);   // 19723
const ED_20240115 = epochDay(2024, 1, 15);  // 19737
const ED_20240131 = epochDay(2024, 1, 31);  // 19753
const ED_20240204 = epochDay(2024, 2, 4);   // 19757

// ── Opening balance (port-spec §5.3) ─────────────────────────────────────────

describe('buildResultRows — opening balance', () => {
  it('T-060 first zero-amount valid row in a group → opening_balance', () => {
    const [r] = buildResultRows([row({ increase: 0, decrease: 0 })], [validResult()], NO_HOLIDAYS);
    expect(r.calculateStatus).toBe('opening_balance');
    expect(r.calculateMessage).toBe('Số dư đầu kỳ');
  });

  it('T-061 second zero-amount valid row in same group → invalid / Không có phát sinh', () => {
    const rows = [row({ increase: 0, sourceRow: 1 }), row({ increase: 0, sourceRow: 2 })];
    const results = buildResultRows(rows, [validResult(), validResult()], NO_HOLIDAYS);
    expect(results[0].calculateStatus).toBe('opening_balance');
    expect(results[1].calculateStatus).toBe('invalid');
    expect(results[1].calculateMessage).toBe('Không có phát sinh');
  });

  it('T-062 prevGroupKey updated for every row; re-entry of group1 is a fresh "first"', () => {
    // Row 0: CUST01 — non-zero, valid → prevKey = CUST01
    // Row 1: CUST02 — invalid (prevKey updated to CUST02 regardless)
    // Row 2: CUST01 — zero valid → isFirstOrGroupChange = true (CUST01 ≠ CUST02) → opening_balance
    const rows = [
      row({ customerCode: 'CUST01', increase: 100_000, sourceRow: 1 }),
      row({ customerCode: 'CUST02', increase: 0, sourceRow: 2 }),
      row({ customerCode: 'CUST01', increase: 0, sourceRow: 3 }),
    ];
    const validated: ValidateResult[] = [validResult(), invalidResult, validResult()];
    const results = buildResultRows(rows, validated, NO_HOLIDAYS);
    expect(results[2].calculateStatus).toBe('opening_balance');
  });
});

// ── Payment due dates (port-spec §6) ─────────────────────────────────────────

describe('buildResultRows — payment due dates', () => {
  it('T-070 paymentDueDate = documentDate + paymentPeriod (computed for all types incl. decrease)', () => {
    const r = row({ documentDate: ED_20240101, paymentPeriod: 30, decrease: 100_000 });
    const [result] = buildResultRows([r], [invalidResult], NO_HOLIDAYS);
    expect(result.type).toBe(0);
    expect(result.paymentDueDate).toBe(ED_20240131);
  });

  it('T-071 paymentDueDate1 = documentDate + paymentPeriod1 when fixed date is null', () => {
    const r = row({ documentDate: ED_20240115, increase: 100_000, paymentPeriod: 30 });
    const [result] = buildResultRows([r], [validResult(baseLevel())], NO_HOLIDAYS);
    // 2024-01-15 + 20 = 2024-02-04
    expect(result.paymentDueDate1).toBe(ED_20240204);
  });

  it('T-072 fixed paymentDueDate1 in level config takes priority over period-based calculation', () => {
    const lv = { ...baseLevel(), paymentDueDate1: ED_20240131, paymentPeriod1: 20 };
    const r = row({ documentDate: ED_20240115, increase: 100_000, paymentPeriod: 30 });
    const [result] = buildResultRows([r], [validResult(lv)], NO_HOLIDAYS);
    expect(result.paymentDueDate1).toBe(ED_20240131);
  });

  it('type=-1 rows have null paymentDueDate1/2/3', () => {
    const [r1] = buildResultRows([row({ increase: 0 })], [validResult(baseLevel())], NO_HOLIDAYS);
    expect(r1.paymentDueDate1).toBeNull();
  });
});
