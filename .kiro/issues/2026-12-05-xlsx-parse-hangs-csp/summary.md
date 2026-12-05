# Resolution: Large workbook parse hangs in the browser

## Root Cause
read-excel-file/fflate decompress large zip entries in workers created from `blob:` URLs; CSP `worker-src 'self'` blocked them silently.

## Fix Applied
`public/_headers`: `worker-src 'self' blob:` (script-src unchanged); `tests/headers.test.ts` pins it; `docs/tech.md` corrected.

## Prevention
`scripts/e2e/run.mjs` uploads the real `data/input.xlsx` in a browser with the production headers served by `wrangler dev`; run it before deploys.
Lesson: verify library behaviour in the target runtime, not only in Node tests.

## Status
RESOLVED
