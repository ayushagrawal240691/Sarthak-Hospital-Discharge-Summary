import { describe, expect, it } from 'vitest'
import { MAX_SIDE, fitWithin } from './shrink'

describe('photo size', () => {
  it('shrinks a big phone photo so the longest side is 1280', () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: MAX_SIDE, height: 960 })
    expect(fitWithin(3000, 4000)).toEqual({ width: 960, height: MAX_SIDE })
  })

  it('never makes a small photo bigger', () => {
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 })
  })

  it('handles broken sizes', () => {
    expect(fitWithin(0, 100)).toEqual({ width: 0, height: 0 })
  })
})
