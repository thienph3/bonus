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
| `Data` | Sổ chi tiết TK 131 (phát sinh tăng/giảm) — ≤100k rows |
| `level_config` | Cấu hình kỳ hạn + mức thưởng theo vụ việc (mã vụ việc + phương thức bán) |
| `holiday_config` | Danh sách ngày nghỉ lễ (cột A: ngày) |

Giới hạn:
- Upload ≤ 20 MiB
- Uncompressed ≤ 200 MiB, ratio ≤ 100:1
- Sheet ≤ 20, rows ≤ 100k, cell text ≤ 1000 ký tự

### Bước 2: Đăng nhập

Nhập username + password → Session cookie (8 giờ).

### Bước 3: Import & Tính toán

1. Bấm **"Chọn file Excel"** (hoặc kéo file vào)
2. App tự động: Import → Validate → Tính FIFO trong Web Worker → Lưu trên D1
3. Chờ processing bar hoàn thành

### Bước 4: Xem kết quả

- **Summary**: Tổng records, tổng bonus, số lỗi
- **Top records**: 20 khoản có bonus cao nhất
- **Warnings**: Dữ liệu lỗi, trùng chứng từ, reconciliation mismatch

### Bước 5: Xuất kết quả

1. Bấm **"Xuất Excel"** → Download file gồm 3 sheet:
   - **Summary**: Tổng theo khách hàng (nếu không nhập %, chỉ hiện bonus_1/2/3)
   - **Result**: Chi tiết từng dòng + bonus_1/2/3
   - **Matching Detail**: Từng cặp đối trừ (increase ↔ decrease)

### Bước 6: Quản lý kỳ

- **Danh sách kỳ**: Dropdown trên app
- **Xem lại**: Chọn kỳ cũ → Export lại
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
   - Kiểm tra: 31,965 data rows, 26,377 matching rows
   - Expected: Exact parity với Dart app (TS port)
4. **Preview**: Kiểm tra cards, warnings, top records
5. **Export**: 3 sheet, format đúng, không có lỗi

---

## Chạy automated tests

```bash
npm test                           # Tất cả tests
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
| Import nhưng không thấy kết quả | Kiểm tra console browser (F12 → Console), Worker logs, database (D1) |
| Theme không lưu | Lưu được trong localStorage; reload page để verify |
| Logout nhưng vẫn tạo được request | Session cookie hết hạn tự động (8 giờ), hoặc clear cookies browser |

---

## Browser compatibility

- **Chrome/Edge/Firefox**: Full support (Windows, macOS, Linux)
- **Safari**: Local dev cần `DEV_INSECURE_COOKIE=1` trong `.dev.vars` (Safari không accept Secure cookies trên http://localhost)
- Production: HTTPS + `__Host-session` cookie (Secure + HttpOnly + SameSite=Strict)
