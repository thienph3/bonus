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

File Excel cần có **3 sheet** (xem mẫu: bấm **"Tải file mẫu"** trên app):

| Sheet | Nội dung |
|-------|----------|
| `Data` | Sổ chi tiết TK 131 (phát sinh tăng/giảm) — tối đa 200.000 dòng; app chỉ đọc cột A–Q |
| `level_config` | Cấu hình kỳ hạn + mức thưởng theo vụ việc (mã vụ việc + phương thức bán) |
| `holiday_config` | Danh sách ngày nghỉ lễ (cột A: ngày) |

Giới hạn:
- File ≤ 64 MB, tối đa 20 sheet, tối đa 200.000 dòng dữ liệu, ô ≤ 1.000 ký tự
- File quá lớn: tách theo kỳ hoặc chi nhánh. Thông báo lỗi ghi rõ giới hạn bị vượt
- Ví dụ đã thử: file 35,5 MB / 116.672 dòng đọc khoảng 7 giây; file 57 MB / 188.593 dòng khoảng 12 giây

### Bước 2: Đăng nhập

Nhập username + password → Session cookie (8 giờ).

### Bước 3: Tổng quan dữ liệu

1. Bấm **"Chọn file Excel"** → App import và phân tích trong Web Worker
2. Màn hình **Tổng quan dữ liệu** hiển thị:
   - **Thống kê**: Số dòng, khách hàng, chi nhánh, khoảng thời gian (Từ—Đến), tổng tăng/giảm
   - **Danh sách giá trị**: Từng field (Mã vụ việc, Hình thức bán, Chi nhánh, TK đối ứng, Kỳ thanh toán) với số lần xuất hiện, giới hạn 200 giá trị (hiển thị "còn N giá trị khác" nếu vượt)
   - **Cảnh báo giá trị trùng** (look-alike): Các giá trị "có thể trùng" do khác cách viết (ví dụ: "Bán mặt" vs " bán mặt", "Bán mặt " vs "bán  mặt"). Hãy kiểm tra file Excel và sửa trước khi tính.
   - **Dòng thiếu**: Số dòng có trường bắt buộc rỗng hoặc null (documentNumber, documentDate, paymentPeriod, seasonalCode, salesMethod, customerCode, branch)
   - **Cấu hình mức thưởng**: Cặp (mã vụ việc, hình thức bán) không có cầu hình trong level_config; dòng có kỳ hạn vượt tất cả 3 mốc. Nếu có, sửa file Excel hoặc level_config trước khi tính.
   - **Cấu hình ngày lễ**: Số ngày lễ, khoảng thời gian
3. Bấm **"Tính toán"** để chạy FIFO; hoặc **"Chọn file khác"** nếu cần đổi file

### Bước 4: Kết quả

- **Summary**: Tổng số dòng, tổng tiền đủ ĐK thưởng (chưa nhân %), Đủ ĐK mốc 1/2/3
- **Khách hàng có thưởng cao nhất**: Top 10 khách hàng (mã và tên)
- **Warnings**: Dữ liệu lỗi, trùng chứng từ
- **Tổng thanh toán / Đã đối trừ thưởng / Còn lại**: Ba số tiền tổng

### Bước 5: Xem chi tiết khách hàng

Bấm **"Xem chi tiết khách hàng"** từ màn hình kết quả:
1. **Tìm khách hàng**: Autocomplete theo mã hoặc tên (giới hạn 100 lựa chọn)
2. **Bảng sắp xếp** (Sort table): Thứ tự FIFO, Loại (Tăng/Giảm), Ngày CT, Hạn TT, Số tiền, Thành phần sort key
3. **Từng bước FIFO** (chia theo nhóm chi nhánh × mã vụ việc; 10 nhóm mỗi trang, 100 bước mỗi trang trong một nhóm):
   - **Tồn trước** (stack trước): Danh sách khoản giảm chưa match (loại, ngày, số tiền), tối đa 50 item
   - **Từng cặp đối trừ** (match): Khoản giảm, ngày thanh toán, số tiền match, mốc thưởng (mốc 1/2/3 / không thưởng) và lý do (ví dụ: "Ngày TT 2024-01-15 ≤ hạn mốc 1 2024-02-15 → mốc 1")
   - **Tồn sau** (stack sau): Khoản giảm còn lại chưa match
   - **Dòng lỗi / Dòng mở đầu kỳ**: Hiển thị riêng (không tính vào FIFO)
4. **Kỳ cũ**: Nếu kỳ được lưu trước khi có tính năng này, hiển thị "Lưu lại kỳ để xem chi tiết". Tính lại và lưu kỳ mới.

### Bước 6: Xuất kết quả

Bấm **"Xuất Excel"** → Download file gồm 3 sheet:
- **Summary**: Tổng theo khách hàng (bonus_1/2/3 đủ điều kiện thưởng, chưa nhân %)
- **Result**: Chi tiết từng dòng + bonus_1/2/3
- **Matching Detail**: Từng cặp đối trừ (increase ↔ decrease)

### Bước 7: Lưu kỳ

Bấm **"Lưu kỳ"**:
- Nhập tên (bắt buộc, lỗi inline nếu để trống)
- Chọn kỳ: mặc định = tháng mới nhất trong dữ liệu, hoặc nhập thủ công `YYYY-MM` (lỗi inline nếu không đúng định dạng)
- Xác nhận → Lưu vào D1

Nếu thoát app hoặc chọn file khác mà chưa lưu, hiển thị **cảnh báo**. Nếu có kết quả chưa lưu, không thể chọn file khác hoặc logout mà không xác nhận (dialog "Lưu kỳ hay bỏ qua?").

### Bước 8: Quản lý kỳ

- **Danh sách kỳ**: Dropdown trên app (kỳ mới nhất trên cùng)
- **Xem lại**: Chọn kỳ cũ → Xem summary, export lại
- **Xóa**: Icon thùng rác bên kỳ
- **Xóa tất cả**: Menu (cảnh báo)

### Theme

Bấm icon moon/sun ở góc để chuyển Light ↔ Dark.

---

## Test với dữ liệu mẫu

### File mẫu có sẵn

```
data/input.xlsx          Dữ liệu thực (32k rows)
data/template.xlsx       File mẫu download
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
