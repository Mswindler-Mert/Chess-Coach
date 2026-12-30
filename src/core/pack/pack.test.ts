import { describe, expect, it } from 'vitest'
import {
  buildPackIndex,
  createBandCollector,
  formatBandJson,
  hashId,
  parseCandidateRow,
  parseCsvLine,
  parseHeader,
  selectBandRows,
} from './build'
import {
  orderBandsByRating,
  pickUnseenRow,
  readBand,
  readIndex,
  toPuzzle,
  verifyPackRow,
} from './pack'
import { PACK_LICENSE, PACK_SOURCE, PACK_THEMES, THEME_INDEX, type PackRow } from './types'

const MATE1_FEN = '6k1/5ppp/8/8/8/r7/5PPP/3R2K1 b - - 0 1'
const MATE1_MOVES = 'a3a2 d1d8'

const MATE2_FEN = 'r5k1/5ppp/8/8/8/p2R4/5PPP/3R2K1 b - - 0 1'
const MATE2_MOVES = 'a3a2 d3d8 a8d8 d1d8'

const BLACK_TURN_FEN = '4k3/8/8/8/3n4/8/2Q3K1/8 w - - 0 1'
const BLACK_TURN_MOVES = 'g2f2 d4c2'

const IDX_MATE1 = THEME_INDEX.get('mateIn1')!
const IDX_MATE2 = THEME_INDEX.get('mateIn2')!
const IDX_FORK = THEME_INDEX.get('fork')!
const IDX_HANGING = THEME_INDEX.get('hangingPiece')!
const IDX_BACK_RANK = THEME_INDEX.get('backRankMate')!

describe('readBand', () => {
  it('accepts valid rows and checks optional band range', () => {
    const rows: PackRow[] = [
      ['00sHx', MATE1_FEN, MATE1_MOVES, 1040, [IDX_MATE1, IDX_BACK_RANK]],
      ['00sJ9', BLACK_TURN_FEN, BLACK_TURN_MOVES, 1099, [IDX_HANGING]],
    ]
    expect(readBand(rows, 1000)).toEqual(rows)
  })

  it('throws on non-array input or damaged rows', () => {
    expect(() => readBand({})).toThrow('must be an array')
    expect(() => readBand([['only-three', MATE1_FEN, MATE1_MOVES]])).toThrow('5-item tuple')
    expect(() => readBand([['', MATE1_FEN, MATE1_MOVES, 1000, [0]]])).toThrow('invalid puzzle id')
    expect(() => readBand([['bad id', MATE1_FEN, MATE1_MOVES, 1000, [0]]])).toThrow(
      'invalid puzzle id',
    )
    expect(() => readBand([['p1', 'not a fen', MATE1_MOVES, 1000, [0]]])).toThrow('invalid FEN')
    expect(() => readBand([['p1', MATE1_FEN, 'a3a2', 1000, [0]]])).toThrow('even UCI tokens')
    expect(() => readBand([['p1', MATE1_FEN, 'a3a2 d1d8 e1e2', 1000, [0]]])).toThrow(
      'even UCI tokens',
    )
    expect(() => readBand([['p1', MATE1_FEN, 'a3a2 INVALID', 1000, [0]]])).toThrow(
      'even UCI tokens',
    )
    expect(() => readBand([['p1', MATE1_FEN, MATE1_MOVES, 599, [0]]])).toThrow(
      'rating out of range',
    )
    expect(() => readBand([['p1', MATE1_FEN, MATE1_MOVES, 2500, [0]]])).toThrow(
      'rating out of range',
    )
    expect(() => readBand([['p1', MATE1_FEN, MATE1_MOVES, 1100, [0]]], 1000)).toThrow(
      'outside band 1000',
    )
    expect(() => readBand([['p1', MATE1_FEN, MATE1_MOVES, 1000, []]])).toThrow('non-empty array')
    expect(() => readBand([['p1', MATE1_FEN, MATE1_MOVES, 1000, [PACK_THEMES.length]]])).toThrow(
      'theme index',
    )
    expect(() => readBand([['p1', MATE1_FEN, MATE1_MOVES, 1000, [0, 0]]])).toThrow('theme index')
  })
})

describe('readIndex', () => {
  it('accepts a valid index and rejects broken ones', () => {
    const index = {
      source: PACK_SOURCE,
      license: PACK_LICENSE,
      generatedAt: '2026-12-28T00:00:00.000Z',
      bands: [
        { band: 600, count: 600 },
        { band: 1000, count: 550 },
      ],
    }
    expect(readIndex(index)).toEqual(index)
    expect(() => readIndex(null)).toThrow('must be an object')
    expect(() => readIndex({ ...index, source: '' })).toThrow('invalid source')
    expect(() => readIndex({ ...index, bands: [{ band: 650, count: 10 }] })).toThrow(
      'duplicate band',
    )
    expect(() =>
      readIndex({
        ...index,
        bands: [
          { band: 600, count: 1 },
          { band: 600, count: 2 },
        ],
      }),
    ).toThrow('duplicate band')
    expect(() => readIndex({ ...index, bands: [{ band: 600, count: -1 }] })).toThrow(
      'invalid count',
    )
  })
})

