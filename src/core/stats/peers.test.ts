import { describe, expect, it } from 'vitest'
import type { Motif } from '../analysis/motifs'
import type { GameAnalysis, MoveAnalysis, MoveClass } from '../analysis/types'
import type { Color } from '../games/model'
import { compareWithPeers, type PeerGameInput } from './peers'

function makeMove(ply: number, color: Color, moveClass: MoveClass): MoveAnalysis {
  return {
    ply,
    color,
    uci: 'e2e4',
    san: 'e4',
    winBefore: 50,
    winAfter: moveClass === 'blunder' ? 15 : moveClass === 'mistake' ? 28 : 50,
    loss: moveClass === 'blunder' ? 35 : moveClass === 'mistake' ? 22 : 0,
    moveClass,
    phase: 'middlegame',
  }
}

function makeEntry({
  userColor = 'white',
  whiteBlunders = 0,
  blackBlunders = 0,
  moves = [],
  motifs = [],
  accuracy,
}: {
  userColor?: Color
  whiteBlunders?: number
  blackBlunders?: number
  moves?: MoveAnalysis[]
  motifs?: Motif[][]
  accuracy?: Record<Color, number | null>
}): PeerGameInput {
  const analysis: Pick<GameAnalysis, 'moves' | 'positions' | 'summary'> = {
    moves,
    positions: [],
    summary: {
      white: { inaccuracy: 0, mistake: 0, blunder: whiteBlunders },
      black: { inaccuracy: 0, mistake: 0, blunder: blackBlunders },
    },
  }
  return { userColor, analysis, motifs, accuracy }
}

describe('compareWithPeers', () => {
  it('returns empty metrics and null verdict for no games', () => {
    expect(compareWithPeers([])).toEqual({
      games: 0,
      you: { blundersPerGame: 0, hungPerGame: 0, accuracy: null },
      opponents: { blundersPerGame: 0, hungPerGame: 0, accuracy: null },
      blunderDelta: 0,
      hungDelta: 0,
      accuracyDelta: null,
      verdict: null,
    })
  })

  it('compares blunders, hung pieces and accuracy across games with mixed user colours', () => {
    const game1 = makeEntry({
      userColor: 'white',
      whiteBlunders: 3,
      blackBlunders: 1,
      moves: [
        makeMove(1, 'white', 'blunder'),
        makeMove(2, 'black', 'blunder'),
        makeMove(3, 'white', 'mistake'),
        makeMove(4, 'black', 'inaccuracy'), // inaccuracy hanging-piece is not counted as serious
      ],
      motifs: [['hanging-piece'], ['hanging-piece'], ['hanging-piece'], ['hanging-piece']],
      accuracy: { white: 60, black: 74 },
    })
    const game2 = makeEntry({
      userColor: 'black',
      whiteBlunders: 3,
      blackBlunders: 1,
      moves: [makeMove(1, 'white', 'blunder'), makeMove(2, 'black', 'blunder')],
      motifs: [['hanging-piece'], ['hanging-piece']],
      accuracy: { white: 66, black: 80 },
    })

    const res = compareWithPeers([game1, game2])
    expect(res.games).toBe(2)
    // User: (3 + 1) / 2 = 2 blunders; Opponents: (1 + 3) / 2 = 2 blunders
    expect(res.you.blundersPerGame).toBe(2)
    expect(res.opponents.blundersPerGame).toBe(2)
    // User hung: (2 + 1) / 2 = 1.5; Opponents hung: (1 + 1) / 2 = 1.0
    expect(res.you.hungPerGame).toBe(1.5)
    expect(res.opponents.hungPerGame).toBe(1)
    expect(res.hungDelta).toBe(0.5)
    // User accuracy: (60 + 80) / 2 = 70; Opponents accuracy: (74 + 66) / 2 = 70
    expect(res.you.accuracy).toBe(70)
    expect(res.opponents.accuracy).toBe(70)
    expect(res.accuracyDelta).toBe(0)
    expect(res.verdict).toBe('hung-worse')
  })

  it('selects appropriate verdicts across performance profiles', () => {
    const betterHung = compareWithPeers([
      makeEntry({
        whiteBlunders: 1,
        blackBlunders: 2,
        moves: [makeMove(1, 'black', 'blunder'), makeMove(2, 'black', 'blunder')],
        motifs: [['hanging-piece'], ['hanging-piece']],
        accuracy: { white: 75, black: 70 },
      }),
    ])
    expect(betterHung.verdict).toBe('hung-better')

    const blundersWorse = compareWithPeers([
      makeEntry({
        whiteBlunders: 3,
        blackBlunders: 1,
        accuracy: { white: 70, black: 70 },
      }),
    ])
    expect(blundersWorse.verdict).toBe('blunders-worse')

    const accuracyWorse = compareWithPeers([
      makeEntry({
        whiteBlunders: 1,
        blackBlunders: 1,
        accuracy: { white: 62, black: 70 },
      }),
    ])
    expect(accuracyWorse.verdict).toBe('accuracy-worse')

    const ahead = compareWithPeers([
      makeEntry({
        whiteBlunders: 1,
        blackBlunders: 1,
        accuracy: { white: 78, black: 70 },
      }),
    ])
    expect(ahead.verdict).toBe('ahead')

    const even = compareWithPeers([
      makeEntry({
        whiteBlunders: 1,
        blackBlunders: 1,
        accuracy: { white: 70, black: 71 },
      }),
    ])
    expect(even.verdict).toBe('even')
  })
})
