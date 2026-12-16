import type { EndgameProgress } from '../core/backup/backup'
import type { OwnEndgame } from '../core/endgames/fromGames'
import { applyGameFilter } from '../core/games/filter'
import { forEachChunked, throwIfAborted } from '../core/util/chunked'
import { analysisStore } from './analysisStore'
import { broadcast } from './crossTab'
import { derived } from './derived'
import { getGameFilter, listGames } from './games'
import { db } from './schema'

/** Won endgames the user threw away, from analysed games in the shared filter, newest first. */
export async function loadOwnEndgames(
  username: string,
  now: number,
  options?: { signal?: AbortSignal },
): Promise<OwnEndgame[]> {
  const signal = options?.signal
  throwIfAborted(signal)
  const [all, filter] = await Promise.all([listGames(username), getGameFilter()])
  throwIfAborted(signal)
  const games = applyGameFilter(all, filter, now)
  const analyses = await analysisStore.getMany(
    username,
    games.map((g) => g.id),
  )
  const drills: OwnEndgame[] = []
  await forEachChunked(
    games,
    (game, i) => {
      const analysis = analyses[i]
      if (!analysis) return
      drills.push(...derived.endgamesOf(game, analysis))
    },
    { signal },
  )
  return drills
}

/** Finds one drill by id (`gameId:ply`) regardless of the current filter. */
export async function getOwnEndgame(id: string): Promise<OwnEndgame | null> {
  const [gameId] = id.split(':')
  if (!gameId) return null
  const [game, analysis] = await Promise.all([db.games.get(gameId), db.analyses.get(gameId)])
  if (!game || !analysis) return null
  return derived.endgamesOf(game, analysis).find((d) => d.id === id) ?? null
}

export type { EndgameProgress }

const PROGRESS_KEY = 'endgameProgress'

export async function getEndgameProgress(): Promise<Record<string, EndgameProgress>> {
  const record = await db.settings.get(PROGRESS_KEY)
  return record?.value && typeof record.value === 'object'
    ? (record.value as Record<string, EndgameProgress>)
    : {}
}

export async function recordEndgameAttempt(
  id: string,
  solved: boolean,
  moves: number,
): Promise<EndgameProgress> {
  const result = await db.transaction('rw', db.settings, async () => {
    const all = await getEndgameProgress()
    const previous = all[id] ?? { attempts: 0, solved: false, bestMoves: null }
    const next: EndgameProgress = {
      attempts: previous.attempts + 1,
      solved: previous.solved || solved,
      bestMoves:
        solved && (previous.bestMoves === null || moves < previous.bestMoves)
          ? moves
          : previous.bestMoves,
    }
    await db.settings.put({ key: PROGRESS_KEY, value: { ...all, [id]: next } })
    return next
  })
  broadcast({ type: 'progress-changed' })
  return result
}
