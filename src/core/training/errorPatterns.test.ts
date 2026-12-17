import { describe, expect, it } from 'vitest'
import type { Motif } from '../analysis/motifs'
import {
  errorSignature,
  findErrorPatterns,
  MIN_REPEATS,
  motifWeakness,
  patternOf,
  signatureKey,
  weaknessPriority,
} from './errorPatterns'
import { planPuzzles, type PuzzleProgress } from './leitner'
import type { Puzzle } from './puzzles'

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const DAY = 24 * 60 * 60 * 1000
const NOW = Date.UTC(2026, 11, 17)

function puzzle(over: Partial<Puzzle> & { id: string }): Puzzle {
  return {
    gameId: over.id,
    ply: 10,
    fen: START,
    startFen: START,
    moves: [],
    color: 'white',
    phase: 'middlegame',
    moveClass: 'blunder',
    motifs: [],
    played: { uci: 'e2e4', san: 'e4' },
    solution: { uci: 'd2d4', san: 'd4' },
    bestScore: { type: 'cp', value: 0 },
    solutionPvUci: [],
    refutation: [],
    refutationUci: [],
    winBefore: 50,
    winAfter: 20,
    endTime: NOW - DAY,
    ...over,
  }
}

// 1.e4 e5 2.Qh5 Nc6 3.Qxe5+?? and the knight on c6 takes the queen.
const QUEEN_LOSS: Partial<Puzzle> = {
  fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 2 3',
  startFen: START,
  moves: ['e2e4', 'e7e5', 'd1h5', 'b8c6'],
  played: { uci: 'h5e5', san: 'Qxe5+' },
  refutationUci: ['c6e5'],
  motifs: ['hanging-piece'],
}

describe('errorSignature', () => {
  it('names the lost piece and the piece that takes it', () => {
    const sig = errorSignature(puzzle({ id: 'a', ...QUEEN_LOSS }))
    expect(sig).toMatchObject({ motif: 'hanging-piece', piece: 'q', taker: 'n', trigger: 'quiet' })
  })

  it('leaves out the taker when the piece falls after a check', () => {
    // 20...Ng4?? Rd8+ Qe8 Rxe8+: the queen has to block the back-rank check.
    const sig = errorSignature(
      puzzle({
        id: 'r',
        color: 'black',
        fen: 'r5k1/pb3ppp/5n2/1Bp1q3/4P3/2N5/PP1R1PPP/3R2K1 b - - 1 20',
        played: { uci: 'f6g4', san: 'Ng4' },
        refutationUci: ['d2d8', 'e5e8', 'd8e8', 'a8e8'],
        motifs: ['hanging-piece'],
      }),
    )
    expect(sig).toMatchObject({ piece: 'q', taker: null })
  })

  it('names the piece a missed capture would have won', () => {
    // White to move can take the undefended knight on d5 with the c3 knight.
    const sig = errorSignature(
      puzzle({
        id: 'b',
        fen: '4k3/8/8/3n4/8/2N5/7P/4K3 w - - 0 1',
        played: { uci: 'h2h3', san: 'h3' },
        solution: { uci: 'c3d5', san: 'Nxd5' },
        motifs: ['missed-free-piece'],
      }),
    )
    expect(sig).toMatchObject({ motif: 'missed-free-piece', piece: 'n', taker: null })
  })

  it('detects a mistake right after a check', () => {
    // 1.e4 e5 2.Bc4 Nc6 3.Bxf7+: Black to move is in check.
    const sig = errorSignature(
      puzzle({
        id: 'c',
        color: 'black',
        fen: 'r1bqkbnr/pppp1Bpp/2n5/4p3/4P3/8/PPPP1PPP/RNBQK1NR b KQkq - 0 3',
        moves: ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'c4f7'],
        played: { uci: 'e8e7', san: 'Ke7' },
        motifs: ['missed-free-piece'],
      }),
    )
    expect(sig.trigger).toBe('after-check')
  })

  it('groups a hanging piece lost to a fork under the fork', () => {
    const sig = errorSignature(puzzle({ id: 'e', motifs: ['hanging-piece', 'allowed-fork'] }))
    expect(sig.motif).toBe('allowed-fork')
  })

  it('does not group by a blown winning position alone', () => {
    expect(errorSignature(puzzle({ id: 'g', motifs: ['blew-winning-position'] })).motif).toBeNull()
  })

  it('prefers time pressure as the trigger and skips it as the motif', () => {
    const sig = errorSignature(puzzle({ id: 'd', motifs: ['time-pressure', 'hanging-piece'] }))
    expect(sig.motif).toBe('hanging-piece')
    expect(sig.trigger).toBe('time-pressure')
  })
})

