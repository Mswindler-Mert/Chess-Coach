import { describe, expect, it } from 'vitest'
import type { Motif } from '../analysis/motifs'
import type { GameAnalysis, MoveAnalysis } from '../analysis/types'
import type { Game, Outcome } from '../games/model'
import type { GameErrors } from './dashboard'
import { compareFourteenDays, computeSkillRadar } from './skills'

const DAY = 24 * 60 * 60 * 1000
const NOW = Date.UTC(2026, 11, 5, 12, 0, 0)

function makeGame(id: string, endTime: number, outcome: Outcome, endReason = 'checkmated'): Game {
  return {
    id,
    username: 'me',
    url: `https://example.com/${id}`,
    timeClass: 'blitz',
    timeControl: '180',
    rated: true,
    endTime,
    userColor: 'white',
    outcome,
    resultCode: outcome === 'win' ? 'win' : endReason,
    endReason,
    white: { username: 'me', rating: 500 },
    black: { username: 'opp', rating: 500 },
    opening: null,
    plies: 4,
    pgn: '1. e4 e5 2. Nf3 Nc6',
  }
}

function makeMove(over: Partial<MoveAnalysis> = {}): MoveAnalysis {
  return {
    ply: 1,
    color: 'white',
    uci: 'e2e4',
    san: 'e4',
    winBefore: 50,
    winAfter: 50,
    loss: 0,
    moveClass: 'best',
    phase: 'opening',
    ...over,
  }
}

function makeAnalysis(moves: MoveAnalysis[]): GameAnalysis {
  return {
    positions: Array.from({ length: moves.length + 1 }, () => ({
      score: { type: 'cp' as const, value: 0 },
      bestMove: 'e2e4',
      pv: ['e2e4'],
      depth: 12,
    })),
    moves,
    summary: {
      white: { inaccuracy: 0, mistake: 0, blunder: 0 },
      black: { inaccuracy: 0, mistake: 0, blunder: 0 },
    },
  }
}

describe('computeSkillRadar', () => {
  it('returns null scores when there are no analysed games', () => {
    const report = computeSkillRadar([])
    expect(report.analyzedGames).toBe(0)
    expect(report.overall).toBeNull()
    expect(report.axes.every((a) => a.score === null)).toBe(true)
  })

  it('scores all 6 axes from phase accuracy, motifs, conversion, resilience and time', () => {
    const g1 = makeGame('g1', NOW - DAY, 'win')
    const g1Moves: MoveAnalysis[] = [
      makeMove({ ply: 1, phase: 'opening', winBefore: 50, winAfter: 50 }),
      makeMove({ ply: 3, phase: 'middlegame', winBefore: 80, winAfter: 82 }),
      makeMove({ ply: 5, phase: 'endgame', winBefore: 85, winAfter: 84 }),
    ]
    const g1Motifs: Motif[][] = [[], [], []]

    const g2 = makeGame('g2', NOW - 2 * DAY, 'loss', 'timeout')
    const g2Moves: MoveAnalysis[] = [
      makeMove({ ply: 1, phase: 'opening', winBefore: 50, winAfter: 20, moveClass: 'blunder' }),
      makeMove({ ply: 3, phase: 'middlegame', winBefore: 20, winAfter: 18 }),
    ]
    const g2Motifs: Motif[][] = [['hanging-piece', 'time-pressure'], []]

    const report = computeSkillRadar([
      { game: g1, analysis: makeAnalysis(g1Moves), motifs: g1Motifs },
      { game: g2, analysis: makeAnalysis(g2Moves), motifs: g2Motifs },
    ])

    expect(report.analyzedGames).toBe(2)
    expect(report.overall).not.toBeNull()
    const byKey = Object.fromEntries(report.axes.map((a) => [a.key, a]))
    expect(byKey.opening?.score).toBeGreaterThan(50)
    expect(byKey.opening?.score).toBeLessThan(100)
    expect(byKey.tactics?.score).toBeLessThan(100)
    expect(byKey.endgame?.score).toBeGreaterThan(90)
    expect(byKey.finishing?.score).toBe(100) // 1/1 winning game converted
    expect(byKey.resilience?.score).toBeGreaterThan(40)
    expect(byKey.resilience?.score).toBeLessThan(75)
    expect(byKey.timeManagement?.score).toBe(60) // 100 - 0.5*60 - 0.5*20 = 60
  })
})

describe('compareFourteenDays', () => {
  it('compares recent 14 days against previous 14 days', () => {
    const recent1 = makeGame('r1', NOW - 2 * DAY, 'win')
    const recent2 = makeGame('r2', NOW - 5 * DAY, 'win')
    const prev1 = makeGame('p1', NOW - 16 * DAY, 'loss')
    const prev2 = makeGame('p2', NOW - 20 * DAY, 'win')
    const tooOld = makeGame('old', NOW - 35 * DAY, 'loss')

    const errors = new Map<string, GameErrors>([
      [
        'r1',
        {
          gameId: 'r1',
          endTime: recent1.endTime,
          color: 'white',
          counts: { inaccuracy: 0, mistake: 0, blunder: 0 },
          byPhase: { opening: 0, middlegame: 0, endgame: 0 },
          byMotif: {},
          accuracy: 85,
        },
      ],
      [
        'r2',
        {
          gameId: 'r2',
          endTime: recent2.endTime,
          color: 'white',
          counts: { inaccuracy: 0, mistake: 1, blunder: 0 },
          byPhase: { opening: 0, middlegame: 1, endgame: 0 },
          byMotif: { 'hanging-piece': 1 },
          accuracy: 75,
        },
      ],
      [
        'p1',
        {
          gameId: 'p1',
          endTime: prev1.endTime,
          color: 'white',
          counts: { inaccuracy: 0, mistake: 0, blunder: 2 },
          byPhase: { opening: 1, middlegame: 1, endgame: 0 },
          byMotif: { 'hanging-piece': 2 },
          accuracy: 60,
        },
      ],
      [
        'p2',
        {
          gameId: 'p2',
          endTime: prev2.endTime,
          color: 'white',
          counts: { inaccuracy: 0, mistake: 1, blunder: 0 },
          byPhase: { opening: 0, middlegame: 1, endgame: 0 },
          byMotif: { 'hanging-piece': 1 },
          accuracy: 70,
        },
      ],
    ])

    const cmp = compareFourteenDays([recent1, recent2, prev1, prev2, tooOld], errors, NOW)
    expect(cmp.recent.games).toBe(2)
    expect(cmp.recent.winRate).toBe(1)
    expect(cmp.recent.accuracy).toBe(80)
    expect(cmp.recent.hungPerGame).toBe(0.5)

    expect(cmp.previous.games).toBe(2)
    expect(cmp.previous.winRate).toBe(0.5)
    expect(cmp.previous.accuracy).toBe(65)
    expect(cmp.previous.hungPerGame).toBe(1.5)

    expect(cmp.accuracyDelta).toBe(15)
    expect(cmp.hungPerGameDelta).toBe(-1)
    expect(cmp.winRateDelta).toBe(50)
  })
})
