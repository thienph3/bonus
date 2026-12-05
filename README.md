# CKTT - Chiết khấu thanh toán đúng hạn

Ứng dụng web (React + TypeScript, hosted on Cloudflare Workers) hỗ trợ kế toán tính **chiết khấu thanh toán đúng hạn** trên TK 131 (Phải thu khách hàng), dựa trên đối trừ công nợ FIFO.

**Lưu ý**: Bản Flutter/Windows cũ được giữ tại tag [`flutter-final`](https://github.com/thienph3/bonus/releases/tag/flutter-final) và branch `backup/flutter-app-2025-12-04`.

## Nghiệp vụ

Dữ liệu đầu vào là sổ chi tiết TK 131:
- **Phát sinh tăng (increase)** = bán hàng (Nợ TK 131)
- **Phát sinh giảm (decrease)** = khách thanh toán (Có TK 131)

Hệ thống gom toàn bộ khoản thanh toán vào stack FIFO theo nhóm (khách hàng, chi nhánh, mã vụ việc), sau đó đối trừ với các khoản mua hàng. Khi đối trừ, so sánh **ngày thanh toán** với **ngày mua hàng + kỳ hạn** để xác định mức thưởng:

| Điều kiện | Kết quả |
|-----------|---------|
| Ngày thanh toán ≤ Ngày mua + period_1 (VD: 30 ngày) | bonus_1 |
| Ngày thanh toán ≤ Ngày mua + period_2 (VD: 45 ngày) | bonus_2 |
| Ngày thanh toán ≤ Ngày mua + period_3 (VD: 60 ngày) | bonus_3 |
| Vượt quá tất cả | Không thưởng |

> **Lưu ý:** bonus_1/2/3 = **số tiền đủ điều kiện thưởng** ở mỗi tier, không phải tiền thưởng thực tế. Bộ phận chính sách sẽ nhân % chiết khấu tương ứng để ra số tiền thưởng cuối cùng.

## Workflow

1. **Đăng nhập** → Nhập username + password (single-user, từ env secrets)
2. **Chọn file Excel** → App import và phân tích dữ liệu trong Web Worker
3. **Tổng quan dữ liệu** → Xem thống kê fields, cảnh báo look-alike, kiểm tra level config
4. **Tính toán** → Bấm "Tính toán" để chạy FIFO trong Web Worker
5. **Kết quả** → Xem summary, warnings, top records, xem chi tiết từng khách hàng
6. **Xuất kết quả** → Export Excel gồm 3 sheet: Summary + Result + Matching Detail
7. **Lưu kỳ** → Dữ liệu được lưu trên D1 (Cloudflare database)
8. **Mở/xóa kỳ** → Chọn từ danh sách các kỳ cũ để xem lại hoặc xóa

## Tính năng (v1)

- Đối trừ FIFO với chi tiết matching (khoản nào match khoản nào)
- Pre-validation: kiểm tra dữ liệu trước khi tính (thiếu field, trùng chứng từ)
- **Tỷ lệ % chiết khấu** (tính tiền thưởng cuối): Sheet `bonus_rates` với ký hiệu `*` (wildcard), ưu tiên khớp đầy đủ → (mã, `*`) → (`*`, hình thức) → (`*`, `*`), tỷ lệ hữu hạn 0–100 %; công thức gộp giống Flutter app
- **Gộp cách viết trùng lặp**: Phát hiện và hợp nhất các cách viết khác nhau (vd: "Bán mặt" vs "bán mặt") — cần xác nhận trước tính toán
- **Xuất danh sách dòng cần sửa**: `CKTT_can_sua.xlsx` ghi tất cả lỗi dữ liệu (trường thiếu, không có cấu hình, cách viết lạ, không có tỷ lệ %)
- Tổng quan dữ liệu: thống kê fields, cảnh báo look-alike giữa các giá trị, kiểm tra level config (cặp mã vụ việc + hình thức bán không có cấu hình; kỳ hạn vượt tất cả mốc), **điểm chất lượng dữ liệu** (xanh/vàng/đỏ — advisory)
- Chi tiết khách hàng: xem từng bước FIFO theo thứ tự, tồn trước/sau, lý do mốc thưởng; **bảng khách hàng toàn bộ** với tìm kiếm, lọc (chi nhánh, mã vụ việc), sắp xếp (gồm tiền thưởng cuối)
- Multi-period: **danh sách các kỳ đã lưu** (sắp xếp, tìm kiếm, Mở/Xuất/Xóa, Xóa toàn bộ)
- Export: Summary + Result + Matching Detail + Merges (khi có gộp) (Excel)
- Light/Dark theme
- Login + session cookie (8h lifetime)
- Delete all data (xóa toàn bộ trên D1)

## Tính năng deferred (v2)

- So sánh giữa các kỳ
- Chỉnh sửa bonus individual
- Kiểm tra mẫu template

## Phát triển & Build

### Yêu cầu
- Node 22.23.1 (xem `.nvmrc`)
- npm 10+ (cài từ Node)

### Cài đặt

```bash
npm ci
```

### Chạy local

```bash
cp .dev.vars.example .dev.vars                         # điền APP_USER, APP_PASSWORD, SESSION_SECRET, DEV_INSECURE_COOKIE=1
npx wrangler d1 migrations apply bonus-demo --local   # lần đầu
npx wrangler dev                                       # build giao diện + chạy Worker và D1 local → http://localhost:8787
```

Cách tạo giá trị cho `.dev.vars`: xem [docs/RUN_GUIDE.md](docs/RUN_GUIDE.md). `npm run dev` chỉ chạy giao diện (không có API).

### Test

```bash
npm test                        # Chạy toàn bộ tests
npm test -- tests/parity.test   # Chỉ chạy parity test (so sánh với Dart app)
npm test -- src/core            # Chỉ chạy tests trong src/core/
```

### Build

```bash
npm run build
npm run predeploy:check  # Kiểm tra trước deploy
```

## Cấu trúc dự án

```
src/
  core/        Thuật toán (parse, validate, sort, FIFO, export) — không DOM
  excel/       Read/write xlsx (thư viện Excel)
  worker/      Web Worker: import + calculate + export (off main thread)
  api/         Browser client cho /api/* (gzip chunking)
  ui/          React + MUI dashboard (single screen)
  theme/       MUI theme config
  assets/      Illustrations
worker/        Cloudflare Worker: auth (login), runs API trên D1, migrations
worker/migrations/
  0001_init.sql     Tables: runs, run_chunks, login_failures
tests/         Vitest: parity, round trip, perf, security, main-thread guard
data/
  input.xlsx              File input mẫu (32k rows, kiểm tra parity)
  dart_reference.json.gz  Output của Dart app (reference cho parity test)
  template.xlsx           File mẫu download cho users
public/
  _headers                CSP + headers cho static assets
wrangler.jsonc           Cloudflare config (D1, rate limits, assets binding)
```

## Deploy và Security

Xem [docs/runbooks/deploy.md](docs/runbooks/deploy.md) để:
- One-time setup (D1 database, secrets)
- Git-connected deploy từ Cloudflare
- Local development (`wrangler dev`, `.dev.vars`)
- Smoke tests
- Password rotation, lock-out recovery, Time Travel

**Trước khi lưu dữ liệu thực**: Thêm Cloudflare Access hoặc MFA (single-factor login là cho demo/sample data).

Thông tin security: 
- Mỗi run lưu dưới dạng gzip+base64 chunks (D1 có limit 100k rows/day)
- D1 encryption at rest (Cloudflare) — Cloudflare mã hóa dữ liệu khi lưu trữ; ứng dụng không mã hóa thêm. Time Travel 7 ngày
- Login rate limits: 5/IP/min + 20/global/min
- Failed-login counter: 20 lần/window → 429 (tự khóa 15 phút)
- Password: ≥16 ký tự, ≥3 loại (lower, upper, digit, symbol)
- Session secret: ≥32 ký tự, HMAC-SHA256 verify

## Tài liệu

| File | Nội dung |
|------|----------|
| [docs/RUN_GUIDE.md](docs/RUN_GUIDE.md) | Hướng dẫn chạy app local + test với file Excel |
| [docs/TESTING.md](docs/TESTING.md) | Vitest: parity test, test suites, chạy một file |
| [docs/LOGIC_CALCULATE.md](docs/LOGIC_CALCULATE.md) | Thuật toán (FIFO, 3-tier bonus) — TS modules |
| [docs/DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md) | D1 schema (runs, run_chunks, login_failures) |
| [docs/REVIEW.md](docs/REVIEW.md) | ⚠️ Flutter app (xem tag flutter-final) |
| [docs/IMPROVEMENTS.md](docs/IMPROVEMENTS.md) | ⚠️ Flutter app (xem tag flutter-final) |
| [docs/runbooks/deploy.md](docs/runbooks/deploy.md) | Deploy, secrets, smoke tests, troubleshooting |
| [docs/tech.md](docs/tech.md) | Verified APIs, versions, Cloudflare patterns |
| [docs/port-spec.md](docs/port-spec.md) | Dart → TS port specification + parity rules |
