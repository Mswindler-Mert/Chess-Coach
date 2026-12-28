import { describe, expect, it } from 'vitest'
import { toPuzzle } from './pack'
import { applyResult, judgeStep, MAX_RATING, MIN_RATING, NEW_STATS, START_RATING } from './session'
import { THEME_INDEX } from './types'

const IDX_MATE1 = THEME_INDEX.get('mateIn1')!
const IDX_MATE2 = THEME_INDEX.get('mateIn2')!
const IDX_PROMO = THEME_INDEX.get('promotion')!

describe('applyResult', () => {
  it('uses K=40 for the first 20 attempts and K=20 afterwards', () => {
    expect(NEW_STATS).toEqual({
      rating: START_RATING,
      solved: 0,
      attempts: 0,
      streak: 0,
      best: 0,
    })

    // Equal rating: expected = 0.5, so K=40 gives +20 on win and -20 on loss.
    const won = applyResult(NEW_STATS, 1000, true)
    expect(won).toEqual({ rating: 1020, solved: 1, attempts: 1, streak: 1, best: 1 })

    const lost = applyResult(NEW_STATS, 1000, false)
    expect(lost).toEqual({ rating: 980, solved: 0, attempts: 1, streak: 0, best: 0 })

    // At attempt 19 (20th attempt), K is still 40.
    const at19 = applyResult(
      { rating: 1200, solved: 10, attempts: 19, streak: 2, best: 4 },
      1200,
      true,
    )
    expect(at19.rating).toBe(1220)
    expect(at19.attempts).toBe(20)
    expect(at19.streak).toBe(3)
    expect(at19.best).toBe(4)

    // At attempt 20 (21st attempt), K switches to 20 (+10 on equal-rated win).
    const at20 = applyResult(
      { rating: 1200, solved: 10, attempts: 20, streak: 4, best: 4 },
      1200,
      true,
    )
    expect(at20).toEqual({ rating: 1210, solved: 11, attempts: 21, streak: 5, best: 5 })
  })

  it('clamps rating to 400..2800 and keeps integer values', () => {
    const floor = applyResult(
      { rating: MIN_RATING, solved: 0, attempts: 0, streak: 0, best: 0 },
      600,
      false,
    )
    expect(floor.rating).toBe(MIN_RATING)

    const ceil = applyResult(
      { rating: MAX_RATING, solved: 10, attempts: 10, streak: 5, best: 5 },
      2800,
      true,
    )
    expect(ceil.rating).toBe(MAX_RATING)

    const odd = applyResult(NEW_STATS, 1137, true)
    expect(Number.isInteger(odd.rating)).toBe(true)
  })
})

describe('judgeStep', () => {
  it('accepts the exact move and advances multi-move puzzles with the opponent reply', () => {
    const puzzle = toPuzzle([
      'm2',
      'r5k1/5ppp/8/8/8/p2R4/5PPP/3R2K1 b - - 0 1',
      'a3a2 d3d8 a8d8 d1d8',
      1150,
      [IDX_MATE2],
    ])

    const step1 = judgeStep(puzzle, 0, puzzle.fen, 'd3d8')
    expect(step1.kind).toBe('continue')
    if (step1.kind !== 'continue') throw new Error('expected continue')
    expect(step1.reply).toBe('a8d8')
    expect(step1.next).toBe(2)

    const step2 = judgeStep(puzzle, step1.next, step1.fen, 'd1d8')
    expect(step2.kind).toBe('solved')
  })

  it('accepts any legal checkmate even when different from expected (Lichess rule)', () => {
    // Both Rd8# (expected) and Qc8# (alternative) are immediate checkmate.
    const puzzle = toPuzzle([
      'altmate',
      '6k1/5ppp/8/8/8/r7/5PPP/2QR2K1 b - - 0 1',
      'a3a2 d1d8',
      900,
      [IDX_MATE1],
    ])

    expect(judgeStep(puzzle, 0, puzzle.fen, 'c1c8').kind).toBe('solved')
    expect(judgeStep(puzzle, 0, puzzle.fen, 'd1d2')).toEqual({ kind: 'wrong' })
  })

  it('compares promotion pieces strictly, while still accepting mating underpromotions', () => {
    const nonMatePromo = toPuzzle([
      'promo1',
      '8/4P3/8/8/8/8/p5k1/K7 b - - 0 1',
      'g2g3 e7e8q',
      1100,
      [IDX_PROMO],
    ])
    expect(judgeStep(nonMatePromo, 0, nonMatePromo.fen, 'e7e8r')).toEqual({ kind: 'wrong' })
    expect(judgeStep(nonMatePromo, 0, nonMatePromo.fen, 'e7e8')).toEqual({ kind: 'wrong' })
    expect(judgeStep(nonMatePromo, 0, nonMatePromo.fen, 'e7e8q').kind).toBe('solved')

    const matePromo = toPuzzle([
      'promo2',
      '6k1/4Pppp/8/8/8/p7/8/6K1 b - - 0 1',
      'a3a2 e7e8q',
      950,
      [IDX_PROMO, IDX_MATE1],
    ])
    // Promoting to a rook also delivers back-rank checkmate.
    expect(judgeStep(matePromo, 0, matePromo.fen, 'e7e8r').kind).toBe('solved')
    expect(judgeStep(matePromo, 0, matePromo.fen, 'e7e8n')).toEqual({ kind: 'wrong' })
  })

  it('returns wrong on illegal moves, bad index, or extra promotion suffix', () => {
    const puzzle = toPuzzle([
      'm1',
      '6k1/5ppp/8/8/8/r7/5PPP/3R2K1 b - - 0 1',
      'a3a2 d1d8',
      850,
      [IDX_MATE1],
    ])
    expect(judgeStep(puzzle, 0, puzzle.fen, 'd1h8')).toEqual({ kind: 'wrong' })
    expect(judgeStep(puzzle, 0, puzzle.fen, 'd1d8q')).toEqual({ kind: 'wrong' })
    expect(judgeStep(puzzle, 0, puzzle.fen, 'not-uci')).toEqual({ kind: 'wrong' })
    expect(judgeStep(puzzle, 1, puzzle.fen, 'd1d8')).toEqual({ kind: 'wrong' })
    expect(judgeStep(puzzle, -1, puzzle.fen, 'd1d8')).toEqual({ kind: 'wrong' })
  })
})
