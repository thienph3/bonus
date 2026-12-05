import { describe, it, expect } from 'vitest'
import { clip } from './clip'

describe('clip', () => {
  it('keeps short text and shortens long text to the limit with an ellipsis', () => {
    expect(clip('abc')).toBe('abc')
    const long = clip('x'.repeat(1000))
    expect(long).toHaveLength(100)
    expect(long.endsWith('…')).toBe(true)
  })
})
