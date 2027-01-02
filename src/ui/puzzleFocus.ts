const GAME_PREFIX = 'game:'

/** Route focus that opens all of one game's mistakes, in the order they were played. */
export const focusOfGame = (gameId: string): string => GAME_PREFIX + gameId

export function gameFromFocus(focus: string | undefined): string | undefined {
  return focus?.startsWith(GAME_PREFIX) ? focus.slice(GAME_PREFIX.length) : undefined
}
