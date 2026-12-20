import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import type { PuzzleProgress } from './leitner'
import type { Puzzle } from './puzzles'
import {
  buildRecurringMistakeReport,
  pieceAtSquareInFen,
  prioritizeRecurringPuzzles,
  recurringClusterForPuzzle,
} from './recurringMistakes'

function makePuzzle(
  overrides: Partial<Puzzle> & Pick<Puzzle, 'id' | 'phase' | 'motifs' | 'endTime'>,
  playedUci = 'g1f3',
  fen = new Chess().fen(),
): Puzzle {
  return {
    gameId: overrides.id.split(':')[0] ?? 'g1',
    ply: overrides.ply ?? 12,
    fen,
    startFen: fen,
    moves: [],
    color: 'white',
    moveClass: overrides.moveClass ?? 'blunder',
    played: { uci: playedUci, san: 'Nf3' },
    solution: { uci: 'e2e4', san: 'e4' },
    bestScore: { type: 'cp', value: 120 },
    solutionPvUci: ['e2e4'],
    refutation: ['d5'],
    refutationUci: ['d7d5'],
    winBefore: overrides.winBefore ?? 65,
    winAfter: overrides.winAfter ?? 25,
    ...overrides,
  }
}

describe('recurringMistakes report and spaced-repetition prioritizer', () => {
  const startFen = new Chess().fen()

  it('extracts moving piece from FEN and clusters mistakes/blunders by (phase, primaryMotif, piece)', () => {
    expect(pieceAtSquareInFen(startFen, 'g1')).toBe('n')
    expect(pieceAtSquareInFen(startFen, 'd1')).toBe('q')
    expect(pieceAtSquareInFen(startFen, 'e4')).toBeNull()

    const entries = [
      // 3x middlegame knight allowed-fork (avg loss 40%)
      makePuzzle(
        {
          id: 'g1:26',
          phase: 'middlegame',
          motifs: ['hanging-piece', 'allowed-fork'],
          winBefore: 70,
          winAfter: 30,
          endTime: 1000,
        },
        'g1f3',
        startFen,
      ),
      makePuzzle(
        {
          id: 'g2:30',
          phase: 'middlegame',
          motifs: ['allowed-fork'],
          winBefore: 60,
          winAfter: 20,
          endTime: 3000,
        },
        'b1c3',
        startFen,
      ),
      makePuzzle(
        {
          id: 'g3:28',
          phase: 'middlegame',
          motifs: ['allowed-fork', 'time-pressure'],
          winBefore: 65,
          winAfter: 25,
          endTime: 2500,
        },
        'g1h3',
        startFen,
      ),
      // 2x endgame rook missed-free-piece (avg loss 50%)
      makePuzzle(
        {
          id: 'g4:60',
          phase: 'endgame',
          moveClass: 'mistake',
          motifs: ['missed-free-piece'],
          winBefore: 80,
          winAfter: 30,
          endTime: 4000,
        },
        'a1a2',
        startFen,
      ),
      makePuzzle(
        {
          id: 'g5:64',
          phase: 'endgame',
          motifs: ['missed-free-piece'],
          winBefore: 75,
          winAfter: 25,
          endTime: 4500,
        },
        'h1h2',
        startFen,
      ),
      // Inaccuracy must be ignored (only mistake & blunder count)
      makePuzzle(
        {
          id: 'g6:10',
          phase: 'opening',
          moveClass: 'inaccuracy',
          motifs: ['hanging-piece'],
          endTime: 5000,
        },
        'e2e4',
        startFen,
      ),
    ]

    const report = buildRecurringMistakeReport(entries)
    expect(report.totalMistakes).toBe(5)
    expect(report.clusters).toHaveLength(2)

    const first = report.clusters[0]!
    expect(first.phase).toBe('middlegame')
    expect(first.primaryMotif).toBe('allowed-fork')
    expect(first.piece).toBe('n')
    expect(first.count).toBe(3)
    expect(first.avgWinLoss).toBeCloseTo(40)
    expect(first.lastSeenAt).toBe(3000)

    const second = report.clusters[1]!
    expect(second.phase).toBe('endgame')
    expect(second.primaryMotif).toBe('missed-free-piece')
    expect(second.piece).toBe('r')
    expect(second.count).toBe(2)
    expect(second.avgWinLoss).toBeCloseTo(50)

    expect(recurringClusterForPuzzle(entries[0]!, report)?.key).toBe(first.key)
  })

  it('pulls due and fresh puzzles from chronic clusters ahead in the Leitner queue while filtering waiting items', () => {
    const pSingle = makePuzzle(
      { id: 'single:10', phase: 'opening', motifs: ['missed-pin'], endTime: 9000 },
      'c1g5',
      startFen,
    )
    const pChronicFresh = makePuzzle(
      { id: 'c1:20', phase: 'middlegame', motifs: ['allowed-fork'], endTime: 5000 },
      'g1f3',
      startFen,
    )
    const pChronicDue = makePuzzle(
      { id: 'c2:22', phase: 'middlegame', motifs: ['allowed-fork'], endTime: 4000 },
      'b1c3',
      startFen,
    )
    const pChronicWaiting = makePuzzle(
      { id: 'c3:24', phase: 'middlegame', motifs: ['allowed-fork'], endTime: 8000 },
      'g1h3',
      startFen,
    )

    const all = [pSingle, pChronicFresh, pChronicDue, pChronicWaiting]
    const report = buildRecurringMistakeReport(all)

    const now = 10_000
    const progress = new Map<string, PuzzleProgress>([
      [
        pChronicDue.id,
        {
          puzzleId: pChronicDue.id,
          username: 'mert',
          box: 1,
          dueAt: 9_500, // due now
          attempts: 2,
          correct: 0,
          lastAttemptAt: 8_000,
          lastCorrect: false,
        },
      ],
      [
        pChronicWaiting.id,
        {
          puzzleId: pChronicWaiting.id,
          username: 'mert',
          box: 3,
          dueAt: 50_000, // not due yet -> excluded
          attempts: 3,
          correct: 3,
          lastAttemptAt: 9_000,
          lastCorrect: true,
        },
      ],
    ])

    const queue = prioritizeRecurringPuzzles(all, report, { progress, now })
    expect(queue.map((p) => p.id)).toEqual([pChronicDue.id, pChronicFresh.id, pSingle.id])
  })
})
