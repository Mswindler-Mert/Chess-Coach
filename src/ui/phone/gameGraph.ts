export const GRAPH_WIDTH = 296
export const GRAPH_HEIGHT = 100
/** Room for the largest dot at the edges. */
const PAD = 13

export interface GraphPoint {
  x: number
  y: number
}

/** The user's win% (0–100) for each position as points in the graph's box, 100 at the top. */
export function graphPoints(wins: readonly number[]): GraphPoint[] {
  const last = Math.max(1, wins.length - 1)
  return wins.map((win, i) => ({
    x: PAD + (i / last) * (GRAPH_WIDTH - 2 * PAD),
    y: PAD + (1 - Math.min(100, Math.max(0, win)) / 100) * (GRAPH_HEIGHT - 2 * PAD),
  }))
}

/** Horizontal position of `ply` in the graph's box, clamped to the available points. */
export function cursorX(points: readonly GraphPoint[], ply: number): number | null {
  if (points.length === 0) return null
  const safe = Number.isFinite(ply) ? Math.trunc(ply) : 0
  const index = Math.min(points.length - 1, Math.max(0, safe))
  return points[index]?.x ?? null
}

export interface TouchZone {
  start: number
  end: number
}

/**
 * Splits the graph's width into one touch zone per dot, so that every dot can be hit even when
 * several are close together: each zone reaches halfway to its neighbours and is at least
 * `minWidth` wide (or an equal share, when there are too many dots for that).
 */
export function touchZones(xs: readonly number[], width = GRAPH_WIDTH, minWidth = 40): TouchZone[] {
  const n = xs.length
  if (n === 0) return []
  const min = Math.min(minWidth, width / n)
  const edges = [0]
  for (let i = 1; i < n; i++) {
    const middle = ((xs[i - 1] ?? 0) + (xs[i] ?? 0)) / 2
    // Leave room for the zones already placed on the left and those still to come on the right.
    edges.push(Math.min(width - (n - i) * min, Math.max((edges[i - 1] ?? 0) + min, middle)))
  }
  edges.push(width)
  return xs.map((_, i) => ({ start: edges[i] ?? 0, end: edges[i + 1] ?? width }))
}
