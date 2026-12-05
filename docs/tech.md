# Verified APIs and versions (bonus web)

Verified on 2026-12-04 (today in the registry). Rule: exact pins, each version released at least 7 days before 2026-12-04
(released on or before 2026-11-27). Dates are npm `time` values. Reference project: `../phamhuuthien` (its `docs/tech.md`
holds the verified Cloudflare patterns repeated below).

## Pinned versions

| Package | Version | Released | Note |
|---|---|---|---|
| node (`.nvmrc`) | 22.23.1 | n/a | same as `../phamhuuthien/.nvmrc`; the shell here has Node 26, so use `nvm use` |
| react, react-dom | 19.3.1 | 2026-10-14 | |
| @mui/material, @mui/icons-material | 9.6.0 | 2026-11-23 | |
| @emotion/react / @emotion/styled | 11.14.0 / 11.14.1 | 2024-12-09 / 2025-06-26 | |
| vite | 8.4.0 | 2026-11-26 | 8.4.1 is 2 days old; Group 2 confirms it builds, fallback 8.3.5 (used by the reference) |
| @vitejs/plugin-react | 6.3.0 | 2026-11-09 | |
| vitest | 5.1.2 | 2026-11-25 | |
| typescript | 5.9.3 | 2025-09-30 | newer 6.x/7.x exist; not adopted because they are not verified with this Vite/Vitest set |
| wrangler | 4.171.0 | 2026-12-03 | security exception to the 7-day rule: 4.168.0 pulled `ws` with GHSA-37g9-w4hg-h9qr (memory DoS, high); 4.171.0 fixes it, `npm audit` = 0 |
| jsdom | 31.0.1 | 2026-11-13 | |
| @testing-library/react / dom / jest-dom | 16.3.3 / 10.4.2 / 8.0.0 | 2026-08-27 / 2026-09-13 / 2026-11-19 | if jest-dom 8 breaks Vitest, fall back to 7.0.1 (reference) |
| @types/react / @types/react-dom / @types/node | 19.3.3 / 19.3.0 / 22.20.7 | 2026-11-25 / 2026-09-09 / 2026-11-25 | types/node on the 22 line to match `.nvmrc` |
| read-excel-file | 9.3.20 | 2026-11-19 | |
| write-excel-file | 4.1.1 | 2026-06-08 | |
| fflate | 0.8.3 | 2026-05-16 | direct pin for the zip pre-scan; it is also a dependency of both Excel libraries |

`npm audit --omit=dev` on read-excel-file + write-excel-file + fflate in a scratch project: 0 vulnerabilities.
Not used: `xlsx` (SheetJS) 0.18.5 on npm is from 2022 and unmaintained there; `exceljs` 4.4.0 is from 2023 and heavy;
`jose` is not needed (no JWT in the final design); `fake-indexeddb` is not needed (no IndexedDB).

## Excel: read-excel-file 9.3.20 (verified by running it)

- Pure JavaScript, no WebAssembly (dependencies: fflate, saxen, unzipper-esm, worker-f). The CSP therefore needs no
  `'wasm-unsafe-eval'`.
