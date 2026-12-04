/** Caps and validators for the Worker data API. */
import type { RunSummary } from '../src/api/types.ts'

/**
 * Max raw binary bytes per chunk.
 * base64(1_400_000) ≈ 1_866_668 bytes — well under D1's 2,000,000-byte row limit.
 */
export const MAX_CHUNK_BYTES = 1_400_000
export const MAX_JSON_BYTES  = 65_536             // 64 KiB
export const MAX_NAME_LEN    = 100
export const MAX_SEQ         = 999               // maximum seq value (0-based, 3-digit regex enforces 0..999)
export const MAX_RUNS        = 50                 // complete runs only
export const MAX_UPLOADING   = 5                  // concurrent in-progress uploads
export const MAX_CHUNKS      = 200                // per run
export const MAX_RUN_BYTES   = 20 * 1024 * 1024   // 20 MiB
export const MAX_DB_BYTES    = 300 * 1024 * 1024  // 300 MB

/** D1 row limit for base64 data column. */
export const MAX_B64_BYTES   = 1_900_000

const UUID4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const PERIOD = /^\d{4}-(0[1-9]|1[0-2])$/

export const validUuid   = (s: string) => UUID4.test(s)
export const validPeriod = (s: string) => PERIOD.test(s)
export const validKind   = (s: string): s is 'results' | 'matching' | 'meta' =>
  s === 'results' || s === 'matching' || s === 'meta'

export function validSeq(s: string): number | null {
  if (!/^\d{1,3}$/.test(s)) return null
  const n = parseInt(s, 10)
  return n <= 999 ? n : null
}

const SUMMARY_KEYS = [
  'rows', 'customers', 'totalBonus',
  'bonus1', 'bonus2', 'bonus3',
  'pushed', 'consumed', 'remaining',
] as const

/** Summary must be exactly the 9 required keys, each a safe non-negative integer. */
export function validSummary(v: unknown): v is RunSummary {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false
  const obj = v as Record<string, unknown>
  if (Object.keys(obj).length !== SUMMARY_KEYS.length) return false
  for (const k of SUMMARY_KEYS) {
    const val = obj[k]
    if (!Number.isSafeInteger(val) || (val as number) < 0) return false
  }
  return true
}
