// @vitest-environment node
/**
 * S47: Pin every header value declared in public/_headers.
 * Parses the file and asserts the exact value of each directive so a future
 * edit to the headers file must also update this test (intentional coupling).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

function parseHeaders(src: string): Map<string, Map<string, string>> {
  const sections = new Map<string, Map<string, string>>()
  let current: Map<string, string> | null = null
  for (const rawLine of src.split('\n')) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    if (!line.startsWith(' ') && !line.startsWith('\t') && !line.includes(':')) {
      current = new Map()
      sections.set(line, current)
    } else if (current && line.includes(':')) {
      const colon = line.indexOf(':')
      current.set(line.slice(0, colon).trim(), line.slice(colon + 1).trim())
    }
  }
  return sections
}

const src = readFileSync(join(process.cwd(), 'public/_headers'), 'utf-8')
const sections = parseHeaders(src)
const wildcard = sections.get('/*')!

describe('S47: public/_headers pinned header values', () => {
  it('/* has a Content-Security-Policy header', () => {
    expect(wildcard).toBeDefined()
    expect(wildcard.has('Content-Security-Policy')).toBe(true)
  })

  it('CSP is exactly the agreed policy (no unsafe-inline or unsafe-eval in script-src)', () => {
    expect(wildcard.get('Content-Security-Policy')).toBe(
      "default-src 'self'; script-src 'self'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data:; " +
      "connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
  })

  it('CSP contains default-src and script-src self', () => {
    const csp = wildcard.get('Content-Security-Policy') ?? ''
    expect(csp).toContain("default-src 'self'")
    expect(csp).toContain("script-src 'self'")
    expect(csp).toContain("worker-src 'self'")
    expect(csp).toContain("connect-src 'self'")
    expect(csp).toContain("object-src 'none'")
    expect(csp).toContain("base-uri 'none'")
    expect(csp).toContain("form-action 'none'")
    expect(csp).toContain("frame-ancestors 'none'")
  })

  it('Strict-Transport-Security is max-age=31536000', () => {
    expect(wildcard.get('Strict-Transport-Security')).toBe('max-age=31536000')
  })

  it('X-Content-Type-Options is nosniff', () => {
    expect(wildcard.get('X-Content-Type-Options')).toBe('nosniff')
  })

  it('Referrer-Policy is no-referrer', () => {
    expect(wildcard.get('Referrer-Policy')).toBe('no-referrer')
  })

  it('Permissions-Policy disables camera, microphone, geolocation', () => {
    const pp = wildcard.get('Permissions-Policy') ?? ''
    expect(pp).toContain('camera=()')
    expect(pp).toContain('microphone=()')
    expect(pp).toContain('geolocation=()')
  })

  it('Cross-Origin-Opener-Policy is same-origin', () => {
    expect(wildcard.get('Cross-Origin-Opener-Policy')).toBe('same-origin')
  })

  it('/ section has Cache-Control: no-cache', () => {
    const root = sections.get('/')
    expect(root?.get('Cache-Control')).toBe('no-cache')
  })

  it('/index.html section has Cache-Control: no-cache', () => {
    const indexHtml = sections.get('/index.html')
    expect(indexHtml?.get('Cache-Control')).toBe('no-cache')
  })
})
