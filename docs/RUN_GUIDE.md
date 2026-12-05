# HƯỚNG DẪN CHẠY ỨNG DỤNG WEB

## Local development

### Yêu cầu
- Node 22.23.1 (kiểm tra `.nvmrc`)
- npm 10+

### Cài đặt

```bash
npm ci
```

### Chuẩn bị `.dev.vars`

```bash
cp .dev.vars.example .dev.vars
openssl rand -base64 18   # dùng làm APP_PASSWORD (tạo lại nếu Worker báo 503)
openssl rand -base64 32   # dùng làm SESSION_SECRET
```

Điền vào `.dev.vars` (file này bị git bỏ qua, không commit):

```
APP_USER=<tên đăng nhập>
APP_PASSWORD=<giá trị openssl thứ nhất>
SESSION_SECRET=<giá trị openssl thứ hai>
DEV_INSECURE_COOKIE=1
```

Worker từ chối chạy (trả 503) nếu mật khẩu ngắn hơn 16 ký tự, có ít hơn 3 loại ký tự, hoặc còn là giá trị mẫu `change-me`.
`DEV_INSECURE_COOKIE=1` chỉ dùng khi chạy trên `localhost`. Safari không nhận cookie `Secure` trên `http://localhost`, nên dùng Chrome hoặc Edge.

### Chạy local

```bash
npx wrangler d1 migrations apply bonus-demo --local   # lần đầu: tạo bảng trong D1 local
npx wrangler dev                                       # build giao diện rồi chạy Worker + D1 local
# → http://localhost:8787
```

Mở `http://localhost:8787` và đăng nhập bằng `APP_USER` / `APP_PASSWORD` trong `.dev.vars`.
`npm run dev` (Vite, cổng 5173) chỉ chạy giao diện, không có API, nên không đăng nhập được; chỉ dùng để chỉnh giao diện.

---

## Hướng dẫn sử dụng

### Bước 1: Chuẩn bị file Excel

File Excel cần có **4 sheet** (xem mẫu: bấm **"Tải file mẫu"** trên app):

| Sheet | Nội dung |
|-------|----------|
| `Data` | Sổ chi tiết TK 131 (phát sinh tăng/giảm) — tối đa 200.000 dòng; app chỉ đọc cột A–Q |
| `level_config` | Cấu hình kỳ hạn + mức thưởng theo vụ việc (mã vụ việc + phương thức bán) |
| `holiday_config` | Danh sách ngày nghỉ lễ (cột A: ngày) |
| `bonus_rates` | **(Tùy chọn)** Tỷ lệ % chiết khấu theo vụ việc + hình thức bán, dùng để tính tiền thưởng cuối |

Giới hạn:
- File ≤ 64 MB, tối đa 20 sheet, tối đa 200.000 dòng dữ liệu, ô ≤ 1.000 ký tự
- Sheet `bonus_rates` (nếu có): tối đa 500 dòng; vượt quá sẽ hiển thị cảnh báo và bỏ qua dòng thừa
- File quá lớn: tách theo kỳ hoặc chi nhánh. Thông báo lỗi ghi rõ giới hạn bị vượt
- Ví dụ đã thử: file 35,5 MB / 116.672 dòng đọc khoảng 7 giây; file 57 MB / 188.593 dòng khoảng 12 giây

### Sheet `bonus_rates` (tùy chọn)

Nếu có sheet này, app sẽ tính **tiền thưởng cuối cùng** (final_bonus) = `round(bonus_N × tỷ lệ_N / 100)` riêng lẻ, sau đó cộng lại.

| Cột | Yêu cầu | Ví dụ | Ghi chú |
|-----|---------|-------|---------|
| `seasonal_code` | Text | `HETHU2024`, `*` | Mã vụ việc; `*` = wildcard (match tất cả); không phân biệt hoa/thường, bỏ khoảng trắng hai đầu |
| `sales_method` | Text | `Bán mặt`, `*` | Hình thức bán; `*` = wildcard; không phân biệt hoa/thường, bỏ khoảng trắng hai đầu |
| `rate_1` | Số, 0–100 | `1.5`, `1,5` | Tỷ lệ % mốc 1; chấp nhận số thập phân (dấu chấm hoặc dấu phẩy); hàng sai sẽ bỏ qua kèm cảnh báo |
| `rate_2` | Số, 0–100 | `0.5`, `0,5` | Tỷ lệ % mốc 2 |
| `rate_3` | Số, 0–100 | `0.2`, `0,2` | Tỷ lệ % mốc 3 |

