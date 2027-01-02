import type { NodeId } from '../../core/kids/path'
import type { RegionId } from '../../core/kids/types'

export interface Point {
  x: number
  y: number
}

/** Places on the tablet map (1280 x 800) and on the phone map (390 x 674, one region at a time). */
export const NODE_SPOTS: Record<NodeId, { wide: Point; tall: Point }> = {
  'rook-bishop': { wide: { x: 110, y: 690 }, tall: { x: 110, y: 572 } },
  'queen-king': { wide: { x: 96, y: 560 }, tall: { x: 280, y: 468 } },
  knight: { wide: { x: 112, y: 430 }, tall: { x: 110, y: 364 } },
  pawn: { wide: { x: 268, y: 475 }, tall: { x: 280, y: 260 } },
  'pawn-war': { wide: { x: 262, y: 598 }, tall: { x: 110, y: 156 } },
  'who-sees-whom': { wide: { x: 272, y: 706 }, tall: { x: 110, y: 572 } },
  'free-or-trap': { wide: { x: 455, y: 694 }, tall: { x: 280, y: 486 } },
  'run-or-take': { wide: { x: 440, y: 570 }, tall: { x: 110, y: 400 } },
  'guard-or-block': { wide: { x: 432, y: 446 }, tall: { x: 280, y: 314 } },
  'good-trade': { wide: { x: 592, y: 474 }, tall: { x: 110, y: 228 } },
  collect: { wide: { x: 606, y: 594 }, tall: { x: 280, y: 142 } },
  'give-check': { wide: { x: 628, y: 706 }, tall: { x: 110, y: 572 } },
  'escape-check': { wide: { x: 790, y: 694 }, tall: { x: 280, y: 450 } },
  'safe-check': { wide: { x: 778, y: 570 }, tall: { x: 110, y: 328 } },
  'check-hunt': { wide: { x: 768, y: 462 }, tall: { x: 280, y: 206 } },
  'check-or-mate': { wide: { x: 806, y: 326 }, tall: { x: 110, y: 572 } },
  'give-mate': { wide: { x: 944, y: 414 }, tall: { x: 280, y: 450 } },
  stalemate: { wide: { x: 946, y: 540 }, tall: { x: 110, y: 328 } },
  'last-chase': { wide: { x: 960, y: 662 }, tall: { x: 280, y: 206 } },
  'set-up': { wide: { x: 1134, y: 620 }, tall: { x: 120, y: 520 } },
  'first-game': { wide: { x: 1104, y: 372 }, tall: { x: 212, y: 350 } },
}

/** How far the tall picture (640 x 1138) is moved left and up to show each region. */
export const REGION_VIEW: Record<RegionId, Point> = {
  meadow: { x: 60, y: 464 },
  river: { x: 150, y: 400 },
  forest: { x: 100, y: 140 },
  mountain: { x: 90, y: 60 },
  castle: { x: 185, y: 0 },
}

/** Mostly sideways steps hang down a little like a rope; the others bend in an S. */
const SAG = 34

/** A soft line through the points, as an SVG path. */
export function roadPath(points: readonly Point[]): string {
  const [start, ...rest] = points
  if (!start || rest.length === 0) return ''
  let from = start
  let path = `M${from.x} ${from.y}`
  for (const to of rest) {
    if (Math.abs(to.x - from.x) > 2 * Math.abs(to.y - from.y)) {
      const x = (from.x + to.x) / 2
      path += `C${x} ${from.y + SAG} ${x} ${to.y + SAG} ${to.x} ${to.y}`
    } else {
      const y = (from.y + to.y) / 2
      path += `C${from.x} ${y} ${to.x} ${y} ${to.x} ${to.y}`
    }
    from = to
  }
  return path
}
