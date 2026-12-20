import { describe, expect, it } from 'vitest'
import {
  createVariationTree,
  getActiveVariationLine,
  playVariationMove,
  resetVariationToAnchor,
} from '../core/analysis/variationTree'
import { buildReplay } from '../core/games/replay'
import type { PuzzleProgress } from '../core/training/leitner'
import type { Puzzle } from '../core/training/puzzles'
import { buildRecurringMistakeReport } from '../core/training/recurringMistakes'
import { setLanguage } from '../i18n'
import {
  buildPrioritizedPuzzleQueue,
  buildVariationPositionRequest,
  computeRepertoireCompliance,
  formatRecurringClusterSignature,
  getBranchCountsByPly,
} from './gameViewModel'

function makePuzzle(overrides: Partial<Puzzle> & { id: string }): Puzzle {
  return {
    gameId: 'g1',
    ply: 10,
    fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    moves: ['e2e4'],
    color: 'black',
    phase: 'middlegame',
    moveClass: 'blunder',
    motifs: ['allowed-fork'],
    played: { uci: 'b8c6', san: 'Nc6' },
    solution: { uci: 'e7e5', san: 'e5' },
    bestScore: { type: 'cp', value: 0 },
    solutionPvUci: ['e7e5'],
    refutation: ['d4'],
    refutationUci: ['d2d4'],
    winBefore: 50,
    winAfter: 25,
    endTime: 1_700_000_000_000,
    ...overrides,
  }
}

describe('gameViewModel', () => {
  it('builds a PositionRequest from replay anchor moves plus variation cursor moves', () => {
    const replay = buildReplay('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6')
    const anchorFen = replay.moves[1]!.fen
    let tree = createVariationTree()
    tree = playVariationMove(tree, 2, anchorFen, 'f1c4')
    const afterBc4 = tree.nodes[tree.activeNodeId!]!.fenAfter
    tree = playVariationMove(tree, 2, afterBc4, 'g8f6')
    const line = getActiveVariationLine(tree)!

    const req = buildVariationPositionRequest(replay, line)
    expect(req.startFen).toBe(replay.startFen)
    expect(req.moves).toEqual(['e2e4', 'e7e5', 'f1c4', 'g8f6'])
    expect(req.fen).toBe(line.nodes[1]!.fenAfter)
  })

  it('counts sibling root branches per anchor ply', () => {
    const replay = buildReplay('1. e4 e5 2. Nf3 Nc6')
    const anchorFen = replay.moves[1]!.fen
    let tree = createVariationTree()
    tree = playVariationMove(tree, 2, anchorFen, 'f1c4')
    tree = resetVariationToAnchor(tree)
    tree = playVariationMove(tree, 2, anchorFen, 'd2d4')

    expect(getBranchCountsByPly(tree)).toEqual({ 2: 2 })
  })

  it('computes repertoire compliance ratio cleanly', () => {
    expect(computeRepertoireCompliance({ matchedGames: 0, userDeviationCount: 0 })).toBe(0)
    expect(computeRepertoireCompliance({ matchedGames: 10, userDeviationCount: 3 })).toBeCloseTo(
      0.7,
      5,
    )
    expect(computeRepertoireCompliance({ matchedGames: 4, userDeviationCount: 0 })).toBe(1)
  })

  it('formats recurring mistake cluster signature in Turkish and English', () => {
    setLanguage('tr')
    expect(
      formatRecurringClusterSignature({
        phase: 'middlegame',
        primaryMotif: 'allowed-fork',
        piece: 'n',
      }),
    ).toBe('Orta oyun · Çatala düşme · at')

    setLanguage('en')
    try {
      expect(
        formatRecurringClusterSignature({
          phase: 'endgame',
          primaryMotif: null,
          piece: null,
        }),
      ).toBe('Endgame · Positional error · Any piece')
    } finally {
      setLanguage('tr')
    }
  })

  it('prioritizes chronic recurring puzzles ahead of one-off mistakes while respecting waiting windows', () => {
    const chronicA = makePuzzle({ id: 'c1', ply: 10, endTime: 100 })
    const chronicB = makePuzzle({ id: 'c2', ply: 12, endTime: 200 })
    const oneOff = makePuzzle({
      id: 'o1',
      ply: 14,
      phase: 'endgame',
      motifs: ['missed-mate'],
      endTime: 900,
    })
    const waitingChronic = makePuzzle({ id: 'c3', ply: 16, endTime: 300 })

    const puzzles = [oneOff, chronicA, chronicB, waitingChronic]
    const report = buildRecurringMistakeReport(puzzles)
    const now = 1_000_000
    const progress = new Map<string, PuzzleProgress>([
      [
        'c3',
        {
          puzzleId: 'c3',
          username: 'mert',
          box: 2,
          dueAt: now + 60_000,
          attempts: 1,
          correct: 1,
          lastAttemptAt: now - 10_000,
          lastCorrect: true,
        },
      ],
    ])

    const queue = buildPrioritizedPuzzleQueue(
      puzzles,
      [oneOff, chronicB, chronicA],
      report,
      progress,
      now,
    )
    expect(queue.map((p) => p.id)).toEqual(['c2', 'c1', 'o1'])
  })

  it('falls back to baseQueue when no cluster has at least 2 occurrences', () => {
    const p1 = makePuzzle({ id: 'p1', phase: 'opening', motifs: ['hanging-piece'] })
    const p2 = makePuzzle({ id: 'p2', phase: 'endgame', motifs: ['missed-mate'] })
    const report = buildRecurringMistakeReport([p1, p2])
    const queue = buildPrioritizedPuzzleQueue([p1, p2], [p2, p1], report, new Map(), Date.now())
    expect(queue.map((p) => p.id)).toEqual(['p2', 'p1'])
  })
})
