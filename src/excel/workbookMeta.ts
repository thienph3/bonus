/**
 * Reading xl/workbook.xml and xl/_rels/workbook.xml.rels without backtracking regexes over the whole text (a crafted file with
 * many unterminated tags must not make this quadratic): tags are located with indexOf, attribute regexes run on one tag only.
 */

/** Tags of the given name (`<sheet`, `<Relationship`), each as its own string; unterminated or oversized tags are skipped. */
export function tags(xml: string, name: string, maxTag = 64 * 1024): string[] {
  const out: string[] = []
  const open = `<${name}`
  let i = xml.indexOf(open)
  while (i >= 0) {
    const next = xml[i + open.length] ?? ''
    if (/[\s/>]/.test(next)) {
      const gt = xml.indexOf('>', i)
      if (gt < 0) break
      if (gt - i <= maxTag) out.push(xml.slice(i, gt + 1))
      i = xml.indexOf(open, gt)
    } else i = xml.indexOf(open, i + open.length)
  }
  return out
}

/** Value of a double- or single-quoted attribute in one tag. */
export function attr(tag: string, name: string): string | undefined {
  const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(tag)
  return m ? (m[1] ?? m[2]) : undefined
}

/** Zip path for a relationship Target of xl/workbook.xml (absolute, relative, with ./ or ../ segments). */
export function resolveTarget(target: string): string {
  const parts = (target.startsWith('/') ? target.slice(1) : `xl/${target}`).split('/')
  const out: string[] = []
  for (const p of parts) { if (p === '..') out.pop(); else if (p !== '.' && p !== '') out.push(p) }
  return out.join('/')
}

/** sharedStrings and styles parts declared in the workbook relationships, by relationship type. */
export function supportParts(rels: string): { path: string; kind: 'sharedStrings' | 'styles' }[] {
  const out: { path: string; kind: 'sharedStrings' | 'styles' }[] = []
  for (const rel of tags(rels, 'Relationship')) {
    const kind = /\/(sharedStrings|styles)$/.exec(attr(rel, 'Type') ?? '')?.[1] as 'sharedStrings' | 'styles' | undefined
    const target = attr(rel, 'Target')
    if (kind && target) out.push({ path: resolveTarget(target), kind })
  }
  return out
}

/** Zip path of each named sheet (null when the workbook has no such sheet). */
export function sheetTargets(wb: string, rels: string, names: string[]): Record<string, string | null> {
  const sheets = tags(wb, 'sheet')
  const relTags = tags(rels, 'Relationship')
  const out: Record<string, string | null> = {}
  for (const n of names) {
    const id = attr(sheets.find((t) => attr(t, 'name') === n) ?? '', 'r:id')
    const target = id && attr(relTags.find((t) => attr(t, 'Id') === id) ?? '', 'Target')
    out[n] = target ? resolveTarget(target) : null
  }
  return out
}
