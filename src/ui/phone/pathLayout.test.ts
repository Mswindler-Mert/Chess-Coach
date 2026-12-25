import { describe, expect, it } from 'vitest'
import { pathLine, pathPoints } from './pathLayout'

describe('pathPoints', () => {
  it('goes down evenly from the top to the bottom', () => {
    const points = pathPoints(5)
    expect(points).toHaveLength(5)
    const gaps = points.slice(1).map((p, i) => p.y - points[i]!.y)
    for (const gap of gaps) expect(gap).toBeCloseTo(gaps[0]!)
    for (const { x } of points) {
      expect(x).toBeGreaterThan(20)
      expect(x).toBeLessThan(80)
    }
    expect(points[0]?.y).toBe(0)
    expect(points[4]?.y).toBe(100)
  })

  it('puts the label where there is room', () => {
    for (const { x, labelSide } of pathPoints(5)) {
      expect(labelSide).toBe(x > 60 ? 'left' : 'right')
    }
  })

  it('centres a single step', () => {
    expect(pathPoints(1)[0]?.y).toBe(50)
  })
})

describe('pathLine', () => {
  it('passes through every point', () => {
    const points = pathPoints(3)
    const line = pathLine(points)
    expect(line.startsWith(`M${points[0]!.x} ${points[0]!.y}C`)).toBe(true)
    expect(line.endsWith(`${points[2]!.x} ${points[2]!.y}`)).toBe(true)
    expect(line.match(/C/g)).toHaveLength(2)
  })

  it('is empty without steps', () => {
    expect(pathLine([])).toBe('')
  })
})
