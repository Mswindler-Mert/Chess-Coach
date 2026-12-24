import { describe, expect, it } from 'vitest'
import type { Game } from '../games/model'
import { OPENING_PLIES } from '../games/sanTokens'
import { OPENING_GUIDES } from './guides'
import { analyzeRepertoireDeviations } from './repertoire'

function makeGame(
  overrides: Partial<Game> & Pick<Game, 'id' | 'userColor' | 'outcome' | 'pgn'>,
): Game {
  return {
    username: 'mert',
    url: `https://www.chess.com/game/live/${overrides.id}`,
    timeClass: 'rapid',
    timeControl: '600',
    rated: true,
    endTime: overrides.endTime ?? 1_700_000_000_000,
    resultCode: overrides.outcome === 'win' ? 'win' : 'resigned',
    endReason: 'resigned',
    white: { username: 'mert', rating: 1200 },
    black: { username: 'opp', rating: 1200 },
    opening: overrides.opening ?? null,
    plies: null,
    ...overrides,
  }
}

describe('analyzeRepertoireDeviations', () => {
  it('reads games deeper than the longest guide line', () => {
    const longest = Math.max(...OPENING_GUIDES.flatMap((g) => g.lines.map((l) => l.moves.length)))
    expect(OPENING_PLIES).toBeGreaterThan(longest)
  })

  it('skips games with their own start position', () => {
    const game = makeGame({
      id: 'fen',
      userColor: 'white',
      outcome: 'win',
      pgn: '[SetUp "1"]\n[FEN "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKB1R w KQkq - 0 1"]\n\n1. e4 e5 2. Bc4 Nc6',
    })
    expect(analyzeRepertoireDeviations([game]).matchedGames).toBe(0)
  })

  it('detects user vs opponent first deviations by colour, aggregates win rate, and links to guide/line', () => {
    const games: Game[] = [
      // White Italian Game: user deviates on ply 7 (4.Nc3 instead of 4.c3 in Giuoco Piano) - loss
      makeGame({
        id: 'g1',
        userColor: 'white',
        outcome: 'loss',
        endTime: 1000,
        opening: { name: 'Italian Game', url: '' },
        pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. Nc3 Nf6',
      }),
      // Same user deviation on ply 7 (4.Nc3) - win -> count 2, winRate 0.5
      makeGame({
        id: 'g2',
        userColor: 'white',
        outcome: 'win',
        endTime: 2000,
        opening: { name: 'Italian Game', url: '' },
        pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. Nc3 d6',
      }),
      // White London System: opponent deviates on ply 4 (2...c5 instead of 2...Nf6/Bf5)
      makeGame({
        id: 'g3',
        userColor: 'white',
        outcome: 'win',
        endTime: 3000,
        opening: { name: 'London System', url: '' },
        pgn: '1. d4 d5 2. Bf4 h6 3. e3 Nf6',
      }),
      // Black Caro-Kann: user (Black) deviates on ply 4 (2...Nf6 instead of 2...d5)
      makeGame({
        id: 'g4',
        userColor: 'black',
        outcome: 'loss',
        endTime: 4000,
        opening: { name: 'Caro Kann Defense', url: '' },
        pgn: '1. e4 c6 2. d4 Nf6 3. Nc3 d5',
      }),
      // Unrelated opening (1. b3 e5) should not match any guide
      makeGame({
        id: 'g5',
        userColor: 'white',
        outcome: 'draw',
        endTime: 5000,
        pgn: '1. b3 e5 2. Bb2 Nc6',
      }),
    ]

    const report = analyzeRepertoireDeviations(games)
    expect(report.totalGames).toBe(5)
    expect(report.matchedGames).toBe(4)
    expect(report.userDeviationCount).toBe(3)
    expect(report.opponentDeviationCount).toBe(1)

    const topUser = report.topUserDeviations[0]!
    expect(topUser.guideId).toBe('italian')
    expect(topUser.lineId).toBe('giuoco-piano')
    expect(topUser.studyKey).toBe('italian:giuoco-piano')
    expect(topUser.deviationPly).toBe(7)
    expect(topUser.deviator).toBe('user')
    expect(topUser.playedSan).toBe('Nc3')
    expect(topUser.expectedSan).toBe('c3')
    expect(topUser.count).toBe(2)
    expect(topUser.winRate).toBeCloseTo(0.5)

    const blackMatch = report.matches.find((m) => m.gameId === 'g4')!
    expect(blackMatch.guideId).toBe('caro-kann')
    expect(blackMatch.deviationPly).toBe(4)
    expect(blackMatch.deviator).toBe('user')
    expect(blackMatch.playedSan).toBe('Nf6')
    expect(blackMatch.expectedSan).toBe('d5')

    const oppCluster = report.topOpponentDeviations[0]!
    expect(oppCluster.guideId).toBe('london')
    expect(oppCluster.deviator).toBe('opponent')
    expect(oppCluster.deviationPly).toBe(4)
    expect(oppCluster.playedSan).toBe('h6')
  })

  it('counts completed in-book games without reporting false deviations', () => {
    const inBook = makeGame({
      id: 'book1',
      userColor: 'white',
      outcome: 'win',
      pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. d3 Bc5 5. O-O',
    })
    const report = analyzeRepertoireDeviations([inBook])
    expect(report.matchedGames).toBe(1)
    expect(report.completedBookGames).toBe(1)
    expect(report.matches[0]?.deviationPly).toBeNull()
    expect(report.matches[0]?.deviator).toBeNull()
    expect(report.topUserDeviations).toHaveLength(0)
  })
})
