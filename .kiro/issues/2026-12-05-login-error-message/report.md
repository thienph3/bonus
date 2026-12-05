# Issue: Login page shows a generic error instead of "wrong password" / "try later" / "not configured"

## Summary
`LoginPage` maps errors by parsing the text `Login failed: <status>`, but `src/api/client.ts` `login()` throws `ApiError(status, code)`
since Fix Group 1 of plan 2026-12-04-bonus-web, so every failure shows "Đã xảy ra lỗi, vui lòng thử lại".

## Impact
User-facing only: a wrong password, rate limiting (429) and missing server config (503) all look like an unknown error. No security impact.

## Reproduction
End-to-end run in Edge against `wrangler dev` (/tmp/e2e/run.mjs): log in with a wrong password → the page never shows
"Sai tên đăng nhập hoặc mật khẩu"; the Worker log shows `POST /api/login 401`.

## Investigation
`src/ui/LoginPage.tsx` `statusFrom()` regex on `err.message`; `ApiError` sets `status` and its message is the error code.
`src/ui/Login.test.tsx` mocks `login` rejecting with `new Error('Login failed: 401')`, the old shape, so unit tests passed. Contract drift between
client and UI that only a real browser run exposed.
