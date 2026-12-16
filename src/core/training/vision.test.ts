import { describe, expect, it } from 'vitest'
import {
  ALL_SQUARES,
  checkColorAnswer,
  checkFindAnswer,
  checkMovesAnswer,
  createSeededRng,
  initialVisionScore,
  nextColorQuestion,
  nextFindQuestion,
  nextMovesQuestion,
  pieceTargets,
  recordVisionAnswer,
  resolveVisionBest,
  squareColor,
} from './vision'

describe('squareColor', () => {
  it('identifies light and dark squares accurately', () => {
    expect(squareColor('a1')).toBe('dark')
    expect(squareColor('h1')).toBe('light')
    expect(squareColor('a8')).toBe('light')
    expect(squareColor('h8')).toBe('dark')
    expect(squareColor('e4')).toBe('light')
    expect(squareColor('d4')).toBe('dark')
    expect(squareColor('d1')).toBe('light')
    expect(squareColor('e1')).toBe('dark')
  })

  it('splits the 64 squares evenly into 32 light and 32 dark', () => {
    expect(ALL_SQUARES).toHaveLength(64)
    const lights = ALL_SQUARES.filter((s) => squareColor(s) === 'light')
    const darks = ALL_SQUARES.filter((s) => squareColor(s) === 'dark')
    expect(lights).toHaveLength(32)
    expect(darks).toHaveLength(32)
  })

  it('throws on invalid square strings', () => {
    expect(() => squareColor('i1')).toThrow('Invalid square')
    expect(() => squareColor('a9')).toThrow('Invalid square')
    expect(() => squareColor('e')).toThrow('Invalid square')
  })
})

describe('pieceTargets', () => {
  it('computes knight moves from centre and corner', () => {
    expect(pieceTargets('n', 'f3')).toEqual(['d2', 'd4', 'e1', 'e5', 'g1', 'g5', 'h2', 'h4'])
    expect(pieceTargets('n', 'a1')).toEqual(['b3', 'c2'])
  })

  it('computes bishop, rook, queen and king moves on an empty board', () => {
    expect(pieceTargets('b', 'a1')).toEqual(['b2', 'c3', 'd4', 'e5', 'f6', 'g7', 'h8'])
    expect(pieceTargets('b', 'd4')).toHaveLength(13)
    expect(pieceTargets('r', 'e4')).toHaveLength(14)
    expect(pieceTargets('r', 'a1')).toHaveLength(14)
    expect(pieceTargets('q', 'd4')).toHaveLength(27)
    expect(pieceTargets('k', 'a1')).toEqual(['a2', 'b1', 'b2'])
    expect(pieceTargets('k', 'e4')).toHaveLength(8)
  })

  it('never includes the piece’s own square and handles invalid input', () => {
    expect(pieceTargets('q', 'e4')).not.toContain('e4')
    expect(pieceTargets('n', 'z9')).toEqual([])
  })
})

describe('seeded question generation', () => {
  it('produces identical sequences for the same seed and avoids immediate repeats', () => {
    const rngA = createSeededRng(42)
    const rngB = createSeededRng(42)
    let prev: string | undefined
    const seqA: string[] = []
    for (let i = 0; i < 20; i++) {
      const q = nextFindQuestion(rngA, prev)
      expect(q.square).not.toBe(prev)
      prev = q.square
      seqA.push(q.square)
    }

    let prevB: string | undefined
    const seqB: string[] = []
    for (let i = 0; i < 20; i++) {
      const q = nextFindQuestion(rngB, prevB)
      prevB = q.square
      seqB.push(q.square)
    }
    expect(seqA).toEqual(seqB)
  })

  it('builds valid color and moves questions', () => {
    const rng = createSeededRng(123)
    const colorQ = nextColorQuestion(rng)
    expect(colorQ.answer).toBe(squareColor(colorQ.square))
    expect(checkColorAnswer(colorQ, colorQ.answer)).toBe(true)
    expect(checkColorAnswer(colorQ, colorQ.answer === 'light' ? 'dark' : 'light')).toBe(false)

    const findQ = nextFindQuestion(rng)
    expect(checkFindAnswer(findQ, findQ.square)).toBe(true)
    expect(checkFindAnswer(findQ, findQ.square === 'a1' ? 'h8' : 'a1')).toBe(false)

    const movesQ = nextMovesQuestion(rng, undefined, ['n'])
    expect(movesQ.piece).toBe('n')
    expect(movesQ.targets).toEqual(pieceTargets('n', movesQ.square))
  })
})

describe('checkMovesAnswer', () => {
  it('partitions found, missed and wrong squares cleanly', () => {
    const q = { mode: 'moves' as const, piece: 'n' as const, square: 'a1', targets: ['b3', 'c2'] }
    expect(checkMovesAnswer(q, ['c2', 'b3'])).toEqual({
      correct: true,
      found: ['b3', 'c2'],
      missed: [],
      wrong: [],
    })
    expect(checkMovesAnswer(q, ['b3', 'd4'])).toEqual({
      correct: false,
      found: ['b3'],
      missed: ['c2'],
      wrong: ['d4'],
    })
  })
})

describe('scoring and best scores', () => {
  it('tracks score, attempts and streaks across answers', () => {
    let state = initialVisionScore()
    state = recordVisionAnswer(state, true)
    state = recordVisionAnswer(state, true)
    state = recordVisionAnswer(state, false)
    state = recordVisionAnswer(state, true)
    expect(state).toEqual({ score: 3, attempts: 4, streak: 1, bestStreak: 2 })
  })

  it('flags a new best score only when strictly exceeded', () => {
    expect(resolveVisionBest(0, 0)).toEqual({ best: 0, isNewBest: false })
    expect(resolveVisionBest(5, 5)).toEqual({ best: 5, isNewBest: false })
    expect(resolveVisionBest(5, 8)).toEqual({ best: 8, isNewBest: true })
    expect(resolveVisionBest(10, 7)).toEqual({ best: 10, isNewBest: false })
  })
})
