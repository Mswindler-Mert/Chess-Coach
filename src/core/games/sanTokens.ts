import type { Game } from './model'

const HEADERS = /^\s*(?:\[[^\n]*\]\s*)+/
const FEN_HEADER = /^\[FEN "/m
const TOKEN =
  /\{[^}]*\}|;[^\n]*|\(|\)|(O-O-O|O-O|[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h](?:x[a-h])?[1-8](?:=[QRBN])?)[+#]?/g

/** Whether the PGN starts from the normal position (no custom FEN). */
export const isStandardStart = (pgn: string): boolean => !FEN_HEADER.test(pgn)

/**
 * The moves of a PGN's main line as written, without check marks. Reads text only: about 400 times
 * faster than replaying the game with chess.js, and enough to compare move orders. The PGNs come
 * from Chess.com or Lichess, so the moves are legal and in standard notation.
 */
export function pgnSans(pgn: string, maxPlies = Infinity): string[] {
  const body = pgn.replace(HEADERS, '')
  const sans: string[] = []
  let depth = 0
  for (const match of body.matchAll(TOKEN)) {
    if (match[0] === '(') depth++
    else if (match[0] === ')') depth--
    else if (match[1] && depth === 0 && sans.push(match[1]) >= maxPlies) break
  }
  return sans
}

/** SAN without its check or mate mark. */
export const bareSan = (san: string): string => san.replace(/[+#]$/, '')

/** How deep the opening tools look into a game. */
export const OPENING_PLIES = 40
const openingCache = new WeakMap<object, readonly string[]>()

/** The first `OPENING_PLIES` moves of a game, read once per game object. */
export function openingSans(game: Pick<Game, 'pgn'>): readonly string[] {
  let sans = openingCache.get(game)
  if (!sans) {
    sans = pgnSans(game.pgn, OPENING_PLIES)
    openingCache.set(game, sans)
  }
  return sans
}
