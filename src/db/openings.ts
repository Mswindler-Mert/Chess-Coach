import { applyGameFilter, type GameFilter } from '../core/games/filter'
import type { Game } from '../core/games/model'
import type { PrincipleWarning } from '../core/openings/principles'
import { forEachChunked, throwIfAborted } from '../core/util/chunked'
import { broadcast } from './crossTab'
import { derived } from './derived'
import { getGameFilter, listGames } from './games'
import { db } from './schema'

export const OPENING_PROGRESS_KEY = 'openingProgress'
export const TACTIC_PROGRESS_KEY = 'tacticProgress'
/** Opening lines played from memory: in practice mode, without a mistake or a hint. */
export const OPENING_KNOWN_KEY = 'openingKnown'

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
  broadcast({ type: 'progress-changed' })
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

export async function loadOpenings(
  username: string,
  now: number,
  options?: { signal?: AbortSignal },
): Promise<OpeningsData> {
  const signal = options?.signal
  throwIfAborted(signal)
  const [all, filter] = await Promise.all([listGames(username), getGameFilter()])
  throwIfAborted(signal)
  const games = applyGameFilter(all, filter, now)
  const warnings = new Map<string, PrincipleWarning[]>()
  await forEachChunked(
    games,
    (game) => {
      const result = derived.principlesOf(game)
      if (result !== null) warnings.set(game.id, result)
    },
    { signal },
  )
  return { filter, games, warnings }
}