**Ưu tiên khớp** (khi có nhiều hàng):
1. Cấp 1: (mã chính xác, hình thức chính xác)
2. Cấp 2: (mã chính xác, `*`)
3. Cấp 3: (`*`, hình thức chính xác)
4. Cấp 4: (`*`, `*`)

**Ví dụ**:

| seasonal_code | sales_method | rate_1 | rate_2 | rate_3 |
|---|---|---|---|---|
| HETHU2024 | Bán mặt | 2 | 1 | 0.5 |
| HETHU2024 | * | 1 | 0.5 | 0.2 |
| * | * | 1 | 0.5 | 0.2 |

Khi tính cho dòng có (HETHU2024, Bán mặt): dùng hàng 1 (khớp đầy đủ).
Khi tính cho dòng có (HETHU2024, Online): dùng hàng 2 (mã khớp, hình thức `*`).
Khi tính cho dòng có (HE2025, Online): dùng hàng 3 (`*,*`).

**Hàng lỗi** sẽ bị bỏ qua kèm cảnh báo:
- Dòng trùng lặp (cùng seasonal_code + sales_method) → giữ lại dòng thứ nhất
- Giá trị `rate_*` không phải số hữu hạn hoặc nằm ngoài 0–100
- Dòng vượt 500 → cảnh báo "bonus_rates: hơn 500 dòng; chỉ đọc 500 dòng đầu"

### Bước 2: Đăng nhập

Nhập username + password → Session cookie (8 giờ).

### Bước 3: Tổng quan dữ liệu

1. Bấm **"Chọn file Excel"** → App import và phân tích trong Web Worker
2. Màn hình **Tổng quan dữ liệu** hiển thị:
   - **Thống kê**: Số dòng, khách hàng, chi nhánh, khoảng thời gian (Từ—Đến), tổng tăng/giảm
   - **Danh sách giá trị**: Từng field (Mã vụ việc, Hình thức bán, Chi nhánh, TK đối ứng, Kỳ thanh toán) với số lần xuất hiện, giới hạn 200 giá trị (hiển thị "còn N giá trị khác" nếu vượt). Mỗi bảng hiện 10 giá trị đầu; bấm **"Xem thêm"** để xem toàn bộ (tối đa 200, cập nhật sau khi gộp)
   - **Cảnh báo giá trị trùng** (look-alike): Các giá trị "có thể trùng" do khác cách viết (ví dụ: "Bán mặt" vs " bán mặt", "Bán mặt " vs "bán  mặt"). Bấm **"Gộp…"** để xác nhận gộp các cách viết thành một giá trị chính tắc (sẽ ảnh hưởng đến kết quả; thay đổi được ghi lại trong kỳ)
   - **Dòng thiếu**: Số dòng có trường bắt buộc rỗng hoặc null (documentNumber, documentDate, paymentPeriod, seasonalCode, salesMethod, customerCode, branch)
   - **Cấu hình mức thưởng**: Cặp (mã vụ việc, hình thức bán) không có cầu hình trong level_config; dòng có kỳ hạn vượt tất cả 3 mốc. Nếu có, sửa file Excel hoặc level_config trước khi tính.
   - **Cấu hình ngày lễ**: Số ngày lễ, khoảng thời gian
   - **Tỷ lệ % chiết khấu** (nếu sheet `bonus_rates` có): Danh sách tỷ lệ tìm được; cặp (mã, hình thức) trong Data không có tỷ lệ sẽ được liệt kê dưới "Những cặp không có tỷ lệ"
   - **Điểm chất lượng dữ liệu**: 
     - **Xanh** (Good): Không có vấn đề chặn tính toán
     - **Vàng** (Warning): Có cảnh báo (cách viết trùng, trường tùy chọn thiếu)
     - **Đỏ** (Critical): Từ 5 % trở lên dòng sẽ bị validation từ chối, hoặc không có cấp độ cho bất kỳ cặp nào
