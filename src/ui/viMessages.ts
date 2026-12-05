/**
 * Vietnamese display text for the English validation messages produced by src/core/validate.ts (kept in English there
 * for Dart parity). Messages can be joined with "; ", so each known phrase is replaced inside the string.
 */
const PHRASES: [string, string][] = [
  ['Document number is empty', 'Thiếu số chứng từ'],
  ['Payment period is null', 'Thiếu kỳ hạn thanh toán'],
  ['Payment period must be >= 0', 'Kỳ hạn thanh toán phải ≥ 0'],
  ['Missing seasonal_code', 'Thiếu mã vụ việc'],
  ['Missing sales_method', 'Thiếu hình thức bán'],
  ['No matching level config', 'Không tìm được cấu hình mức thưởng phù hợp'],
  ['Duplicate documentNumber:', 'Trùng số chứng từ:'],
]

export function viMessage(msg: string): string {
  return PHRASES.reduce((s, [en, vi]) => s.split(en).join(vi), msg)
}
