import { describe, expect, it } from 'vitest'
import { boardSize, layoutFor } from './layout'

describe('kids layout', () => {
  it.each([
    [1280, 800, true],
    [1024, 768, true],
    [812, 375, true],
    [375, 812, false],
    [800, 1280, false],
    [768, 768, false],
  ])('%i x %i: wide is %s and the board fits', (width, height, wide) => {
    const layout = layoutFor(width, height)
    expect(layout.wide).toBe(wide)
    const size = boardSize(layout)
    expect(size % 8).toBe(0)
    expect(size).toBeLessThanOrEqual(Math.min(width, height))
  })

  it('draws the tablet screens at their own size', () => {
    expect(layoutFor(1280, 800)).toEqual({ wide: true, u: 1, width: 1280, height: 800 })
  })
})