3. Bấm **"Tính toán"** để chạy FIFO; hoặc **"Chọn file khác"** nếu cần đổi file

### Bước 4: Kết quả

- **Summary**: Tổng số dòng, tổng tiền đủ ĐK thưởng (chưa nhân %), Đủ ĐK mốc 1/2/3; nếu có tỷ lệ % chiết khấu thêm cột tiền thưởng cuối cùng (tiền thưởng cuối)
- **Khách hàng có thưởng cao nhất**: Top 10 khách hàng (mã và tên), nếu có tỷ lệ % thêm cột tiền thưởng cuối
- **Warnings**: Dữ liệu lỗi, trùng chứng từ, không có tỷ lệ %; danh sách cách viết đã gộp (nếu có)
- **Tổng thanh toán / Đã đối trừ thưởng / Còn lại**: Ba số tiền tổng
- **Nút xuất**:
  - **Xuất Excel (Ctrl+E)**: 3 sheet (Summary + Result + Matching Detail), plus sheet **Merges** nếu có gộp cách viết
  - **Xuất danh sách dòng cần sửa**: `CKTT_can_sua.xlsx` ghi tất cả lỗi dữ liệu (trường thiếu, không có cấu hình, kỳ hạn vượt, cách viết lạ, không có tỷ lệ %)

### Bước 5: Xem chi tiết khách hàng

Bấm **"Xem chi tiết khách hàng"** từ màn hình kết quả:
1. **Bảng khách hàng toàn bộ**: 
   - Tìm kiếm theo mã hoặc tên khách hàng
   - Lọc theo chi nhánh, mã vụ việc
   - Sắp xếp theo tiền thưởng mỗi mốc, tổng tiền, **tiền thưởng cuối** (nếu có tỷ lệ %)
   - Hiển thị 50 khách hàng mỗi trang
   - Bấm vào hàng để xem chi tiết FIFO
2. **Chi tiết FIFO khách hàng**: Xem từng bước FIFO theo thứ tự (chia theo nhóm chi nhánh × mã vụ việc; 10 nhóm mỗi trang, 100 bước mỗi trang trong một nhóm):
   - **Tồn trước** (stack trước): Danh sách khoản giảm chưa match (loại, ngày, số tiền), tối đa 50 item
   - **Từng cặp đối trừ** (match): Khoản giảm, ngày thanh toán, số tiền match, mốc thưởng (mốc 1/2/3 / không thưởng) và lý do (ví dụ: "Ngày TT 2024-01-15 ≤ hạn mốc 1 2024-02-15 → mốc 1")
   - **Tồn sau** (stack sau): Khoản giảm còn lại chưa match
   - **Dòng lỗi / Dòng mở đầu kỳ**: Hiển thị riêng (không tính vào FIFO)
   - Nếu có tỷ lệ % chiết khấu: hiển thị cột **tỷ lệ áp dụng** cho từng dòng
3. **Kỳ cũ**: Nếu kỳ được lưu trước khi có tính năng này, hiển thị "Lưu lại kỳ để xem chi tiết". Tính lại và lưu kỳ mới.

### Bước 6: Xuất kết quả

Bấm **"Xuất Excel"** → Download file gồm 3–4 sheet:
- **Summary**: Tổng theo khách hàng (bonus_1/2/3 đủ điều kiện thưởng, chưa nhân %). Nếu có tỷ lệ % thêm cột: `final_bonus_1`, `final_bonus_2`, `final_bonus_3` (tiền thưởng cuối sau nhân %), `final_total`, `rate_key` (tỷ lệ áp dụng)
- **Result**: Chi tiết từng dòng + bonus_1/2/3. Nếu có tỷ lệ % thêm cột: `rate_1`, `rate_2`, `rate_3` (tỷ lệ áp dụng cho dòng)
- **Matching Detail**: Từng cặp đối trừ (increase ↔ decrease)
- **Merges** (nếu gộp cách viết): Danh sách các gộp được thực hiện (field, cách viết gốc, cách viết chính tắc)

