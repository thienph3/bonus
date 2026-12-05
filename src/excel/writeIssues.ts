/**
 * buildIssuesWorkbook — build CKTT_can_sua.xlsx, one row per data-quality problem.
 * Uses write-excel-file/browser. Node tests mock with write-excel-file/node. See plan.md #2.
 */
import writeExcelFile from 'write-excel-file/browser'
import type { Cell } from 'write-excel-file/node'
import type { IssueRow } from '../core/issues'
import { strCell } from './escape'

const sc = (v: string | null | undefined): Cell =>
  v !== null && v !== undefined && v !== '' ? strCell(v) : null

const HDR = ['source_row','customer_code','document_number','field','value','problem']

/** Filename for the issues export. */
export function issuesFileName(): string { return 'CKTT_can_sua.xlsx' }

/**
 * Build a single-sheet issues workbook.
 * Values are written as text via strCell (formula injection protection).
 */
export async function buildIssuesWorkbook(issues: IssueRow[]) {
  const hdr = HDR.map((h) => strCell(h)) as Cell[]
  const data = issues.map((r) => [
    { value: r.sourceRow, type: Number } as Cell,
    sc(r.customerCode), sc(r.documentNumber), sc(r.field), sc(r.value), sc(r.problem),
  ])
  return writeExcelFile([{ sheet: 'Issues', data: [hdr, ...data] }])
}
