import { describe, expect, it } from 'vitest'
import type { PositionEval } from '../analysis/types'
import type { PlayerDiagnosis } from '../stats/diagnosis'
import { bookFenKey, type ScoutProfile } from './scout'
import { inspectUserSparringMove, pickCloneMove, pickWeaknessHunterMove } from './sparring'

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const AFTER_E4_FEN = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'

function makeScout(overrides: Partial<ScoutProfile> = {}): ScoutProfile {
  return {
    username: 'Ahmet',
    games: 10,
    avgRating: 600,
    winRate: 0.5,
    archetype: 'early-queen',
    earlyQueenRate: 0.6,
    aggression: 75,
    tradeRate: 40,
    avgMoves: 22,
    shortWinRate: 0.6,
    longWinRate: 0.3,
    longGames: 4,
    timeoutLossShare: 0.2,
    quickMateLossShare: 0.2,
    whiteFirstMoves: [],
    blackVsE4: [],
    blackVsD4: [],
    openingBook: {},
    weaknesses: [],
    ...overrides,
  }
}

describe('pickCloneMove', () => {
  it('picks directly from the scouted friend’s real opening book when available', () => {
    const scout = makeScout({
      openingBook: {
        [bookFenKey(START_FEN)]: [{ uci: 'e2e4', san: 'e4', count: 8, wins: 5 }],
      },
    })
    const choice = pickCloneMove({
      fen: START_FEN,
      candidates: [],
      scout,
      ply: 0,
      rng: () => 0.2,
    })
    expect(choice).toEqual({
      uci: 'e2e4',
      san: 'e4',
      source: 'book',
      bookShare: 1,
    })
  })

  it('prefers early queen moves out of book when the friend is an early-queen attacker', () => {
    // Position after 1.e4 e5 (White to move, ply 2)
    const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'
    const candidates: PositionEval[] = [
      { score: { type: 'cp', value: 30 }, bestMove: 'g1f3', pv: ['g1f3'], depth: 10 },
      { score: { type: 'cp', value: -20 }, bestMove: 'd1h5', pv: ['d1h5'], depth: 10 },
    ]
    const choice = pickCloneMove({
      fen,
      candidates,
      scout: makeScout({ archetype: 'early-queen', avgRating: 550 }),
      ply: 2,
      rng: () => 0.5,
    })
    expect(choice?.san).toBe('Qh5')
    expect(choice?.source).toBe('style')
  })
})

describe('pickWeaknessHunterMove', () => {
  it('deliberately plays the user’s nemesis opening reply against 1.e4', () => {
    const diagnosis: PlayerDiagnosis = {
      analyzedGames: 5,
      totalErrors: 6,
      totalHungPieces: 4,
      hungPieces: [{ piece: 'n', count: 4, share: 1 }],
      worstPiece: 'n',
      collapseBuckets: [],
      worstBucket: '6-10',
      openingReplies: [],
      nemesisReply: {
        key: 'e4-c5',
        color: 'white',
        games: 3,
        wins: 0,
        draws: 0,
        losses: 3,
        winRate: 0,
        blundersPerGame: 2,
        guideId: 'e4-responses',
        lineId: 'sicilian',
      },
    }

    const choice = pickWeaknessHunterMove({
      fen: AFTER_E4_FEN,
      candidates: [],
      diagnosis,
      ply: 1,
    })
    expect(choice).toMatchObject({
      uci: 'c7c5',
      san: 'c5',
      source: 'nemesis-opening',
    })
  })
})

describe('inspectUserSparringMove', () => {
  it('flags when the user puts a piece en prise (boşa koyma)', () => {
    // After 1.e4 d5, White blunders 2.Bc4?? leaving the bishop undefended to dxc4
    const fenBefore = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'
    const fenAfter = 'rnbqkbnr/ppp1pppp/8/3p4/2B1P3/8/PPPP1PPP/RNBQK1NR b KQkq - 1 2'
    const slip = inspectUserSparringMove({
      ply: 3,
      fenBefore,
      fenAfter,
      playedUci: 'f1c4',
      playedSan: 'Bc4',
      userColor: 'white',
      evalBefore: { score: { type: 'cp', value: 30 }, bestMove: 'e4d5', pv: ['e4d5'], depth: 10 },
      evalAfter: { score: { type: 'cp', value: 320 }, bestMove: 'd5c4', pv: ['d5c4'], depth: 10 },
      diagnosis: null,
      remainingSeconds: 32,
    })

    expect(slip).not.toBeNull()
    expect(slip?.kind).toBe('hung-piece')
    expect(slip?.threat?.targetPiece).toBe('b')
    expect(slip?.bestUci).toBe('e4d5')
    expect(slip?.punishUci).toBe('d5c4')
    expect(slip?.inTimeTrouble).toBe(true)
  })
})