describe('findErrorPatterns', () => {
  const queenLosses = Array.from({ length: 4 }, (_, i) =>
    puzzle({ id: `q${i}`, ...QUEEN_LOSS, endTime: NOW - (i * 3 + 1) * DAY }),
  )
  const rare = [
    puzzle({ id: 'f1', motifs: ['allowed-fork'] }),
    puzzle({ id: 'f2', motifs: ['allowed-fork'] }),
  ]
  const noMotif = Array.from({ length: 5 }, (_, i) => puzzle({ id: `n${i}` }))

  it('groups the same mistake and stays quiet below the threshold', () => {
    const patterns = findErrorPatterns([...queenLosses, ...rare, ...noMotif], NOW)
    expect(patterns).toHaveLength(1)
    expect(patterns[0]).toMatchObject({ count: 4, lastWeek: 3, mainTrigger: null })
    expect(patterns[0]!.signature).toMatchObject({ piece: 'q', taker: 'n' })
    expect(patterns[0]!.puzzleIds[0]).toBe('q0')
    expect(rare.length).toBeLessThan(MIN_REPEATS)
  })

  it('finds the pattern of a puzzle', () => {
    const patterns = findErrorPatterns(queenLosses, NOW)
    expect(patternOf('q2', patterns)?.key).toBe(signatureKey(errorSignature(queenLosses[2]!)))
    expect(patternOf('zzz', patterns)).toBeNull()
  })

  it('reports a trigger only when it covers at least half the group', () => {
    const withPressure = queenLosses.map((p, i) =>
      i < 2 ? { ...p, motifs: ['time-pressure', 'hanging-piece'] as Motif[] } : p,
    )
    expect(findErrorPatterns(withPressure, NOW)[0]?.mainTrigger).toEqual({
      trigger: 'time-pressure',
      count: 2,
    })
  })
})

describe('motifWeakness and priority', () => {
  const forks = Array.from({ length: 3 }, (_, i) =>
    puzzle({ id: `f${i}`, motifs: ['allowed-fork'] }),
  )
  const hangs = Array.from({ length: 4 }, (_, i) =>
    puzzle({ id: `h${i}`, motifs: ['hanging-piece'], endTime: NOW - 10 * DAY }),
  )
  const mates = Array.from({ length: 3 }, (_, i) =>
    puzzle({ id: `m${i}`, motifs: ['missed-mate'], endTime: NOW }),
  )
  const progress = new Map<string, PuzzleProgress>([
    // Fork puzzles keep failing, hanging-piece puzzles are going well.
    ['f0', record('f0', 3, 0)],
    ['h0', record('h0', 4, 4)],
  ])

  function record(id: string, attempts: number, correct: number): PuzzleProgress {
    return {
      puzzleId: id,
      username: 'u',
      box: 1,
      dueAt: NOW + 10 * DAY,
      attempts,
      correct,
      lastAttemptAt: NOW - DAY,
      lastCorrect: correct > 0,
    }
  }

  it('smooths failure rates and ranks motifs', () => {
    const weakness = motifWeakness([...forks, ...hangs, ...mates], progress)
    expect(weakness.map((w) => w.motif)).toEqual(['allowed-fork', 'missed-mate', 'hanging-piece'])
    expect(weakness[0]).toMatchObject({ attempts: 3, failures: 3, failRate: 0.8 })
    expect(weakness[2]!.failRate).toBeCloseTo(1 / 6)
  })

  it('puts the weakest motifs first among new puzzles only', () => {
    const all = [...forks, ...hangs, ...mates]
    const priority = weaknessPriority(motifWeakness(all, progress))
    const plan = planPuzzles(all, progress, NOW, priority)
    // f0 and h0 are waiting; new fork puzzles come before newer mate puzzles.
    expect(plan.queue.map((p) => p.id)).toEqual(['f1', 'f2', 'm0', 'm1', 'm2', 'h1', 'h2', 'h3'])
    // Without a priority the order is newest first, as before.
    expect(planPuzzles(all, progress, NOW).queue[0]?.id).toBe('m0')
  })
})
