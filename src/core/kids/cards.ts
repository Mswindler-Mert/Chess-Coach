import type { ShelfPiece } from './army'
import { play, type Placement } from './board'
import type { NodeId } from './path'
import { stopOf } from './stops'
import type { KidLine, WatchStep } from './types'

/** Where the lesson shows how each piece moves, and which of its sentences are about that piece. */
const SHOWN_BY: Record<ShelfPiece, { stopId: NodeId; lines: readonly KidLine[] }> = {
  r: { stopId: 'rook-bishop', lines: ['kids.watch.rook', 'kids.watch.blocked'] },
  b: { stopId: 'rook-bishop', lines: ['kids.watch.bishop', 'kids.watch.take'] },
  q: { stopId: 'queen-king', lines: ['kids.watch.queenStraight', 'kids.watch.queenDiagonal'] },
  k: { stopId: 'queen-king', lines: ['kids.watch.king'] },
  n: { stopId: 'knight', lines: ['kids.watch.knight', 'kids.watch.jump', 'kids.watch.jumpOn'] },
  p: {
    stopId: 'pawn',
    lines: [
      'kids.watch.pawnTwo',
      'kids.watch.pawnTakes',
      'kids.watch.pawnOne',
      'kids.watch.pawnQueen',
    ],
  },
}

/** The card of a piece on the table: the part of its lesson that shows how it moves. */
export function cardOf(piece: ShelfPiece): { stopId: NodeId; steps: readonly WatchStep[] } {
  const { stopId, lines } = SHOWN_BY[piece]
  let board: Placement = {}
  const steps: WatchStep[] = []
  for (const step of stopOf(stopId)!.watch) {
    board = step.board ?? board
    // A step that stays carries its own position, since the ones before it may be left out.
    if (lines.includes(step.say)) steps.push({ ...step, board })
    if (step.move) board = play(board, { from: step.move[0], to: step.move[1] })
  }
  return { stopId, steps }
}
