/**
 * Gzip chunking for the Worker API chunk store.
 * Each chunk is a gzip-compressed JSON array of rows, ≤ maxBytes compressed.
 * Uses CompressionStream / DecompressionStream (available in Node 22 and all modern browsers).
 */

export class DecompressError extends Error {
  constructor(msg: string) {
    super(msg)
    this.name = 'DecompressError'
  }
}

/** Compress a Uint8Array with gzip. */
async function compress(input: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const cs = new CompressionStream('gzip')
  const writer = cs.writable.getWriter()
  const reader = cs.readable.getReader()
  const parts: Uint8Array[] = []

  // Read output concurrently with writing so backpressure never deadlocks.
  const readAll = async () => {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      parts.push(value)
    }
  }
  const reading = readAll()
  await writer.write(input)
  await writer.close()
  await reading

  const total = parts.reduce((s, c) => s + c.length, 0)
  const out = new Uint8Array(total)
  let off = 0
  for (const c of parts) { out.set(c, off); off += c.length }
  return out
}

/**
 * Encode rows into one or more gzip chunks, each ≤ maxBytes compressed.
 * Splits recursively by row count until every chunk fits.
 * A single-row chunk is always returned even if it exceeds maxBytes.
 */
export async function encodeChunks(rows: unknown[], maxBytes = 1_048_576): Promise<Uint8Array<ArrayBuffer>[]> {
  if (rows.length === 0) return []
  const compressed = await compress(new TextEncoder().encode(JSON.stringify(rows)))
  if (compressed.length <= maxBytes || rows.length === 1) return [compressed]
  const mid = Math.floor(rows.length / 2)
  const [left, right] = await Promise.all([
    encodeChunks(rows.slice(0, mid), maxBytes),
    encodeChunks(rows.slice(mid), maxBytes),
  ])
  return [...left, ...right]
}

/**
 * Decode a gzip chunk back to an array of rows.
 * Throws DecompressError if the running inflated byte count exceeds maxInflated
 * before decompression finishes (gzip-bomb defence).
 */
export async function decodeChunk(bytes: Uint8Array<ArrayBuffer>, maxInflated = 67_108_864): Promise<unknown[]> {
  const ds = new DecompressionStream('gzip')
  const writer = ds.writable.getWriter()
  const reader = ds.readable.getReader()
  const parts: Uint8Array[] = []
  let accumulated = 0

  // Fire-and-forget write; .catch suppresses errors from reader cancellation.
  const writeDone = (async () => {
    await writer.write(bytes)
    await writer.close()
  })().catch(() => { /* cancelled by reader */ })

  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if (accumulated + value.length > maxInflated) {
      reader.cancel('inflate cap exceeded').catch(() => { /* ignore */ })
      throw new DecompressError(`Inflated size exceeds ${maxInflated} bytes`)
    }
    accumulated += value.length
    parts.push(value)
  }
  await writeDone

  const out = new Uint8Array(accumulated)
  let off = 0
  for (const p of parts) { out.set(p, off); off += p.length }
  return JSON.parse(new TextDecoder().decode(out)) as unknown[]
}