describe('toPuzzle', () => {
  it('applies the opponent move and sets side to move and solution', () => {
    const puzzle = toPuzzle(['p1', MATE1_FEN, MATE1_MOVES, 920, [IDX_MATE1, IDX_BACK_RANK]])
    expect(puzzle).toEqual({
      id: 'pack:p1',
      lichessId: 'p1',
      fen: '6k1/5ppp/8/8/8/8/r4PPP/3R2K1 w - - 1 2',
      fenBefore: MATE1_FEN,
      opponentMove: 'a3a2',
      solution: ['d1d8'],
      color: 'white',
      rating: 920,
      themes: ['mateIn1', 'backRankMate'],
    })
  })

  it('works when the solver plays Black', () => {
    const puzzle = toPuzzle(['p2', BLACK_TURN_FEN, BLACK_TURN_MOVES, 810, [IDX_HANGING]])
    expect(puzzle.color).toBe('black')
    expect(puzzle.opponentMove).toBe('g2f2')
    expect(puzzle.solution).toEqual(['d4c2'])
  })

  it('throws on an illegal opponent move', () => {
    expect(() => toPuzzle(['bad', MATE1_FEN, 'a3h8 d1d8', 1000, [0]])).toThrow(
      'illegal opponent move',
    )
  })
})

describe('verifyPackRow', () => {
  it('accepts legal mateIn1, mateIn2 and tactical puzzles', () => {
    expect(verifyPackRow(['m1', MATE1_FEN, MATE1_MOVES, 800, [IDX_MATE1, IDX_BACK_RANK]])).toBe(
      true,
    )
    expect(verifyPackRow(['m2', MATE2_FEN, MATE2_MOVES, 1200, [IDX_MATE2]])).toBe(true)
    expect(verifyPackRow(['t1', BLACK_TURN_FEN, BLACK_TURN_MOVES, 900, [IDX_HANGING]])).toBe(true)
  })

  it('rejects illegal moves or false mateInN tags', () => {
    // Illegal move in the sequence.
    expect(verifyPackRow(['bad1', MATE1_FEN, 'a3a2 d1h8', 800, [IDX_MATE1]])).toBe(false)
    // Legal moves, but not checkmate despite mateIn1 tag.
    expect(verifyPackRow(['bad2', BLACK_TURN_FEN, BLACK_TURN_MOVES, 800, [IDX_MATE1]])).toBe(false)
    // Mate in 1 tagged as mateIn2.
    expect(verifyPackRow(['bad3', MATE1_FEN, MATE1_MOVES, 800, [IDX_MATE2]])).toBe(false)
    // Promotion suffix on a non-promotion move.
    expect(verifyPackRow(['bad4', MATE1_FEN, 'a3a2 d1d8q', 800, [IDX_MATE1]])).toBe(false)
  })
})

describe('orderBandsByRating & pickUnseenRow', () => {
  it('orders bands from closest interval outward', () => {
    const bands = [
      { band: 800, count: 10 },
      { band: 900, count: 10 },
      { band: 1000, count: 10 },
      { band: 1100, count: 10 },
      { band: 1200, count: 0 },
    ]
    expect(orderBandsByRating(bands, 1005)).toEqual([1000, 900, 1100, 800])
    expect(orderBandsByRating(bands, 1095)).toEqual([1000, 1100, 900, 800])
  })

  it('skips seen/excluded rows, filters by theme, and uses injected randomness', () => {
    const rows: PackRow[] = [
      ['a', MATE1_FEN, MATE1_MOVES, 1010, [IDX_MATE1]],
      ['b', MATE1_FEN, MATE1_MOVES, 1020, [IDX_FORK]],
      ['c', MATE1_FEN, MATE1_MOVES, 1030, [IDX_FORK]],
      ['d', MATE1_FEN, MATE1_MOVES, 1040, [IDX_FORK]],
    ]
    const seen = new Set(['pack:b'])
    const exclude = new Set(['pack:d'])
    expect(
      pickUnseenRow(rows, { rating: 1025, theme: 'fork', seen, exclude, random: () => 0 })?.[0],
    ).toBe('c')

    const first = pickUnseenRow(rows, {
      rating: 1025,
      theme: null,
      seen: new Set(),
      exclude: new Set(),
      random: () => 0,
    })
    const last = pickUnseenRow(rows, {
      rating: 1025,
      theme: null,
      seen: new Set(),
      exclude: new Set(),
      random: () => 0.99,
    })
    expect(first?.[0]).not.toBe(last?.[0])
  })
})

