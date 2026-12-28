import { whiteWinPercents } from '../core/analysis/accuracy'
import { applyGameFilter } from '../core/games/filter'
import type { Game } from '../core/games/model'
import type { Streak } from '../core/training/daily'
import {
  buildDailyPath,
  countDoneToday,
  lessonForToday,
  type DayLesson,
  type PathStep,
} from '../core/training/dailyPath'
import type { Puzzle } from '../core/training/puzzles'
import { throwIfAborted } from '../core/util/chunked'
import { buildReviewMoves, type ReviewMove } from '../core/games/review'
import { analysisStore } from './analysisStore'
import { loadDailyPlan } from './daily'
import { derived } from './derived'
import { getEndgameProgress } from './endgames'
import { getGame, getGameFilter, listGames } from './games'
import { listPuzzleProgress } from './puzzles'
import { db } from './schema'
import { analysedItems, resolveTraining } from './training'

// Both only matter on this device for a day or so, so the backup leaves them out.
const LESSON_KEY = 'phoneDayLesson'
const REVIEWED_KEY = 'phoneReviewedGame'

export interface TodayData {
  path: PathStep[]
  streak: Streak
}

/** The phone view's "Today" screen: today's plan with its finished steps, and the streak. */
export async function loadToday(
  username: string,
  now: number,
  options?: { signal?: AbortSignal },
): Promise<TodayData> {
  const [{ plan, streak }, progress, endgames] = await Promise.all([
    loadDailyPlan(username, now, undefined, options),
    listPuzzleProgress(username),
    getEndgameProgress(),
  ])
  throwIfAborted(options?.signal)
  const today = new Date(now)
  const nextLesson = plan.find((i) => i.kind === 'endgame')?.lessonId ?? null
  const [savedLesson, reviewed] = await Promise.all([
    db.settings.get(LESSON_KEY),
    db.settings.get(REVIEWED_KEY),
  ])
  const lesson = lessonForToday((savedLesson?.value as DayLesson) ?? null, today, nextLesson)
  if (lesson !== savedLesson?.value) await db.settings.put({ key: LESSON_KEY, value: lesson })
  const { lessonId } = lesson
  return {
    path: buildDailyPath(
      plan,
      countDoneToday(progress.values(), today),
      lessonId ? { id: lessonId, solved: endgames[lessonId]?.solved ?? false } : null,
      typeof reviewed?.value === 'string' ? reviewed.value : null,
    ),
    streak,
  }
}

/** Remembers the last game the user looked at (finishes the "last game" step). */
export async function markGameReviewed(gameId: string): Promise<void> {
  await db.settings.put({ key: REVIEWED_KEY, value: gameId })
}

export interface GameView {
  game: Game
  /** `null` until the game is analysed. */
  review: {
    /** The user's win% in every position, from the start to the end. */
    wins: number[]
    /** Every mistake and blunder that can be solved as a puzzle, in game order. */
    mistakes: Puzzle[]
    startFen: string
    moves: ReviewMove[]
  } | null
}

/** One game with its mistakes; without `gameId`, the latest one in the shared filter. */
export async function loadGameView(
  username: string,
  gameId: string | null,
  now: number,
  options?: { signal?: AbortSignal },
): Promise<GameView | null> {
  const game = gameId ? await getGame(gameId) : (await listShownGames(username, now))[0]
  if (!game || game.username !== username) return null
  const analyses = await analysisStore.getMany(username, [game.id])
  const analysis = analyses[0]
  if (!analysis) return { game, review: null }
  await resolveTraining(analysedItems([game], analyses), options)
  const white = whiteWinPercents(analysis)
  const replay = derived.replayOf(game)
  return {
    game,
    review: {
      wins: game.userColor === 'white' ? white : white.map((win) => 100 - win),
      mistakes: derived.puzzlesOf(game, analysis),
      startFen: replay?.startFen ?? '',
      moves: buildReviewMoves(replay, analysis, game.userColor),
    },
  }
}

/** Games in the shared filter (tempos and date range), newest first. */
export async function listShownGames(username: string, now: number): Promise<Game[]> {
  const [games, filter] = await Promise.all([listGames(username), getGameFilter()])
  return applyGameFilter(games, filter, now)
}
