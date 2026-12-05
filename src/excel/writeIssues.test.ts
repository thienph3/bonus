// @vitest-environment node
/**
 * Tests for buildIssuesWorkbook. See plan.md #2 (Test strategy: issues export).
 */
import { vi, describe, it, expect } from 'vitest'
vi.mock('write-excel-file/browser', async () => import('write-excel-file/node'))
import { readSheet } from 'read-excel-file/node'
import { unzipSync } from 'fflate'
import { buildIssuesWorkbook, issuesFileName } from './writeIssues'
import type { IssueRow } from '../core/issues'

const issueRow = (overrides: Partial<IssueRow> = {}): IssueRow => ({
  sourceRow: 1, customerCode: 'C01', documentNumber: 'D01',
  field: 'seasonal_code', value: 'SC1', problem: 'Không có cấu hình cấp độ cho cặp này',
  ...overrides,
})

describe('buildIssuesWorkbook', () => {
  it('issuesFileName returns CKTT_can_sua.xlsx', () => {
    expect(issuesFileName()).toBe('CKTT_can_sua.xlsx')
  })

  it('workbook has an Issues sheet with correct headers', async () => {
    const wb = await buildIssuesWorkbook([issueRow()])
    const bytes = new Uint8Array(await (wb as unknown as { toBuffer(): Promise<Buffer> }).toBuffer())
    const rows = await readSheet(bytes, 'Issues')
    expect(rows[0]).toEqual(['source_row','customer_code','document_number','field','value','problem'])
  })

  it('source_row is a number', async () => {
    const wb = await buildIssuesWorkbook([issueRow({ sourceRow: 42 })])
    const bytes = new Uint8Array(await (wb as unknown as { toBuffer(): Promise<Buffer> }).toBuffer())
    const rows = await readSheet(bytes, 'Issues')
    expect(rows[1][0]).toBe(42)
    expect(typeof rows[1][0]).toBe('number')
  })

  it('string values round-trip unchanged', async () => {
    const wb = await buildIssuesWorkbook([issueRow({ value: '=FORMULA', problem: '+test' })])
    const bytes = new Uint8Array(await (wb as unknown as { toBuffer(): Promise<Buffer> }).toBuffer())
    const rows = await readSheet(bytes, 'Issues')
    expect(rows[1][4]).toBe('=FORMULA')
    expect(rows[1][5]).toBe('+test')
  })

  it('no formula elements in the output XML', async () => {
    const wb = await buildIssuesWorkbook([issueRow({ value: '=EVIL' })])
    const bytes = new Uint8Array(await (wb as unknown as { toBuffer(): Promise<Buffer> }).toBuffer())
    const files = unzipSync(bytes)
    for (const [name, data] of Object.entries(files)) {
      if (!name.startsWith('xl/worksheets/')) continue
      expect(new TextDecoder().decode(data)).not.toContain('<f>')
    }
  })

  it('empty issue list produces header-only sheet', async () => {
    const wb = await buildIssuesWorkbook([])
    const bytes = new Uint8Array(await (wb as unknown as { toBuffer(): Promise<Buffer> }).toBuffer())
    const rows = await readSheet(bytes, 'Issues')
    expect(rows.length).toBe(1)  // header only
  })

  it('null documentNumber is written as empty cell', async () => {
    const wb = await buildIssuesWorkbook([issueRow({ documentNumber: null })])
    const bytes = new Uint8Array(await (wb as unknown as { toBuffer(): Promise<Buffer> }).toBuffer())
    const rows = await readSheet(bytes, 'Issues')
    expect(rows[1][2]).toBeNull()
  })
})
