import type { PieceSymbol } from 'chess.js'
import { KID_PATH, type NodeId } from './path'
import { starCount, starsOf, type KidProgressMap } from './progress'

/** The pieces on the table in the castle, in the order the child collects them. */
export const SHELF = ['r', 'b', 'q', 'k', 'n', 'p'] as const satisfies readonly PieceSymbol[]
export type ShelfPiece = (typeof SHELF)[number]

const FOUND_AT: Partial<Record<NodeId, readonly ShelfPiece[]>> = {
  'rook-bishop': ['r', 'b'],
  'queen-king': ['q', 'k'],
  knight: ['n'],
  pawn: ['p'],
}

/** The pieces a stop brings. Only the first four do. */
export const foundAt = (stopId: string): readonly ShelfPiece[] => FOUND_AT[stopId as NodeId] ?? []

/** What the child has collected so far. */
export function armyOf(all: KidProgressMap): readonly ShelfPiece[] {
  const found = new Set(
    Object.keys(FOUND_AT)
      .filter((id) => all[id]?.finishedOn)
      .flatMap(foundAt),
  )
  return SHELF.filter((piece) => found.has(piece))
}

/** Stars there are on the whole map. */
export const ALL_STARS = KID_PATH.filter((n) => n.no !== null).length * 3

/** The first stop that still has a star to give; null when the child has them all. */
export const nextStar = (all: KidProgressMap): NodeId | null =>
  KID_PATH.find((n) => n.no !== null && starCount(starsOf(all[n.id])) < 3)?.id ?? null