- **Inside our own Web Worker use `read-excel-file/web-worker`**. Node tests use `read-excel-file/node`.
  **Correction (2026-12-05, verified in Microsoft Edge):** every browser entry still unzips with fflate's async `unzip`, which
  spawns decompression workers from `blob:` URLs for large entries (`modules/zip/unzipFromUint8Array.js`, `worker-f`). With CSP
  `worker-src 'self'` the parse hangs silently, so the CSP must be `worker-src 'self' blob:`. The earlier note ("does not spawn
  another worker", from the README) was wrong. Node tests cannot see this; the browser E2E run does.
- `import { readSheet } from 'read-excel-file/node'`; `await readSheet(input, sheetNameOrNumber)` returns `(string | number | boolean | Date | null)[][]`.
  Default export `readXlsxFile(input)` returns `[{ sheet, data }]` for all sheets. A sheet is selected by name (`'Data'`) or 1-based number.
- Run on `data/input.xlsx` (10.7 MB, 13 sheets): `Data` = 31,979 rows in 2.8 s (Node), `level_config` 43 rows, `holiday_config` 15 rows
  (header row `date`). Cell types seen: `string`, `number`, `Date`, `null`. **Dates are `Date` objects at UTC midnight**
  (for example `2024-02-06T00:00:00.000Z`), so convert with `Math.floor(date.getTime() / 86400000)` to epoch-days and never use local-time getters.
  A header-only sheet can come back empty; empty rows are skipped by the library.
- Errors: `InvalidInputError`, `InvalidSpreadsheetError`, `SheetNotFoundError` (exported from the same entry).

## Excel: write-excel-file 4.1.1 (verified by running it)

- `import writeExcelFile from 'write-excel-file/browser'` (`.toBlob()`, `.toFile(name)`); `/node` for tests.
- Multiple sheets: `writeExcelFile([{ data, sheet: 'Summary' }, { data, sheet: 'Result' }])`. A cell is a plain value or
  `{ value, type, format, fontWeight, ... }` with `type` `String | Number | Boolean | Date | 'Formula'`.
- **Formula injection:** the library writes a `String` cell as a shared string (`t="s"`); a value such as `=HYPERLINK("http://x","y")` or
  `@SUM(A1)` produced no `<f>` element and reads back as the same text (checked in the unzipped `sheet1.xml`). A formula is only written if `type: 'Formula'`
  is used. **There is no `quotePrefix` option.** Decision (see `decisions.md`): the export writer never uses `type: 'Formula'`, and a test unzips the output and
  asserts there is no `<f>` element and that cells starting with `= + - @ \t \r \n` read back unchanged. A leading apostrophe is not added (it would be a visible
  character and would alter the data).
- Numbers are written as numbers (`-123456` stays numeric); never changed by the escaping rule.

## Zip limits (fflate 0.8.3, verified by running it)

- `unzipSync(bytes, { filter: (file) => { … return false } })` visits every entry with `file.name`, `file.size` (compressed) and `file.originalSize`
  (declared uncompressed, from the central directory) without inflating any entry. Use it to reject by declared size, entry count and ratio first.
- Declared sizes are attacker-controlled, so also count real bytes: `new Unzip()`, `register(UnzipInflate)`, `onfile = file => { file.ondata = (err, chunk, final) => … }`,
  `file.start()`, `push(chunk, final)`. Abort (call `file.terminate()` / stop pushing) when the running total passes the cap.
  On `data/input.xlsx`: 55 entries, declared 115.5 MB uncompressed (one sheet XML is 105 MB, 9.4 MB compressed), counted 115.5 MB in 0.35 s.
- Consequence for the plan: the real file inflates to about 116 MB and a ratio of about 11:1. The plan's caps (upload 20 MiB, inflated 200 MiB, ratio 100:1, 10 sheets)
  admit it; **the per-sheet limit must apply to the sheets we read, not the whole workbook count** (the file has 13 sheets, so "sheets ≤ 10" must be raised to **≤ 20**; recorded in `decisions.md`).

## Cloudflare (sources in `../phamhuuthien/docs/tech.md` plus checks on 2026-12-04)

- **Static assets headers:** `public/_headers` is copied to `dist/_headers` and applied to static asset responses only; it is **not applied to responses generated by
  the Worker**, including everything under `run_worker_first`. So `/api/*` responses must set `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, etc. in
  code. Limits: 100 rules, 2,000 characters per line. Source: https://developers.cloudflare.com/workers/static-assets/headers/
  (still to confirm by `wrangler dev` in Group 5: `_headers` on the SPA-fallback `index.html`).
- **Worker + assets:** `main`, `assets.directory`, `assets.binding = "ASSETS"`, `assets.not_found_handling = "single-page-application"`,
  `assets.run_worker_first = ["/api/*"]`; non-API requests go straight to assets. Pattern as in `../phamhuuthien/wrangler.jsonc`.
- **D1 binding:** `"d1_databases": [{ "binding": "DB", "database_name": "bonus-demo", "database_id": "<pinned after first provision>" }]`; `env.DB.prepare(sql).bind(...)`,
  `.run() / .all() / .first(column?) / .raw()`, `env.DB.batch([...])` = one transaction, rolled back on any failure and counted as one query against the per-invocation limit.
  Parameters `?` / `?NNN` only, at most 100 per query. Source: https://developers.cloudflare.com/d1/worker-api/d1-database/ , `.../prepared-statements/`.
- **D1 types:** `ArrayBuffer` binds as `BLOB` but reads back as a JavaScript **array of numbers** (`Array.from`), which is wasteful for chunks. **Decision: store each chunk as
  base64 `TEXT`** (a 1 MiB compressed chunk is about 1.4 MB of base64, under the 2,000,000-byte row limit). Use `STRICT` tables. Never bind `undefined` (D1_TYPE_ERROR).
  Source: https://developers.cloudflare.com/d1/worker-api/ (Type conversion).
- **D1 limits (Free):** 100,000 rows written/day, 5,000,000 rows read/day, 5 GB account storage, **500 MB per database**, 2,000,000 bytes per row, 100 KB per statement,
  50 queries per Worker invocation (a `batch()` counts as one). Source: https://developers.cloudflare.com/d1/platform/limits/ , `.../pricing/`.
  Time Travel (point-in-time restore) keeps 7 days on Free.
- **Migrations:** `npx wrangler d1 migrations apply <db> --local|--remote`; SQL files in `migrations/` (configure `migrations_dir = "worker/migrations"` in the D1 binding).
- **Rate limiting binding:** `"ratelimits": [{ "name": "LOGIN_IP_LIMIT", "namespace_id": "1001", "simple": { "limit": 5, "period": 60 } }]`, `await env.LOGIN_IP_LIMIT.limit({ key })`
  → `{ success }`; `period` is 10 or 60; counters are per Cloudflare location and approximate. Namespace ids must be unique integers (as strings).
  Source: https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/
- **Web Crypto in Workers:** `crypto.subtle.sign/verify` with `HMAC` + `SHA-256`, `crypto.subtle.digest('SHA-256', …)`, and the non-standard
  `crypto.subtle.timingSafeEqual(a, b)` (both buffers must be equal length, so compare SHA-256 digests). Source: https://developers.cloudflare.com/workers/runtime-apis/web-crypto/
- **Secrets:** `npx wrangler secret put NAME` for production; `.dev.vars` (git-ignored) for `wrangler dev`. Not set as Workers Builds build variables.
- **Cookies:** `__Host-` prefix requires `Secure`, `Path=/`, no `Domain`. Chrome accepts `Secure` cookies on `http://localhost`; Safari does not. Group 5 tests with the dev flag.
- **Tests for the Worker:** reuse the approach of `../phamhuuthien/worker/testDb.ts`: Node's built-in `node:sqlite` (`DatabaseSync`, Node 22.23) behind a D1-shaped adapter
  (`prepare/bind/run/first/all/batch`), so tests run the real SQL; add a row-written counter for the "32k-row run writes ≤ 50 rows" assertion.
- **Browser:** `CompressionStream('gzip')` / `DecompressionStream('gzip')` are available in current browsers and in Node 22 (used for chunking); `crypto.getRandomValues` and
  `crypto.subtle` need a secure context (HTTPS or localhost).
