import { describe, expect, it } from 'vitest'
import { fixtureGame } from '../../../tests/helpers'
import { analyzeGame, type Evaluator } from '../analysis/analyzeGame'
import type { Motif } from '../analysis/motifs'
import { normalizeGame, type Game } from '../games/model'
import { buildReplay, fenAt } from '../games/replay'
import {
  buildReflexOptions,
  generateReflexQuestions,
  pickReflexDeck,
  scoreReflexAnswer,
  type ReflexScoreState,
} from './blunderHunter'

const raw = fixtureGame('ce051fa6')
const replay = buildReplay(raw.pgn)
const asBlack = normalizeGame(raw, raw.black.username) as Game

// Force a fake blunder on Black's ply 14 (7... Qg5) by pretending bestMove was Qd8->e7 (e8d7 / d8e7)
const evaluate: Evaluator = async ({ moves }) => {
  if (moves.length === 13) {
    return {
      score: { type: 'cp', value: 0 },
      bestMove: 'd8e7',
      pv: ['d8e7'],
      depth: 12,
    }
  }
  if (moves.length === 14) {
    return {
      score: { type: 'cp', value: 900 },
      bestMove: 'e3g5',
      pv: ['e3g5'],
      depth: 12,
    }
  }
  return {
    score: { type: 'cp', value: 0 },
    bestMove: replay.moves[moves.length]?.uci ?? null,
    pv: [],
    depth: 12,
  }
}
const analysis = await analyzeGame(replay, evaluate)
const motifs: Motif[][] = replay.moves.map((_, i) => (i === 13 ? ['hanging-piece'] : []))

describe('generateReflexQuestions', () => {
  it('builds a 2-choice question from a user blunder with safe vs played moves', () => {
    const questions = generateReflexQuestions(asBlack, replay, analysis, motifs)
    const q14 = questions.find((q) => q.ply === 14)
    expect(q14).toBeDefined()
    expect(q14).toMatchObject({
      id: `reflex:${asBlack.id}:14`,
      fen: fenAt(replay, 13),
      color: 'black',
      safeMove: { uci: 'd8e7', san: 'Qe7' },
      badMove: { uci: 'd8g5', san: 'Qg5' },
    })
    expect(q14!.priority).toBeGreaterThanOrEqual(100)
  })

  it('orders options according to rng and preserves both choices', () => {
    const questions = generateReflexQuestions(asBlack, replay, analysis, motifs)
    const q = questions[0]!
    const optA = buildReflexOptions(q, () => 0.1)
    expect(optA[0].isSafe).toBe(true)
    expect(optA[1].isSafe).toBe(false)
    const optB = buildReflexOptions(q, () => 0.9)
    expect(optB[0].isSafe).toBe(false)
    expect(optB[1].isSafe).toBe(true)
  })

  it('picks a valid shuffled deck preserving all questions', () => {
    const questions = generateReflexQuestions(asBlack, replay, analysis, motifs)
    const deck = pickReflexDeck(questions, () => 0.5)
    expect(deck.map((d) => d.id).sort()).toEqual(questions.map((q) => q.id).sort())
  })
})

describe('scoreReflexAnswer', () => {
  const initial: ReflexScoreState = {
    score: 0,
    streak: 0,
    bestScore: 20,
    bestStreak: 2,
    answered: 0,
    correctCount: 0,
  }

  it('awards base + time + streak bonuses on correct answers and updates bests', () => {
    const r1 = scoreReflexAnswer(initial, true, 7200)
    expect(r1.correct).toBe(true)
    expect(r1.pointsEarned).toBe(10 + 8 + 0)
    expect(r1.next.streak).toBe(1)
    expect(r1.next.bestScore).toBe(20)

    const r2 = scoreReflexAnswer(r1.next, true, 5100)
    expect(r2.pointsEarned).toBe(10 + 6 + 5)
    expect(r2.next.score).toBe(39)
    expect(r2.next.streak).toBe(2)
    expect(r2.next.bestScore).toBe(39)
    expect(r2.next.bestStreak).toBe(2)
  })

  it('resets streak on wrong answer or timeout while keeping best records', () => {
    const mid: ReflexScoreState = {
      score: 40,
      streak: 3,
      bestScore: 40,
      bestStreak: 3,
      answered: 3,
      correctCount: 3,
    }
    const r = scoreReflexAnswer(mid, false, 0)
    expect(r.correct).toBe(false)
    expect(r.pointsEarned).toBe(0)
    expect(r.next).toEqual({
      score: 40,
      streak: 0,
      bestScore: 40,
      bestStreak: 3,
      answered: 4,
      correctCount: 3,
    })
  })
})
