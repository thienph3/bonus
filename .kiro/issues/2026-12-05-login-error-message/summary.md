# Resolution: Login page shows a generic error

## Root Cause
`src/ui/LoginPage.tsx` read the HTTP status from the message text `Login failed: <status>`; `login()` in `src/api/client.ts` throws `ApiError` with a
`status` field and a different message. The unit test mocked the old error shape.

## Fix Applied
`statusFrom()` now uses `err instanceof ApiError ? err.status : 0`. `src/ui/Login.test.tsx` mocks the real `ApiError`.

## Prevention
`src/ui/LoginErrors.test.tsx` checks 401, 429, 503 and a network error with the real `ApiError` (failed before the fix); the browser check
`scripts/e2e/run.mjs` asserts the wrong-password message.

## Status
RESOLVED
