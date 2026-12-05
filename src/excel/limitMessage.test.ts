import { describe, it, expect } from 'vitest'
import { limitMessage } from './limitMessage'
import { LimitError } from './limits'

describe('limitMessage', () => {
  it('size: states the file size and the limit in MB', () => {
    expect(limitMessage(new LimitError('size', 'x'), 70 * 1_048_576)).toBe('File 70 MB vượt giới hạn 64 MB.')
  })
  it('row: states the row limit and suggests splitting', () => {
    expect(limitMessage(new LimitError('row', 'x'), 0)).toMatch(/hơn 200\.000 dòng.*tách file/)
  })
  it('every limit code has a specific Vietnamese message', () => {
    for (const code of ['extension', 'format', 'ratio', 'uncompressed', 'slim', 'part', 'config', 'sheets', 'cell', 'amount'])
      expect(limitMessage(new LimitError(code, 'x'), 0)).not.toBe('File vượt giới hạn xử lý.')
  })
})
