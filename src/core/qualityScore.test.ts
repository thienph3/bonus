import { describe, it, expect } from 'vitest'
import { computeQualityScore } from './qualityScore'

const base = { pairsWithNoLevel: 0, rowCount: 100, criticalEmptyCount: 0, hasLookAlikes: false, hasAnyEmpty: false }

describe('computeQualityScore', () => {
  it('returns green when no issues', () => { expect(computeQualityScore(base)).toBe('green') })
  it('returns red when pairsWithNoLevel > 0', () => { expect(computeQualityScore({ ...base, pairsWithNoLevel: 1 })).toBe('red') })
  it('returns red when criticalEmptyCount > 5% of rowCount', () => { expect(computeQualityScore({ ...base, criticalEmptyCount: 6 })).toBe('red') })
  it('returns green (not red) when criticalEmptyCount is exactly 5%', () => { expect(computeQualityScore({ ...base, criticalEmptyCount: 5 })).toBe('green') })
  it('returns yellow when hasLookAlikes is true', () => { expect(computeQualityScore({ ...base, hasLookAlikes: true })).toBe('yellow') })
  it('returns yellow when hasAnyEmpty is true', () => { expect(computeQualityScore({ ...base, hasAnyEmpty: true })).toBe('yellow') })
  it('red beats yellow — pairsWithNoLevel and look-alikes together → red', () => {
    expect(computeQualityScore({ ...base, pairsWithNoLevel: 1, hasLookAlikes: true })).toBe('red')
  })
  it('rowCount=0 skips division — no red from criticalEmptyCount alone', () => {
    expect(computeQualityScore({ ...base, rowCount: 0, criticalEmptyCount: 10 })).toBe('green')
  })
})
