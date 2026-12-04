/**
 * changeDateByHolidays — exact port of parse_utils.dart `changeDateByHolidays`.
 * See docs/port-spec.md §2.3.
 *
 * NOTE (B3): only dates explicitly in the holiday set are skipped; weekends are
 * NOT skipped unless listed. This is preserved intentionally.
 */

/**
 * Advance `date` (epoch-day) past any consecutive holidays.
 * Caps at 1000 iterations (edge-case guard matching the Dart code).
 * Returns null if date is null; never modifies the input set.
 */
export function changeDateByHolidays(
  date: number | null,
  holidays: ReadonlySet<number>,
): number | null {
  if (date === null) return null;
  let current = date;
  let maxIter = 1000;
  while (holidays.has(current) && maxIter > 0) {
    current += 1;
    maxIter -= 1;
  }
  return current;
}
