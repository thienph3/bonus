import { describe, it, expect } from 'vitest'
import { viMessage } from './viMessages'

describe('viMessage', () => {
  it('translates a single message', () => {
    expect(viMessage('No matching level config')).toBe('Không tìm được cấu hình mức thưởng phù hợp')
  })
  it('translates every part of a joined message and keeps the document number', () => {
    expect(viMessage('Document number is empty; Missing sales_method')).toBe('Thiếu số chứng từ; Thiếu hình thức bán')
    expect(viMessage('Duplicate documentNumber: CT01')).toBe('Trùng số chứng từ: CT01')
  })
  it('leaves unknown text unchanged', () => {
    expect(viMessage('Số dư đầu kỳ')).toBe('Số dư đầu kỳ')
  })
})
