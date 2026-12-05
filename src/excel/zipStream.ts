/**
 * Bounded streaming inflate of selected zip entries (fflate). The compressed bytes are pushed in 64 KiB slices so each entry is
 * produced in small chunks; a per-entry cap is enforced on the real inflated size while inflating (declared sizes can lie).
 */
import { Unzip, UnzipInflate } from 'fflate'
import { LimitError } from './limits'

/** Small slices bound each inflated chunk (a slice can expand at most ~1000x, i.e. about 64 MiB). */
const SLICE = 64 * 1024

export interface EntrySink {
  /** Receives each inflated chunk of the entry in order; `final` is true for the last one. */
  data(chunk: Uint8Array, final: boolean): void
  /** Inflated-size cap for this entry (defaults to the `maxBytes` of streamEntries). */
  max?: number
}

/**
 * Streams the named entries to their sinks. Throws LimitError('part') when an entry inflates beyond `maxBytes`, and rethrows
 * any LimitError raised by a sink (other sink errors become LimitError('slim')). Entries not in `sinks` are skipped unread.
 */
export function streamEntries(bytes: Uint8Array, sinks: Map<string, EntrySink>, maxBytes: number): void {
  let err: LimitError | null = null
  const uz = new Unzip()
  uz.register(UnzipInflate)
  const seen = new Set<string>()
  uz.onfile = (f) => {
    const sink = sinks.get(f.name)
    if (!sink || err) return
    // A repeated entry name would reset the per-entry cap and append to the same sink.
    if (seen.has(f.name)) { err = new LimitError('format', 'Workbook contains a duplicate part'); return }
    seen.add(f.name)
    let size = 0
    f.ondata = (_e, chunk, final) => {
      if (err) return
      size += chunk.length
      if (size > (sink.max ?? maxBytes)) err = new LimitError('part', 'A workbook part exceeds the inflated size limit')
      else {
        try { sink.data(chunk, final) } catch (e) { err = e instanceof LimitError ? e : new LimitError('slim', 'Sheet could not be filtered') }
      }
      if (err) f.terminate()
    }
    f.start()
  }
  try {
    for (let i = 0; i < bytes.length && !err; i += SLICE) uz.push(bytes.subarray(i, i + SLICE), i + SLICE >= bytes.length)
  } catch (e) {
    // fflate errors (corrupt data) or engine limits (e.g. a string too long to decode) end the read cleanly.
    err ??= e instanceof LimitError ? e : new LimitError('part', 'A workbook part could not be inflated within the limits')
  }
  if (err) throw err
}

/** Sink that collects an entry into one Uint8Array, with an optional inflated-size cap. */
export function collect(max?: number): EntrySink & { result(): Uint8Array | null } {
  const parts: Uint8Array[] = []
  let done = false
  return {
    max,
    data(chunk, final) { parts.push(chunk); if (final) done = true },
    result() {
      if (!done) return null
      const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
      let o = 0
      for (const p of parts) { out.set(p, o); o += p.length }
      return out
    },
  }
}
