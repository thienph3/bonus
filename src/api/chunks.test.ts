import { describe, it, expect } from 'vitest'
import { encodeChunks, decodeChunk, DecompressError } from './chunks'

describe('chunks', () => {
  // T-130: round trip of 32,000 synthetic rows restores equal data; all chunks ≤ 1 MiB.
  it('T-130: round-trip of 32 000 synthetic rows restores identical data', async () => {
    const rows = Array.from({ length: 32_000 }, (_, i) => ({
      idx: i,
      bonus_1: i * 1000,
      bonus_2: i * 500,
      bonus_3: i * 250,
      code: `CUST${String(i).padStart(6, '0')}`,
      doc: `DOC${String(i * 7 + 1).padStart(8, '0')}`,
      period: `2024-${String((i % 12) + 1).padStart(2, '0')}`,
      amount: i * 999_983,
      tier: i % 4 === 0 ? 'bonus_1' : i % 4 === 1 ? 'bonus_2' : 'bonus_3',
      status: i % 3 === 0 ? 'valid' : 'invalid',
    }))

    const chunks = await encodeChunks(rows)

    // Every chunk must be ≤ 1 MiB compressed.
    for (const c of chunks) {
      expect(c.length).toBeLessThanOrEqual(1_048_576)
    }

    // Decode all chunks and reassemble.
    const restored: unknown[] = []
    for (const c of chunks) {
      const decoded = await decodeChunk(c)
      restored.push(...decoded)
    }

    expect(restored).toEqual(rows)
  }, 30_000)  // allow 30 s for encode + decode of 32k rows

  // T-131: forced split when compressed size exceeds maxBytes.
  it('T-131: splits into multiple chunks when compressed size exceeds maxBytes', async () => {
    const maxB = 512
    // 200 rows with varied data to stay above 512 bytes compressed as a whole.
    const rows = Array.from({ length: 200 }, (_, i) => ({
      id: i,
      name: `customer_${String(i).padStart(6, '0')}`,
      doc: `DOC${String(i * 48_271 % 1_000_000).padStart(7, '0')}`,
      amount: i * 999_983,
      bonus_1: i * 100_000,
      bonus_2: i * 50_000,
      bonus_3: i * 25_000,
      period: `2024-${String((i % 12) + 1).padStart(2, '0')}`,
    }))

    const chunks = await encodeChunks(rows, maxB)

    expect(chunks.length).toBeGreaterThan(1)
    for (const c of chunks) {
      expect(c.length).toBeLessThanOrEqual(maxB)
    }
  })

  // T-132: inflate cap — DecompressError before exhausting memory.
  it('T-132: decodeChunk throws DecompressError when inflated size exceeds cap', async () => {
    // A string of 1.1 million 'a' characters compresses to a few KB but inflates to > 1 MiB.
    // We use a generous maxBytes so encodeChunks produces a single chunk.
    const bigRow = 'a'.repeat(1_100_000)
    const compressed = (await encodeChunks([bigRow], 10_000_000))[0]

    // Decompressing with a 1 MiB cap must throw before finishing.
    await expect(decodeChunk(compressed, 1_024 * 1024)).rejects.toThrow(DecompressError)
  }, 15_000)
})
