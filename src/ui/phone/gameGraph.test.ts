import { describe, expect, it } from 'vitest'
import { cursorX, GRAPH_HEIGHT, GRAPH_WIDTH, graphPoints, touchZones } from './gameGraph'

describe('graphPoints', () => {
  it('spans the box from left to right, with better chances higher up', () => {
    const [start, middle, end] = graphPoints([50, 100, 0])
    expect(start!.x).toBeLessThan(middle!.x)
    expect(middle!.x).toBeCloseTo(GRAPH_WIDTH / 2)
    expect(middle!.y).toBeLessThan(start!.y)
    expect(end!.y).toBeGreaterThan(start!.y)
    expect(end!.y).toBeLessThan(GRAPH_HEIGHT)
  })

  it('handles a game without moves and values out of range', () => {
    expect(graphPoints([50])).toHaveLength(1)
    expect(graphPoints([140, -10])).toEqual(graphPoints([100, 0]))
  })
})

describe('cursorX', () => {
  it('returns the x coordinate of the viewed ply and clamps out-of-range indices', () => {
    const points = graphPoints([50, 75, 25])
    expect(cursorX(points, 0)).toBe(points[0]!.x)
    expect(cursorX(points, 1)).toBe(points[1]!.x)
    expect(cursorX(points, 2)).toBe(points[2]!.x)
    expect(cursorX(points, -4)).toBe(points[0]!.x)
    expect(cursorX(points, 99)).toBe(points[2]!.x)
  })

  it('returns null when there are no points', () => {
    expect(cursorX([], 0)).toBeNull()
  })
})

describe('touchZones', () => {
  const widths = (xs: number[]) => touchZones(xs, 300, 40).map((z) => z.end - z.start)

  it('meets halfway between dots that are far apart', () => {
    expect(touchZones([50, 150, 250], 300, 40)).toEqual([
      { start: 0, end: 100 },
      { start: 100, end: 200 },
      { start: 200, end: 300 },
    ])
  })

  it('keeps every zone wide enough when dots crowd at one end', () => {
    for (const xs of [
      [280, 285, 290, 295],
      [5, 8, 11, 290],
      [140, 143, 146],
    ]) {
      const all = widths(xs)
      for (const width of all) expect(width).toBeGreaterThanOrEqual(40)
      expect(all.reduce((a, b) => a + b)).toBeCloseTo(300)
    }
  })

  it('shares the width equally when there are too many dots', () => {
    const all = widths(Array.from({ length: 12 }, (_, i) => 100 + i))
    for (const width of all) expect(width).toBeCloseTo(25)
  })

  it('needs no zones without dots', () => {
    expect(touchZones([])).toEqual([])
  })
})
