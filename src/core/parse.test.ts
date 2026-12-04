import { describe, it, expect } from 'vitest';
import { parseNumber, parseDate } from './parse';

// ── parseNumber ───────────────────────────────────────────────────────────────

describe('parseNumber', () => {
  it('T-010 null → null', () => {
    expect(parseNumber(null)).toBeNull();
  });

  it('T-011 integer unchanged', () => {
    expect(parseNumber(96_900_000)).toBe(96_900_000);
  });

  it('T-012 rounding half-away-from-zero (Dart .round(), not JS Math.round)', () => {
    expect(parseNumber(2.5)).toBe(3);
    // JS Math.round(-0.5) = 0; Dart (-0.5).round() = -1
    expect(parseNumber(-0.5)).toBe(-1);
  });

  it('T-013 empty string → null', () => {
    expect(parseNumber('')).toBeNull();
  });

  it('T-014 string "1234567.8" rounds to 1234568', () => {
    expect(parseNumber('1234567.8')).toBe(1_234_568);
  });

  it('T-015 non-numeric string → null', () => {
    expect(parseNumber('abc')).toBeNull();
  });
});

// ── parseDate ────────────────────────────────────────────────────────────────

describe('parseDate', () => {
  it('T-020 Excel serial > 59 — serial 45248 maps to 2023-11-18', () => {
    // Dart formula: base(1899-12-30) + serial = epoch-day -25569 + 45248 = 19679
    // Note: test-plan listed 19718 but that is 2023-12-27 — the correct value is 19679.
    const d = parseDate(45_248);
    expect(d).not.toBeNull();
    expect(new Date(d! * 86_400_000).toISOString().startsWith('2023-11-18')).toBe(true);
  });

  it('T-021 Excel serial 1 → 1900-01-01 (epoch-day -25567)', () => {
    // serial ≤ 59 path: -25569 + 1 + 1 = -25567
    expect(parseDate(1)).toBe(-25_567);
  });

  it('T-022 Excel serial ≤ 0 → null', () => {
    expect(parseDate(0)).toBeNull();
    expect(parseDate(-1)).toBeNull();
  });

  it('T-023 dd/MM/yyyy text date — "18/12/2023" → epoch-day for 2023-12-18', () => {
    // 2023-01-01 = 19358; +351 days = 19709
    expect(parseDate('18/12/2023')).toBe(19_709);
  });

  it('T-024 yyyy-MM-dd text date — "2023-12-18" → epoch-day 19709', () => {
    expect(parseDate('2023-12-18')).toBe(19_709);
  });

  it('T-025 unparseable string → null', () => {
    expect(parseDate('not-a-date')).toBeNull();
  });

  it('T-026 null → null', () => {
    expect(parseDate(null)).toBeNull();
  });

  it('Date object at UTC midnight returns correct epoch-day', () => {
    // read-excel-file returns Date objects at UTC midnight
    expect(parseDate(new Date('2023-12-18T00:00:00.000Z'))).toBe(19_709);
  });
});
