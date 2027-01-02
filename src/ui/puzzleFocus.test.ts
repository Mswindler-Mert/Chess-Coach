import { describe, expect, it } from 'vitest'
import { focusOfGame, gameFromFocus } from './puzzleFocus'
import { parseRoute, routeHref } from './router'

describe('focusOfGame', () => {
  it.each(['a1b2-c3', 'lichess:AbCd1234'])('survives the address bar: %s', (id) => {
    const route = parseRoute(
      routeHref({ name: 'puzzles', username: 'mert', focus: focusOfGame(id) }),
    )
    expect(route.name === 'puzzles' && gameFromFocus(route.focus)).toBe(id)
  })

  it('ignores the other filters', () => {
    expect(gameFromFocus('endgame')).toBeUndefined()
    expect(gameFromFocus('mistake:g1:12')).toBeUndefined()
    expect(gameFromFocus(undefined)).toBeUndefined()
  })
})
