# Issue: Uploading a large workbook hangs on "Đang xử lý..." in the browser

## Summary
With CSP `worker-src 'self'`, parsing `data/input.xlsx` never finishes in a real browser; no error is shown.

## Impact
Blocking: the app cannot read real-size files (any zip entry large enough for fflate's async path, here a 105 MB sheet XML). Unit and Node tests pass
because Node has no CSP and tests mock `read-excel-file/web-worker` with `/node`.

## Reproduction
`wrangler dev` + Microsoft Edge headless (/tmp/e2e/probe.mjs): log in, upload `data/input.xlsx`, page stays on "Đang xử lý..." for 60 s; the pipeline
worker is alive with no console error.

## Investigation
`read-excel-file` 9.3.20 browser entries call fflate's async `unzip` (`modules/zip/unzipFromUint8Array.js`), which creates workers from `blob:` URLs
(`worker-f/lib/environment/createWorkerInBrowser.js`). CSP `worker-src 'self'` blocks them. Allowing `blob:` makes the overview appear after about 5 s.
Group 1 research relied on the README's statement that the web-worker entry does not spawn workers; Group 5's local smoke test never uploaded a file.
