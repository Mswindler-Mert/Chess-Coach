import { applyGameFilter } from '../core/games/filter'
import { isSparringGameId } from '../core/rivals/saveSparring'
import type { PuzzleProgress } from '../core/training/leitner'
import type { Puzzle } from '../core/training/puzzles'
import { forEachChunked, throwIfAborted } from '../core/util/chunked'
import { analysisStore } from './analysisStore'
import { broadcast } from './crossTab'
import { derived } from './derived'
import { getGameFilter, listGames } from './games'
import { db } from './schema'
import { analysedItems, resolveTraining } from './training'

export interface PuzzleSet {
  puzzles: Puzzle[]
  /** Games in the shared filter, and how many of them are analysed. */
  games: number
  analyzed: number
}

/**
 * Puzzles from the analysed games that match the shared filter (tempos + date range),
 * plus any saved Sparring Arena games. With `gameId`, only that game's, whatever the filter is.
 */
export async function loadPuzzles(
  username: string,
  now: number,
  options?: { signal?: AbortSignal; gameId?: string },
): Promise<PuzzleSet> {
  const signal = options?.signal
  throwIfAborted(signal)
  const [games, filter] = await Promise.all([listGames(username), getGameFilter()])
  throwIfAborted(signal)
  const filtered = applyGameFilter(games, filter, now)
  const seen = new Set(filtered.map((g) => g.id))
  const eligible = options?.gameId
    ? games.filter((g) => g.id === options.gameId)
    : [...filtered, ...games.filter((g) => isSparringGameId(g.id) && !seen.has(g.id))]
  const analyses = await analysisStore.getMany(
    username,
    eligible.map((g) => g.id),
  )
  await resolveTraining(analysedItems(eligible, analyses), { signal })
  const puzzles: Puzzle[] = []
  let analyzed = 0
  await forEachChunked(
    eligible,
    (game, i) => {
      const analysis = analyses[i]
      if (!analysis) return
      analyzed++
      puzzles.push(...derived.puzzlesOf(game, analysis))
    },
    { signal },
  )
  return { puzzles, games: eligible.length, analyzed }
}

export async function listPuzzleProgress(username: string): Promise<Map<string, PuzzleProgress>> {
  const records = await db.puzzleProgress.where('username').equals(username).toArray()
  return new Map(records.map((r) => [r.puzzleId, r]))
}

export async function savePuzzleProgress(progress: PuzzleProgress): Promise<void> {
  await db.puzzleProgress.put(progress)
  broadcast({ type: 'progress-changed', username: progress.username })
}
