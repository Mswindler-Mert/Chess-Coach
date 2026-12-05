import { applyGameFilter, type GameFilter } from '../core/games/filter'
import type { Game } from '../core/games/model'
import { buildReplay } from '../core/games/replay'
import { checkPrinciples, type PrincipleWarning } from '../core/openings/principles'
import { getGameFilter, listGames } from './games'
import { db } from './schema'

export const OPENING_PROGRESS_KEY = 'openingProgress'
export const TACTIC_PROGRESS_KEY = 'tacticProgress'

export type OpeningProgress = Record<string, boolean>

export async function getGuideProgress(
  storageKey = OPENING_PROGRESS_KEY,
): Promise<OpeningProgress> {
  const row = await db.settings.get(storageKey)
  if (!row || typeof row.value !== 'object' || row.value === null) return {}
  return row.value as OpeningProgress
}

export async function markGuideLineDone(
  lineKey: string,
  storageKey = OPENING_PROGRESS_KEY,
): Promise<OpeningProgress> {
  const current = await getGuideProgress(storageKey)
  const next = { ...current, [lineKey]: true }
  await db.settings.put({ key: storageKey, value: next })
  return next
}

export function getOpeningProgress(): Promise<OpeningProgress> {
  return getGuideProgress(OPENING_PROGRESS_KEY)
}

export function markOpeningLineDone(lineKey: string): Promise<OpeningProgress> {
  return markGuideLineDone(lineKey, OPENING_PROGRESS_KEY)
}

export interface OpeningsData {
  filter: GameFilter
  /** Games matching the shared filter, newest first. */
  games: Game[]
  /** Principle warnings per game id (games whose PGN could not be read are left out). */
  warnings: Map<string, PrincipleWarning[]>
}

export async function loadOpenings(username: string, now: number): Promise<OpeningsData> {
  const [all, filter] = await Promise.all([listGames(username), getGameFilter()])
  const games = applyGameFilter(all, filter, now)
  const warnings = new Map<string, PrincipleWarning[]>()
  for (const game of games) {
    try {
      warnings.set(game.id, checkPrinciples(buildReplay(game.pgn), game.userColor))
    } catch {
      // Unreadable PGN: no principle check for this game.
    }
  }
  return { filter, games, warnings }
}
