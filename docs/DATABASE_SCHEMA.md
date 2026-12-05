# DATABASE SCHEMA — D1 (Cloudflare)

SQLite database on Cloudflare D1. Migrations in `worker/migrations/0001_init.sql`. Created and applied via `npx wrangler d1 migrations apply`.

---

## runs

Metadata for each import session. Status progresses: `uploading` → `complete`.

| Column | Type | Constraints | Mô tả |
|--------|------|-------------|--------|
| id | TEXT | PRIMARY KEY | UUID |
| name | TEXT | NOT NULL | Period (e.g., "2024-11") or user-given name |
| period | TEXT | NOT NULL | Format: `YYYY-MM` |
| status | TEXT | NOT NULL, CHECK (IN 'uploading', 'complete') | Uploading ở Browser, complete ở Worker |
| summary | TEXT | | JSON: `{totalConsumed, totalRemaining, ...}` hoặc null (incomplete) |
| created_at | INTEGER | NOT NULL | Epoch milliseconds |

Index: `runs_created` on `created_at` (giúp list by date).

**Lifecycle**:
1. Browser: `POST /api/runs` → `status='uploading'`, summary=null
2. Browser: `PUT /api/runs/:id/chunks/:kind/:seq` → store chunks (gzip+base64)
3. Browser: `POST /api/runs/:id/complete` → Worker validates, sets `status='complete'`, updates summary
4. Browser: `GET /api/runs` → không hiện runs incomplete; `GET /api/runs/:id` → hiện nếu complete

---

## run_chunks

Data chunks (gzip-compressed, base64-encoded JSON). Mỗi run có nhiều chunks, mỗi chunk không quá 2 MB (D1 limit).

| Column | Type | Constraints | Mô tả |
|--------|------|-------------|--------|
| run_id | TEXT | NOT NULL, FK → runs(id) ON DELETE CASCADE | UUID |
| kind | TEXT | NOT NULL, CHECK (IN 'results', 'matching', 'meta') | Loại data |
| seq | INTEGER | NOT NULL | Sequence number (0, 1, 2, ...) |
| data | TEXT | NOT NULL | Base64-encoded gzip JSON |
| bytes | INTEGER | NOT NULL | Compressed size (bytes) — để kiểm tra limit 1.5 MiB/chunk |
| **PK** | | (run_id, kind, seq) | No intermediate table id needed |

**Kinds**:
- **results**: Array of result rows (input rows + matched bonuses). Làm tròn kích thước ≤1.5 MiB.
- **matching**: Array of matching detail rows (each increase ↔ decrease pair). Làm tròn.
- **meta**: Object with `{warnings, summaryRows, validationMessage, totals}`. Thường chỉ 1 chunk.

**Storage**: Stored as base64 TEXT (not BLOB) vì D1 BLOBs read back as number arrays. Base64-to-text ratio: 1 MiB binary → 1.4 MB base64.

**Retrieval** (`GET /api/runs/:id/chunks/:kind/:seq`):
- Read base64 string from D1
- Browser: Decode → gunzip → JSON.parse

---

## login_failures

Failed login counter, used for per-window rate limiting (15-minute windows).

| Column | Type | Constraints | Mô tả |
|--------|------|-------------|--------|
| window | INTEGER | PRIMARY KEY | Floor(epoch seconds / 900) — 15-minute window |
| count | INTEGER | NOT NULL | Failed login count in this window |

**Usage**:
- After failed login, Worker increments: `window = floor(now() / 900)`, `count++`.
- If count reaches 20 in the window, login returns 429 for the rest of the window.
- Rows auto-expire (old windows naturally age out of the lookup).

---

## Relationships

```
runs (1) ←─── (N) run_chunks
         ←─── (N) login_failures (indirect: keyed by epoch window)
```

---

## Constraints & Limits

| Limit | Value | Why |
|-------|-------|-----|
| Upload per chunk | ≤ 1.5 MiB | request body limit |
| Compressed per chunk | measured | stored as base64, monitored for ratio |
| JSON cap | ≤ 64 KiB | per request body (chunks, login payload) |
| Runs per upload session | ≤ 50 | soft cap in validation |
| Chunks per run | ≤ 200 | soft cap (3 kinds × ~65 chunks each for 32k rows) |
| Bytes per run | ≤ 20 MiB | total across all chunks |
| Total database | ≤ 300 MB (D1 Free: 500 MB, reserved for overhead) | |
| Rows written per day | ≤ 100,000 (D1 Free) | A 32k-row run writes ~20-50 rows per kind, so ~50 rows total; many runs fit |

---

## Migration Path (0001_init.sql)

The Worker creates the schema automatically on first use (`worker/schema.ts`, same idempotent statements). Running the
migration by hand is optional. A schema change needs a new statement in `worker/schema.ts` **and** a new migration
file; never edit an existing table definition (`worker/schema.test.ts` keeps the two identical):

```bash
npx wrangler d1 migrations apply bonus-demo --remote
```

For local dev:

```bash
npx wrangler d1 migrations apply bonus-demo --local
```

The migration creates the three tables above with STRICT mode and proper constraints.
