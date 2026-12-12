import type { Color, Game, TimeClass } from './model'

/** Largest PGN (or TCN/headers/timestamps field) accepted from an import link. */
export const MAX_IMPORT_TEXT_LENGTH = 50_000

export interface ImportTextFields {
  pgn?: string | undefined
  tcn?: string | undefined
  headers?: string | undefined
  timestamps?: string | undefined
}

/** True when any text field of an import link is longer than the limit. */
export function isImportTooLarge(fields: ImportTextFields): boolean {
  return [fields.pgn, fields.tcn, fields.headers, fields.timestamps].some(
    (value) => (value?.length ?? 0) > MAX_IMPORT_TEXT_LENGTH,
  )
}

/**
 * How an imported game relates to the accounts on this device:
 * - `known`: one of the players is an account already synced here,
 * - `requested`: one of the players is the username the link asked for (a new account),
 * - `none`: neither; the game is kept under White's name and never linked to an account.
 */
export type ImportOwnerMatch = 'known' | 'requested' | 'none'

export interface ImportOwner {
  owner: string
  color: Color
  match: ImportOwnerMatch
}

/** Picks whose game this is. The owner is always one of the two players. */
export function chooseImportOwner(params: {
  white: string
  black: string
  requested?: string | null | undefined
  knownAccounts?: readonly string[]
}): ImportOwner {
  const white = params.white.trim().toLowerCase()
  const black = params.black.trim().toLowerCase()
  const requested = params.requested?.trim().toLowerCase() || null
  const known = new Set((params.knownAccounts ?? []).map((a) => a.trim().toLowerCase()))

  const pick = (name: string): ImportOwner | null => {
    if (name === white) return { owner: white, color: 'white', match: 'known' }
    if (name === black) return { owner: black, color: 'black', match: 'known' }
    return null
  }

  // A synced account that played wins; when both did, prefer the requested one.
  if (requested && known.has(requested)) {
    const hit = pick(requested)
    if (hit) return hit
  }
  if (known.has(white)) return { owner: white, color: 'white', match: 'known' }
  if (known.has(black)) return { owner: black, color: 'black', match: 'known' }
  if (requested) {
    const hit = pick(requested)
    if (hit) return { ...hit, match: 'requested' }
  }
  return { owner: white || 'white', color: 'white', match: 'none' }
}

export interface ImportSummary {
  white: { username: string; rating: number }
  black: { username: string; rating: number }
  /** Full moves, counting a final White move as one; null when unknown. */
  moves: number | null
  endTime: number
  result: '1-0' | '0-1' | '½-½'
  timeClass: TimeClass
  opening: string | null
}

/** What the import confirmation card shows. */
export function summarizeImport(game: Game): ImportSummary {
  let result: ImportSummary['result'] = '½-½'
  if (game.outcome !== 'draw') {
    const winner: Color =
      game.outcome === 'win' ? game.userColor : game.userColor === 'white' ? 'black' : 'white'
    result = winner === 'white' ? '1-0' : '0-1'
  }
  return {
    white: { username: game.white.username, rating: game.white.rating },
    black: { username: game.black.username, rating: game.black.rating },
    moves: game.plies === null ? null : Math.ceil(game.plies / 2),
    endTime: game.endTime,
    result,
    timeClass: game.timeClass,
    opening: game.opening?.name ?? null,
  }
}
