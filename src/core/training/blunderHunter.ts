import { uciToSan } from '../analysis/display'
import type { Motif } from '../analysis/motifs'
import type { GameAnalysis } from '../analysis/types'
import type { Color, Game } from '../games/model'
import { fenAt, type Replay } from '../games/replay'

/** Time limit per question in the "Boşa Koyma Avcısı" reflex mini-game. */
export const REFLEX_SECONDS = 10

const REFLEX_CLASSES = new Set(['mistake', 'blunder'])
const PRIORITY_MOTIFS = new Set<Motif>([
  'hanging-piece',
  'walked-into-mate',
  'allowed-fork',
  'allowed-pin',
  'allowed-skewer',
  'discovered-attack',
  'overloaded-piece',
])

export interface ReflexMoveChoice {
  uci: string
  san: string
  isSafe: boolean
}

export interface ReflexQuestion {
  /** Stable id: `reflex:${gameId}:${ply}` */
  id: string
  gameId: string
  ply: number
  /** Position before the user's move (where 2 candidate moves are offered). */
  fen: string
  color: Color
  safeMove: { uci: string; san: string }
  badMove: { uci: string; san: string }
  loss: number
  motifs: Motif[]
  endTime: number
  /** Higher when this came from an actual hanging-piece / tactical blunder. */
  priority: number
}

export interface ReflexScoreState {
  score: number
  streak: number
  bestScore: number
  bestStreak: number
  answered: number
  correctCount: number
}

export interface ReflexAnswerOutcome {
  correct: boolean
  pointsEarned: number
  next: ReflexScoreState
}

/**
 * Extracts 2-choice reflex questions from the user's analysed mistakes and blunders:
 * one safe/best engine move vs the blunder actually played in the game.
 */
export function generateReflexQuestions(
  game: Game,
  replay: Replay,
  analysis: GameAnalysis,
  motifs: readonly Motif[][],
): ReflexQuestion[] {
  if (analysis.moves.length !== replay.moves.length) return []
  const questions: ReflexQuestion[] = []

  analysis.moves.forEach((move, index) => {
    if (move.color !== game.userColor) return
    if (!REFLEX_CLASSES.has(move.moveClass)) return
    const bestUci = analysis.positions[index]?.bestMove
    if (!bestUci || bestUci === move.uci) return

    const fen = fenAt(replay, index)
    const bestSan = uciToSan(fen, bestUci)
    if (!bestSan) return

    const moveMotifs = motifs[index] ?? []
    const hasPriorityMotif = moveMotifs.some((m) => PRIORITY_MOTIFS.has(m))
    const priority = (hasPriorityMotif ? 100 : 0) + Math.round(move.loss)

    questions.push({
      id: `reflex:${game.id}:${move.ply}`,
      gameId: game.id,
      ply: move.ply,
      fen,
      color: game.userColor,
      safeMove: { uci: bestUci, san: bestSan },
      badMove: { uci: move.uci, san: move.san },
      loss: move.loss,
      motifs: [...moveMotifs],
      endTime: game.endTime,
      priority,
    })
  })

  return questions
}

/** Returns the 2 candidate moves in a randomized (or seeded) order. */
export function buildReflexOptions(
  question: ReflexQuestion,
  rng: () => number = Math.random,
): [ReflexMoveChoice, ReflexMoveChoice] {
  const safe: ReflexMoveChoice = { ...question.safeMove, isSafe: true }
  const bad: ReflexMoveChoice = { ...question.badMove, isSafe: false }
  return rng() < 0.5 ? [safe, bad] : [bad, safe]
}

/** Orders reflex questions: highest-priority hanging/tactical mistakes first, shuffled within batches. */
export function pickReflexDeck(
  questions: readonly ReflexQuestion[],
  rng: () => number = Math.random,
): ReflexQuestion[] {
  const sorted = [...questions].sort((a, b) => b.priority - a.priority || b.endTime - a.endTime)
  // Shuffle in small windows of 6 so the deck keeps high-signal positions near the front without repeating identically.
  const out: ReflexQuestion[] = []
  const windowSize = 6
  for (let i = 0; i < sorted.length; i += windowSize) {
    const chunk = sorted.slice(i, i + windowSize)
    for (let j = chunk.length - 1; j > 0; j--) {
      const k = Math.floor(rng() * (j + 1))
      const tmp = chunk[j]!
      chunk[j] = chunk[k]!
      chunk[k] = tmp
    }
    out.push(...chunk)
  }
  return out
}

/** Computes points and updated streak/best records for one 10-second reflex round. */
export function scoreReflexAnswer(
  state: ReflexScoreState,
  correct: boolean,
  remainingMs: number,
): ReflexAnswerOutcome {
  if (!correct) {
    return {
      correct: false,
      pointsEarned: 0,
      next: {
        score: state.score,
        streak: 0,
        bestScore: state.bestScore,
        bestStreak: state.bestStreak,
        answered: state.answered + 1,
        correctCount: state.correctCount,
      },
    }
  }
  const timeBonus = Math.max(0, Math.min(REFLEX_SECONDS, Math.ceil(remainingMs / 1000)))
  const streakBonus = Math.min(25, state.streak * 5)
  const pointsEarned = 10 + timeBonus + streakBonus
  const nextScore = state.score + pointsEarned
  const nextStreak = state.streak + 1
  return {
    correct: true,
    pointsEarned,
    next: {
      score: nextScore,
      streak: nextStreak,
      bestScore: Math.max(state.bestScore, nextScore),
      bestStreak: Math.max(state.bestStreak, nextStreak),
      answered: state.answered + 1,
      correctCount: state.correctCount + 1,
    },
  }
}
