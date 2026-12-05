/**
 * Formula-injection protection for exported string cells.
 *
 * write-excel-file 4.1.1 never emits <f> for String-typed cells — a value
 * starting with `=` is written as a shared string with no formula element
 * (verified by unzipping the output; see docs/tech.md "Formula injection").
 * Safety depends on `type: String` → shared strings path; do not change
 * this to `type: 'Formula'` or omit the type field on data cells.
 *
 * No apostrophe prefix is added: it would be a visible character and would
 * alter the data.  The only guarantee here is `type: String`.
 *
 * See plan.md "Export escaping (W2)" and design-review.md S10.
 */

/**
 * Wraps a string as an explicit String-typed cell for write-excel-file.
 * Always call this for every string data cell; never use type:'Formula' from data.
 */
export function strCell(value: string): { value: string; type: typeof String } {
  return { value, type: String }
}