describe('CSV parsing and deterministic pack builder', () => {
  const header =
    'PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags'

  it('finds columns by header name and applies all filters', () => {
    const cols = parseHeader('Themes,NbPlays,Popularity,RatingDeviation,Rating,Moves,FEN,PuzzleId')
    const ok = parseCandidateRow(
      parseCsvLine(`mateIn1 backRankMate short,1500,95,70,1020,${MATE1_MOVES},${MATE1_FEN},abc12`),
      cols,
    )
    expect(ok).toEqual(['abc12', MATE1_FEN, MATE1_MOVES, 1020, [IDX_MATE1, IDX_BACK_RANK]])

    const std = parseHeader(header)
    const make = (overrides: Partial<Record<string, string>> = {}) => {
      const base = {
        PuzzleId: 'id001',
        FEN: MATE1_FEN,
        Moves: MATE1_MOVES,
        Rating: '1000',
        RatingDeviation: '85',
        Popularity: '90',
        NbPlays: '1000',
        Themes: 'mateIn1',
        GameUrl: 'https://lichess.org/x',
        OpeningTags: '',
        ...overrides,
      }
      return parseCandidateRow(Object.values(base), std)
    }

    expect(make()).not.toBeNull()
    expect(make({ RatingDeviation: '86' })).toBeNull()
    expect(make({ Popularity: '89' })).toBeNull()
    expect(make({ NbPlays: '999' })).toBeNull()
    expect(make({ Rating: '599' })).toBeNull()
    expect(make({ Rating: '2500' })).toBeNull()
    expect(make({ Moves: 'a3a2 d1d8 e1e2' })).toBeNull()
    expect(make({ Moves: Array(12).fill('a1a2').join(' ') })).toBeNull()
    expect(make({ Themes: 'short middlegame' })).toBeNull()
  })

  it('selects deterministically with theme quotas, skips invalid rows, and sorts output', () => {
    const candidates: PackRow[] = [
      ['badOne', MATE1_FEN, 'a3a2 d1h8', 1005, [IDX_MATE1]],
      ['m1a', MATE1_FEN, MATE1_MOVES, 1080, [IDX_MATE1]],
      ['m1b', MATE1_FEN, MATE1_MOVES, 1010, [IDX_MATE1]],
      ['m1c', MATE1_FEN, MATE1_MOVES, 1040, [IDX_MATE1]],
      ['h1a', BLACK_TURN_FEN, BLACK_TURN_MOVES, 1050, [IDX_HANGING]],
      ['h1b', BLACK_TURN_FEN, BLACK_TURN_MOVES, 1020, [IDX_HANGING]],
    ]

    const first = selectBandRows(candidates, { targetPerBand: 4, minPerTheme: 2 })
    // Reversed input order must yield the exact same output.
    const second = selectBandRows([...candidates].reverse(), { targetPerBand: 4, minPerTheme: 2 })
    expect(first).toEqual(second)
    expect(first.rows).toHaveLength(4)
    expect(first.rows.some((r) => r[0] === 'badOne')).toBe(false)
    expect(first.rows.filter((r) => r[4].includes(IDX_MATE1))).toHaveLength(2)
    expect(first.rows.filter((r) => r[4].includes(IDX_HANGING))).toHaveLength(2)
    // Sorted by rating ascending, then id ascending.
    expect(first.rows.map((r) => r[3])).toEqual(
      [...first.rows.map((r) => r[3])].sort((a, b) => a - b),
    )
    expect(hashId('m1a')).toBe(hashId('m1a'))
  })

  it('formats band files one row per line and builds index metadata', () => {
    const collector = createBandCollector({ targetPerBand: 5, minPerTheme: 1 })
    collector.add(['p2', MATE1_FEN, MATE1_MOVES, 1050, [IDX_MATE1]])
    collector.add(['p1', MATE1_FEN, MATE1_MOVES, 1010, [IDX_MATE1]])
    collector.add(['p3', BLACK_TURN_FEN, BLACK_TURN_MOVES, 1210, [IDX_HANGING]])
    const result = collector.finalize()

    const rows1000 = result.bands.get(1000)!
    expect(rows1000.map((r) => r[0])).toEqual(['p1', 'p2'])
    const json = formatBandJson(rows1000)
    expect(json.trim().split('\n')).toHaveLength(4)
    expect(readBand(JSON.parse(json), 1000)).toEqual(rows1000)

    const index = buildPackIndex(result.bands, '2026-12-28T00:00:00.000Z')
    expect(readIndex(index)).toEqual({
      source: PACK_SOURCE,
      license: PACK_LICENSE,
      generatedAt: '2026-12-28T00:00:00.000Z',
      bands: [
        { band: 1000, count: 2 },
        { band: 1200, count: 1 },
      ],
    })
  })
})