### Bước 7: Lưu kỳ

Bấm **"Lưu kỳ"**:
- Nhập tên (bắt buộc, lỗi inline nếu để trống)
- Chọn kỳ: mặc định = tháng mới nhất trong dữ liệu, hoặc nhập thủ công `YYYY-MM` (lỗi inline nếu không đúng định dạng)
- Xác nhận → Lưu vào D1

Nếu thoát app hoặc chọn file khác mà chưa lưu, hiển thị **cảnh báo**. Nếu có kết quả chưa lưu, không thể chọn file khác hoặc logout mà không xác nhận (dialog "Lưu kỳ hay bỏ qua?").

### Bước 8: Quản lý kỳ

- **Danh sách kỳ**: Menu "Các kỳ đã lưu" trên app bar
- **Xem lại**: Chọn kỳ cũ → Xem summary, export lại, xem chi tiết từng khách hàng
- **Xóa**: Icon thùng rác bên kỳ
- **Xóa tất cả**: Bấm vào menu "Các kỳ đã lưu" → "Xóa toàn bộ" (yêu cầu xác nhận)

### Theme

Bấm icon moon/sun ở góc để chuyển Light ↔ Dark.

---

## Test với dữ liệu mẫu

### File mẫu có sẵn

```
data/input.xlsx          Dữ liệu thực (32k rows)
public/template.xlsx     File mẫu (nút "Tải file mẫu"); bản sao ở data/template.xlsx
data/dart_reference.json.gz  Reference từ Dart app (parity test)
```

### Test manual

1. **Local**: Chạy `npm run dev` + `npx wrangler dev`
2. **Đăng nhập**: Dùng `.dev.vars`
3. **Import `data/input.xlsx`**
   - Tổng quan: 31,965 data rows, 26,377 khách hàng, ...
   - Expected: Exact parity với Dart app (TS port)
4. **Kết quả**: Kiểm tra cards, warnings, top records
5. **Chi tiết**: Chọn khách hàng, xem từng bước FIFO
6. **Xuất**: 3 sheet, format đúng, không có lỗi

---

## Chạy automated tests

```bash
npm test                           # Tất cả tests (397)
npm test -- tests/parity.test     # Parity test (TS vs Dart app)
npm test -- tests/core            # Core pipeline (parse, FIFO, sort)
npm test -- tests/main-thread     # Kiểm tra heavy work ở Web Worker
```

### Parity test

So sánh TS pipeline vs Dart app trên `data/input.xlsx`:

```bash
npm test -- tests/parity.test
```

Expected: **0 differences** trên 31,965 rows và 26,377 matching rows.

Nếu `data/dart_reference.json.gz` cần regenerate (input.xlsx thay đổi):

```bash
# Chạy Dart app từ tag flutter-final trên input.xlsx, dump output
# (xem scripts/dart-reference/README.md)
```

### Chạy một file test

```bash
npm test -- tests/core/parse.test
npm test -- tests/core/fifo.test
npm test -- tests/excel/write.test
```

---

## Troubleshooting

| Lỗi | Giải pháp |
|-----|-----------|
| Lỗi login (503) | Kiểm tra `.dev.vars`: password ≥16 ký tự, ≥3 loại (lower, upper, digit, symbol); session secret ≥32 ký tự |
| File không được nhận | Kiểm tra định dạng: `.xlsx` file, 3 sheet (Data, level_config, holiday_config), quá file size? |
| Import nhưng không thấy tổng quan | Kiểm tra console browser (F12 → Console), Worker logs, database (D1) |
| Theme không lưu | Lưu được trong localStorage; reload page để verify |
| Logout nhưng vẫn tạo được request | Session cookie hết hạn tự động (8 giờ), hoặc clear cookies browser |

---

## Browser compatibility

- **Chrome/Edge/Firefox**: Full support (Windows, macOS, Linux)
- **Safari**: Local dev cần `DEV_INSECURE_COOKIE=1` trong `.dev.vars` (Safari không accept Secure cookies trên http://localhost)
- Production: HTTPS + `__Host-session` cookie (Secure + HttpOnly + SameSite=Strict)
