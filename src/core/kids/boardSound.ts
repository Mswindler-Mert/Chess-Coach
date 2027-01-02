import type { Square } from 'chess.js'
import { checkArrows } from './attack'
import { colorAt, toFen, type Placement } from './board'

/**
 * What a change on the board sounds like: a check before a capture before a plain move. A piece that
 * only comes or goes (setting up the army) sounds like a move. Null when nothing has changed.
 */
export function boardSound(
  before: Placement,
  after: Placement,
): 'move' | 'capture' | 'check' | null {
  if (toFen(before) === toFen(after)) return null
  if (checkArrows(after).length > 0) return 'check'
  const taken = (Object.keys(before) as Square[]).some((square) => {
    const now = colorAt(after, square)
    return now !== null && now !== colorAt(before, square)
  })
  return taken ? 'capture' : 'move'
}
