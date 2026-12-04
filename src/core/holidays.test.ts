import { describe, it, expect } from 'vitest';
import { changeDateByHolidays } from './holidays';

// epoch-day helpers used in this file
// 2024-01-01 = 19723; 2024-02-01 = 19754; 2024-02-06 = 19759
const ED_20240106 = 19_729; // 2024-01-06  (not used below, kept for reference)
const ED_20240120 = 19_742; // 2024-01-20  (Saturday)
const ED_20240206 = 19_759; // 2024-02-06  (Tết first day)
const ED_20240219 = 19_772; // 2024-02-19  (last Tết holiday)
const ED_20240220 = 19_773; // 2024-02-20  (expected result after Tết shift)

void ED_20240106; // prevent "unused variable" error

describe('changeDateByHolidays', () => {
  it('T-073 advances past a contiguous 14-day holiday block (Tết)', () => {
    // holidaySet = 2024-02-06 through 2024-02-19 (14 consecutive days)
    const hs = new Set<number>();
    for (let d = ED_20240206; d <= ED_20240219; d++) hs.add(d);

    const result = changeDateByHolidays(ED_20240206, hs);
    expect(result).toBe(ED_20240220);
  });

  it('T-074 date not in holiday set is unchanged; weekends are NOT skipped', () => {
    // 2024-01-20 is a Saturday; holidaySet is empty
    const result = changeDateByHolidays(ED_20240120, new Set());
    expect(result).toBe(ED_20240120);
  });

  it('T-075 iteration cap: 1001-day holiday set → returns inputDate + 1000 days', () => {
    const start = 10_000;
    const hs = new Set<number>();
    for (let d = start; d <= start + 1000; d++) hs.add(d);
    // 1001 consecutive holidays; cap fires after 1000 iterations
    expect(changeDateByHolidays(start, hs)).toBe(start + 1000);
  });

  it('null input → null output', () => {
    expect(changeDateByHolidays(null, new Set())).toBeNull();
  });
});
