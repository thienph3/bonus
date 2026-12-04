// @vitest-environment node
/**
 * main-thread.test.ts — guard: src/ui/** must NOT have runtime imports of heavy modules.
 * Type-only imports (`import type { ... }`) are permitted.
 * Plan: T-210; tasks.md Fix Group 2.
 *
 * Guard handles:
 *   - Any relative depth: '../', '../../', '../../..' etc.
 *   - Dynamic import(): import('../../core/pipeline')
 *   - Multi-line static imports (from clause on a later line)
 *   - Bare package names: read-excel-file, write-excel-file
 *   - Allows import type (erased at compile time)
 */
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const ROOT = join(__dirname, '..')
const UI_DIR = join(ROOT, 'src', 'ui')

const BANNED_MODULES = [
  /(?:\.\.\/)+core\/pipeline/,
  /(?:\.\.\/)+excel\/read/,
  /(?:\.\.\/)+excel\/write/,
  /read-excel-file/,
  /write-excel-file/,
]

/**
 * Returns true if `source` contains a runtime import of any banned module.
 * Handles: static imports and re-exports (single/multi-line), dynamic import(), any relative depth.
 * Allows: `import type ...` and `export type ...` (type-only, erased at build time).
 */
export function hasRuntimeImport(source: string): boolean {
  // Static imports and re-exports — multi-line safe.
  // `^` with `m` flag anchors to line start; `[\s\S]*?` spans lines lazily.
  // Matches `import ... from 'MODULE'` and `export { ... } from 'MODULE'` but not type-only forms.
  const staticRe = /^(?:import|export)(?!\s+type\b)([\s\S]*?)from\s+['"]([^'"]+)['"]/gm
  let m: RegExpExecArray | null
  while ((m = staticRe.exec(source)) !== null) {
    if (BANNED_MODULES.some(p => p.test(m![2]))) return true
  }
  // Dynamic imports: import('MODULE') or import("MODULE")
  const dynamicRe = /\bimport\s*\(\s*['"]([^'"]+)['"]/g
  while ((m = dynamicRe.exec(source)) !== null) {
    if (BANNED_MODULES.some(p => p.test(m![1]))) return true
  }
  return false
}

// --- Unit tests for the guard matcher ---

describe('guard matcher unit tests', () => {
  it('flags ../core/pipeline (1 level)', () => {
    expect(hasRuntimeImport("import { foo } from '../core/pipeline'")).toBe(true)
  })
  it('flags ../../core/pipeline (2 levels — src/ui/hooks/ depth)', () => {
    expect(hasRuntimeImport("import { foo } from '../../core/pipeline'")).toBe(true)
  })
  it('flags ../../../excel/write (3 levels)', () => {
    expect(hasRuntimeImport("import bar from '../../../excel/write'")).toBe(true)
  })
  it('flags dynamic import()', () => {
    expect(hasRuntimeImport("const x = import('../../core/pipeline')")).toBe(true)
  })
  it('flags multi-line static import', () => {
    const src = "import {\n  PipelineResult\n} from '../../core/pipeline'"
    expect(hasRuntimeImport(src)).toBe(true)
  })
  it('flags read-excel-file package', () => {
    expect(hasRuntimeImport("import readXlsx from 'read-excel-file'")).toBe(true)
  })
  it('flags write-excel-file/browser package', () => {
    expect(hasRuntimeImport("import writeXlsx from 'write-excel-file/browser'")).toBe(true)
  })
  it('allows import type single-line', () => {
    expect(hasRuntimeImport("import type { PipelineResult } from '../../core/pipeline'")).toBe(false)
  })
  it('allows import type multi-line', () => {
    const src = "import type {\n  PipelineResult\n} from '../../core/pipeline'"
    expect(hasRuntimeImport(src)).toBe(false)
  })
  it('allows unrelated imports', () => {
    expect(hasRuntimeImport("import React from 'react'")).toBe(false)
    expect(hasRuntimeImport("import { useState } from 'react'")).toBe(false)
  })
  it('flags export { foo } from (re-export of banned module)', () => {
    expect(hasRuntimeImport("export { foo } from '../../core/pipeline'")).toBe(true)
  })
  it('flags export * from (re-export of banned module)', () => {
    expect(hasRuntimeImport("export * from '../../excel/write'")).toBe(true)
  })
  it('allows export type { foo } from (type-only re-export)', () => {
    expect(hasRuntimeImport("export type { PipelineResult } from '../../core/pipeline'")).toBe(false)
  })
})

// --- File scan: src/ui/** must have no violations ---

function collectFiles(dir: string): string[] {
  const result: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    const st = statSync(full)
    if (st.isDirectory()) result.push(...collectFiles(full))
    else if (/\.(ts|tsx)$/.test(entry) && !entry.endsWith('.test.tsx') && !entry.endsWith('.test.ts'))
      result.push(full)
  }
  return result
}

describe('main-thread isolation (T-210)', () => {
  it('src/ui/** has no runtime imports of pipeline, excel/read, excel/write, or the Excel libraries', () => {
    const files = collectFiles(UI_DIR)
    const violations: string[] = []
    for (const file of files) {
      const content = readFileSync(file, 'utf-8')
      if (hasRuntimeImport(content)) violations.push(relative(ROOT, file))
    }
    expect(violations, `Runtime imports of heavy modules found:\n${violations.join('\n')}`).toHaveLength(0)
  })
})
