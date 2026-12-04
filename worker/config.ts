import type { Env } from './env.ts'

/** Placeholder values from .dev.vars.example that must never reach production. */
const PLACEHOLDER = new Set(['change-me', ''])

/** A tiny denylist of trivially guessable passwords that happen to pass class/length rules. */
const DENIED_PW = new Set([
  'password12345678',
  'password1234567!',
  'changeme12345678',
])

/** Count distinct character classes (lower, upper, digit, symbol) in `s`. */
function countClasses(s: string): number {
  return [/[a-z]/, /[A-Z]/, /[0-9]/, /[^a-zA-Z0-9]/]
    .filter((r) => r.test(s)).length
}

/**
 * Validate all static config rules.
 * Returns `null` when every rule passes; otherwise a short diagnostic code that
 * never reveals a secret value.
 *
 * Rules checked:
 *  - APP_USER: present and not a placeholder.
 *  - APP_PASSWORD: present, not a placeholder, ≥ 16 chars, ≥ 3 of 4 char classes, not denylisted.
 *  - SESSION_SECRET: present, not a placeholder, ≥ 32 chars, ≥ 12 distinct chars, ≠ APP_PASSWORD.
 *  - DEV_INSECURE_COOKIE: only allowed when host is localhost or 127.0.0.1.
 *  - Rate-limit bindings: all four must be present (non-throwing checked at call sites).
 */
export function configProblem(env: Env, host: string): string | null {
  if (!env.APP_USER || PLACEHOLDER.has(env.APP_USER)) return 'cfg:user'

  const pw = env.APP_PASSWORD
  if (!pw || PLACEHOLDER.has(pw)) return 'cfg:pw'
  if (pw.length < 16) return 'cfg:pw'
  if (countClasses(pw) < 3) return 'cfg:pw'
  if (DENIED_PW.has(pw.toLowerCase())) return 'cfg:pw'

  const sec = env.SESSION_SECRET
  if (!sec || PLACEHOLDER.has(sec)) return 'cfg:secret'
  if (sec.length < 32) return 'cfg:secret'
  if (new Set(sec).size < 12) return 'cfg:secret'
  if (sec === pw) return 'cfg:secret'

  if (env.DEV_INSECURE_COOKIE === '1') {
    const h = host.split(':')[0]!
    if (h !== 'localhost' && h !== '127.0.0.1') return 'cfg:dev_cookie'
  }

  // Non-throwing presence check; a binding that throws is caught at call sites.
  const rl = env as unknown as Record<string, unknown>
  if (!rl['LOGIN_IP_LIMIT'] || !rl['LOGIN_GLOBAL_LIMIT'] ||
      !rl['API_IP_LIMIT'] || !rl['API_GLOBAL_LIMIT']) return 'cfg:ratelimit'

  return null
}
