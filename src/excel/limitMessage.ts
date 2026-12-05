/**
 * Vietnamese message for a parser-limit error, with the limit and (for size) the file's own size.
 * Never includes cell content: only codes, numbers and the file size.
 */
import { LimitError, MAX_UPLOAD, MAX_INFLATED, MAX_ROWS, MAX_CELL_TEXT } from './limits'

const mb = (n: number) => `${(n / 1_048_576).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} MB`

export function limitMessage(err: LimitError, fileBytes: number): string {
  switch (err.code) {
    case 'size': return `File ${mb(fileBytes)} vượt giới hạn ${mb(MAX_UPLOAD)}.`
    case 'extension': return 'Chỉ nhận file .xlsx (không nhận .xls hoặc .xlsm).'
    case 'format': return 'File không phải định dạng .xlsx hợp lệ.'
    case 'ratio': return 'File có tỷ lệ nén bất thường (trên 100 lần), có thể là file độc hại.'
    case 'uncompressed': return `Nội dung file sau giải nén vượt giới hạn ${mb(MAX_INFLATED)}.`
    case 'slim': return 'Dữ liệu cột A–Q của sheet Data quá lớn để xử lý an toàn trên trình duyệt. Hãy tách file theo kỳ hoặc chi nhánh.'
    case 'part': return 'Một phần của file (chuỗi dùng chung, kiểu định dạng hoặc sheet cấu hình) quá lớn để xử lý an toàn.'
    case 'config': return 'Sheet level_config hoặc holiday_config có quá nhiều dòng (tối đa 10.000).'
    case 'sheets': return 'File có quá nhiều sheet (tối đa 20).'
    case 'row': return `Sheet Data có hơn ${MAX_ROWS.toLocaleString('vi-VN')} dòng. Hãy tách file theo kỳ hoặc chi nhánh.`
    case 'cell': return `Có ô dài hơn ${MAX_CELL_TEXT.toLocaleString('vi-VN')} ký tự.`
    case 'amount': return 'Có số tiền không hợp lệ hoặc quá lớn.'
    default: return 'File vượt giới hạn xử lý.'
  }
}
