/**
 * Streaming row filter for a worksheet XML: keeps only the cells in columns A-Q (the only ones the app reads, port-spec §1.1),
 * so a sheet with dozens of extra formula columns is parsed with a fraction of the memory. The filter never changes what the
 * reader sees in A-Q, and never changes whether a row is "completely empty" (the import stops there):
 * - rows numbered ≤ 30, and rows without an `r` number, are kept untouched (header detection looks at the first 30 rows);
 * - a row with any cell lacking an `r` attribute, or with malformed cell markup, is kept untouched;
 * - a row is slimmed only when one of its A-Q cells is surely non-empty (a non-blank number/text value, not a shared-string
 *   index, whose text is unknown here); otherwise it is kept untouched.
 * Scanning is linear (indexOf only, no backtracking regex over a row). Input arrives in chunks of any size.
 */
import { LimitError } from './limits'

const KEEP = /^[A-Q]$/
const HEADER_ROWS = 30
/** A real ledger row is a few KB; anything this large is refused rather than buffered. */
export const MAX_ROW_CHARS = 1024 * 1024
/** Row elements in the Data sheet (data rows plus header area and trailing empty rows). */
export const MAX_ROW_ELEMENTS = 400_000

/** True only when the reader is certain to see a non-blank value in this cell. */
function surelyNonEmpty(cell: string, open: string): boolean {
  if (/\bt=["']s["']/.test(open)) return false
  if (/\bt=["']inlineStr["']/.test(open)) return /<t\b[^>]*>[^<]*[^\s<]/.test(cell)
  return /<v>[^<]*[^\s<][^<]*<\/v>/.test(cell)
}

/** Splits the inside of a row into cells with indexOf only; null when the markup is not a plain sequence of cells. */
function splitCells(inner: string): { cell: string; open: string }[] | null {
  const out: { cell: string; open: string }[] = []
  let i = 0
  while (i < inner.length) {
    if (!inner.startsWith('<c', i) || !/[\s/>]/.test(inner[i + 2] ?? '')) return null
    const gt = inner.indexOf('>', i)
    if (gt < 0) return null
    const open = inner.slice(i, gt + 1)
    let end = gt + 1
    if (open[open.length - 2] !== '/') {
      const close = inner.indexOf('</c>', gt)
      if (close < 0) return null
      end = close + 4
    }
    out.push({ cell: inner.slice(i, end), open })
    i = end
  }
  return out
}

function slimRow(row: string): string {
  const head = row.slice(0, row.indexOf('>') + 1)
  const rowNo = Number(/\br="(\d+)"/.exec(head)?.[1] ?? 0)
  if (rowNo === 0 || rowNo <= HEADER_ROWS) return row
  const cells = splitCells(row.slice(head.length, -'</row>'.length))
  if (!cells) return row
  const cols = cells.map((c) => /\br="([A-Z]+)\d+"/.exec(c.open)?.[1])
  if (cols.some((c) => c === undefined)) return row
  const kept = cells.filter((_, i) => KEEP.test(cols[i]!))
  if (!kept.some((c) => surelyNonEmpty(c.cell, c.open))) return row
  return head + kept.map((c) => c.cell).join('') + '</row>'
}

const isRowTag = (s: string, at: number) => s.startsWith('<row', at) && /[\s/>]/.test(s[at + 4] ?? '')

/** Feed decoded XML text with `push`, then call `end`; `onOut` receives the filtered XML in order. */
export class RowFilter {
  private buf = ''
  private rows = 0
  constructor(private readonly onOut: (s: string) => void) {}

  push(text: string): void {
    this.buf += text
    let i = 0
    for (;;) {
      let s = this.buf.indexOf('<row', i)
      while (s >= 0 && s + 4 < this.buf.length && !isRowTag(this.buf, s)) s = this.buf.indexOf('<row', s + 4)
      if (s < 0 || s + 4 >= this.buf.length) break
      const gt = this.buf.indexOf('>', s)
      if (gt < 0) break
      if (++this.rows > MAX_ROW_ELEMENTS) throw new LimitError('row', 'Data sheet has too many rows')
      if (this.buf[gt - 1] === '/') { this.onOut(this.buf.slice(i, gt + 1)); i = gt + 1; continue } // <row .../>
      const e = this.buf.indexOf('</row>', gt)
      if (e < 0) { this.rows--; break }
      this.onOut(this.buf.slice(i, s) + slimRow(this.buf.slice(s, e + 6)))
      i = e + 6
    }
    // Keep an incomplete row (or a possible partial "<row" tag) for the next chunk.
    const s = this.buf.indexOf('<row', i)
    const keepFrom = s >= 0 ? s : Math.max(i, this.buf.length - 4)
    if (keepFrom > i) this.onOut(this.buf.slice(i, keepFrom))
    this.buf = this.buf.slice(keepFrom)
    if (this.buf.length > MAX_ROW_CHARS) throw new LimitError('slim', 'A single sheet row exceeds the parsing limit')
  }

  end(): void {
    if (this.buf) this.onOut(this.buf)
    this.buf = ''
  }
}
