import type { D1 } from './d1.ts'

/** Cloudflare rate-limit binding (`ratelimits` in wrangler.jsonc). Counters are per location and approximate. */
export interface RateLimit {
  limit(options: { key: string }): Promise<{ success: boolean }>
}

/**
 * Bindings and secrets of the Worker. Secrets (`APP_USER`, `APP_PASSWORD`, `SESSION_SECRET`) come from
 * `wrangler secret put` or the git-ignored `.dev.vars`; never from wrangler.jsonc.
 */
export interface Env {
  DB: D1
  ASSETS: { fetch(request: Request): Promise<Response> }
  APP_USER?: string
  APP_PASSWORD?: string
  SESSION_SECRET?: string
  /** `1` only in `.dev.vars`: use the plain `session` cookie without `Secure` (localhost only). */
  DEV_INSECURE_COOKIE?: string
  LOGIN_IP_LIMIT: RateLimit
  LOGIN_GLOBAL_LIMIT: RateLimit
  API_IP_LIMIT: RateLimit
  API_GLOBAL_LIMIT: RateLimit
}
