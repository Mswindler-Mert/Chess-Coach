/** Horizontal centre of each step in %, winding down the screen as in the design. */
const XS = [43, 76, 54, 30, 57] as const

export interface PathPoint {
  /** Centre in % of the box between the first and the last step's centre. */
  x: number
  y: number
  /** Side of the circle where the label has room. */
  labelSide: 'left' | 'right'
}

/** Spreads `count` steps evenly from the top to the bottom of the box. */
export function pathPoints(count: number): PathPoint[] {
  return Array.from({ length: count }, (_, i) => {
    const x = XS[i % XS.length] ?? 50
    const y = count === 1 ? 50 : (i * 100) / (count - 1)
    return { x, y, labelSide: x > 60 ? 'left' : 'right' }
  })
}

/** A smooth line through the points, for an SVG with a 100×100 view box. */
export function pathLine(points: readonly Pick<PathPoint, 'x' | 'y'>[]): string {
  return points
    .map((p, i) => {
      const prev = points[i - 1]
      if (!prev) return `M${p.x} ${p.y}`
      const bend = (p.y - prev.y) * 0.55
      return `C${prev.x} ${prev.y + bend} ${p.x} ${p.y - bend} ${p.x} ${p.y}`
    })
    .join('')
}
