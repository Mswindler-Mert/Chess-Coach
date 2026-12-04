import { applyGameFilter, type GameFilter } from '../games/filter'
import type { Game } from '../games/model'
import { isSparringGameId } from '../rivals/saveSparring'

/**
 * Games still waiting for analysis: those matching the shared filter (tempos and date range)
 * plus any local Sparring matches, newest first. `priorityId` goes to the front.
 * When `forcePriority` is true, `priorityId` is queued even if outside the current filter.
 */
export function planAnalysisQueue(
  games: readonly Game[],
  analyzedIds: ReadonlySet<string>,
  filter: GameFilter,
  now: number,
  priorityId?: string,
  forcePriority = false,
): Game[] {
  const filtered = applyGameFilter(games, filter, now)
  const seen = new Set(filtered.map((g) => g.id))
  const sparring = games.filter((g) => isSparringGameId(g.id) && !seen.has(g.id))
  const pending = [...filtered, ...sparring].filter((g) => !analyzedIds.has(g.id))
  const index = priorityId ? pending.findIndex((g) => g.id === priorityId) : -1
  if (index >= 0) {
    if (index === 0) return pending
    const [priority] = pending.splice(index, 1)
    return priority ? [priority, ...pending] : pending
  }
  if (forcePriority && priorityId && !analyzedIds.has(priorityId)) {
    const forced = games.find((g) => g.id === priorityId)
    if (forced) return [forced, ...pending]
  }
  return pending
}
