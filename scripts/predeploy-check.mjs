#!/usr/bin/env node
/**
 * Pre-deploy safety checks. Exits 1 on any failure.
 *
 * Checks:
 *  1. wrangler.jsonc database_id is a real UUID (not the placeholder).
 *  2. dist/ contains no source maps (*.map).
 *  3. dist/assets/*.js contains no external http(s) URL beyond the known-harmless list.
 *  4. dist/assets/*.js contains no placeholder strings or literal secret names.
 *
 * PREDEPLOY_ALLOW_PLACEHOLDER=1  — skip check 1 (CI dry-runs before D1 is provisioned).
 *                                   Checks 2-4 always run.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, extname } from 'node:path'

const ALLOW_PLACEHOLDER = process.env.PREDEPLOY_ALLOW_PLACEHOLDER === '1'

// Known-harmless URLs: OOXML/XML namespace identifiers baked into write-excel-file and read-excel-file,
// plus React and MUI production error page links (never carry user data, never make network calls).
const KNOWN_HARMLESS_PREFIXES = [
  'http://purl.oclc.org/',
  'http://schemas.microsoft.com/',
  'http://schemas.openxmlformats.org/',
  'http://www.w3.org/',
  'https://mui.com/production-error/',
  'https://react.dev/errors/',
]

// Strings that must never appear in the client bundle.
// 'change-me' is the placeholder value in .dev.vars.example.
// APP_PASSWORD / SESSION_SECRET are Worker-only secrets that must never reach the client.
const FORBIDDEN_STRINGS = ['change-me', 'APP_PASSWORD', 'SESSION_SECRET']

/** UUID pattern used by Cloudflare D1 database IDs. */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

let failed = false

function fail(msg) {
  console.error(`FAIL: ${msg}`)
  failed = true
}

function pass(msg) {
  console.log(`  OK: ${msg}`)
}

/** Recursively list files under a directory. */
function walk(dir) {
  const results = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) results.push(...walk(full))
    else results.push(full)
  }
  return results
}

// ── Check 1: database_id must be a real UUID ───────────────────────────────
const wranglerRaw = readFileSync('wrangler.jsonc', 'utf-8')
const dbMatch = wranglerRaw.match(/"database_id"\s*:\s*"([^"]*)"/)
const dbId = dbMatch?.[1] ?? ''
if (ALLOW_PLACEHOLDER) {
  pass('database_id check skipped (PREDEPLOY_ALLOW_PLACEHOLDER=1)')
} else if (!UUID_RE.test(dbId)) {
  fail(
    `wrangler.jsonc database_id "${dbId}" is still the placeholder.\n` +
    '       Run: npx wrangler d1 create bonus-demo\n' +
    '       Then paste the printed UUID into wrangler.jsonc and run this check again.',
  )
} else {
  pass(`database_id looks like a real UUID: ${dbId}`)
}

// ── Checks 2-4 require dist/ to exist ─────────────────────────────────────
let distFiles
try {
  distFiles = walk('dist')
} catch {
  fail('dist/ does not exist — run `npm run build` first')
  process.exit(1)
}

// ── Check 2: no source maps ───────────────────────────────────────────────
const maps = distFiles.filter(f => extname(f) === '.map')
if (maps.length > 0) {
  fail(`source map(s) found in dist/:\n  ${maps.join('\n  ')}`)
} else {
  pass('no source maps in dist/')
}

// ── Check 3: no unexpected external URLs in JS ────────────────────────────
const jsFiles = distFiles.filter(f => extname(f) === '.js')
const urlRe = /https?:\/\/[^\s"'`\\,) >]+/g
let badUrls = 0
for (const f of jsFiles) {
  const content = readFileSync(f, 'utf-8')
  for (const url of content.matchAll(urlRe)) {
    if (!KNOWN_HARMLESS_PREFIXES.some(p => url[0].startsWith(p))) {
      fail(`unexpected external URL in ${f}:\n    ${url[0]}`)
      badUrls++
    }
  }
}
if (badUrls === 0) pass(`no unexpected external URLs in ${jsFiles.length} JS file(s)`)

// ── Check 4: no placeholder strings or secret names ───────────────────────
let badStrings = 0
for (const f of jsFiles) {
  const content = readFileSync(f, 'utf-8')
  for (const word of FORBIDDEN_STRINGS) {
    if (content.includes(word)) {
      fail(`forbidden string "${word}" found in ${f}`)
      badStrings++
    }
  }
}
if (badStrings === 0) pass('no placeholder strings or secret names in JS bundle')

// ── Summary ───────────────────────────────────────────────────────────────
if (failed) {
  console.error('\npre-deploy checks FAILED — fix the issues above before deploying.')
  process.exit(1)
}
console.log('\npre-deploy checks passed.')
