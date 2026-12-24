import { matchLessonInRange, type LessonGame, type RangedMatches } from '../core/lessons/match'
import type { LessonIndexEntry } from '../core/lessons/types'
import { getAnalysis } from './analyses'
import { getGameFilter, listGames } from './games'

/** The user's games per lesson id, in the shared filter. Lessons they never met are left out. */
export async function loadLessonMatches(
  username: string,
  lessons: readonly LessonIndexEntry[],
  now: number,
): Promise<Map<string, RangedMatches>> {
  const [games, filter] = await Promise.all([listGames(username), getGameFilter()])
  const found = new Map<string, RangedMatches>()
  for (const lesson of lessons) {
    const matches = matchLessonInRange(lesson, games, filter, now)
    if (matches) found.set(lesson.id, matches)
  }
  return found
}

/** Win% before and after the defender's telling move, for the games that are analysed. */
export async function loadDecisionWins(
  matches: readonly LessonGame[],
): Promise<Map<string, { before: number; after: number }>> {
  const wins = new Map<string, { before: number; after: number }>()
  await Promise.all(
    matches.map(async ({ game, decisionPly }) => {
      const move = (await getAnalysis(game.id))?.moves[decisionPly]
      if (move) wins.set(game.id, { before: move.winBefore, after: move.winAfter })
    }),
  )
  return wins
}
