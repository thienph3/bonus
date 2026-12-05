# Issue: Downloadable template cannot be uploaded

## Summary
`public/template.xlsx` (the "Tải file mẫu" download) names its data sheet `main_data` with 16 English-header columns, but the app reads a
sheet named `Data` whose header row has 17 columns A–Q (STT first).

## Impact
Every user who starts from the template gets "thiếu sheet Data" on upload. Severity: medium (blocks the onboarding path; real exports
from the accounting system work). Present since the web port (`9cddf63`, copied from the Flutter-era asset); found 2026-12-06 while
checking the `bonus_rates` sheet added in PO wave 1.

## Reproduction
1. Download `/template.xlsx` from the start screen.
2. Upload it unchanged.
3. Parsing fails: `readSheet(bytes, 'Data')` finds no such sheet (`src/excel/read.ts:49`, `src/excel/slim.ts:62`).
Even if renamed to `Data`, header detection (`read.ts`, first row with ≥ 17 non-empty cells) finds none: only 16 columns, no STT column,
so every column would also be shifted by one.

## Investigation
- Template sheets: `holiday_config`, `level_config`, `main_data` (29 rows × 16 cols), `bonus_rates`.
- `data/input.xlsx` (real file): `Data` sheet, header row 14 = `STT, Ngày Ct, Số Ct, Diễn giải, Tk đối ứng, Ps tăng, Ps giảm, DC Tăng,
  DC Giảm, Số dư cuối kỳ, Mã vụ việc, Hạn thanh toán, Mã đối tượng, Tên đối tượng, Mã Dvcs, Mã, Hình Thức bán`.
- Flutter reader also used `dec.tables['Data']` (`import_parser.dart:65`), so the template was already stale there.
- `level_config`, `holiday_config` and `bonus_rates` in the template match what the reader expects.
- `end_amount` cells are formulas without cached values (openpyxl-style), which read-excel-file reads as empty.
- No test uploads the template, which is why it went unnoticed.
