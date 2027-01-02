import { describe, expect, it } from 'vitest'
import { SHELF } from './army'
import { movesFrom, typeAt } from './board'
import { cardOf } from './cards'

describe('the card of a piece', () => {
  it.each(SHELF)('shows only the %s moving, and only as it may', (piece) => {
    const { steps } = cardOf(piece)
    expect(steps.length).toBeGreaterThan(0)
    for (const { board, move } of steps) {
      if (!move) continue
      const [from, to] = move
      expect(typeAt(board!, from)).toBe(piece)
      expect(movesFrom(board!, from)).toContain(to)
    }
    expect(steps.some((step) => step.move)).toBe(true)
  })
})
