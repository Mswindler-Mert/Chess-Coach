import { describe, expect, it } from 'vitest'
import type { Color, Game, Outcome } from '../games/model'
import { bookFenKey, buildBattlePlan, buildScoutProfile, invertGamesForRival } from './scout'

function makeRivalGame(
  id: string,
  rivalColor: Color,
  outcome: Outcome,
  pgn: string,
  resultCode = outcome === 'win' ? 'win' : 'resigned',
): Game {
  const rival = { username: 'Ahmet', rating: 550 }
  const opp = { username: 'Someone', rating: 540 }
  return {
    id,
    username: 'ahmet',
    url: `https://example.com/${id}`,
    timeClass: 'rapid',
    timeControl: '600',
    rated: true,
    endTime: 1_700_000_000_000,
    userColor: rivalColor,
    outcome,
    resultCode,
    endReason: resultCode,
    white: rivalColor === 'white' ? rival : opp,
    black: rivalColor === 'black' ? rival : opp,
    opening: null,
    plies: null,
    pgn,
  }
}

describe('buildScoutProfile', () => {
  it('detects an early-queen attacker, opening book, and battle plan', () => {
    const games = [
      makeRivalGame('1', 'white', 'win', '1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7#'),
      makeRivalGame('2', 'white', 'loss', '1. e4 e5 2. Qh5 Nc6 3. Bc4 g6 4. Qf3 Nf6', 'timeout'),
      makeRivalGame('3', 'black', 'loss', '1. e4 d5 2. exd5 Qxd5 3. Nc3 Qa5', 'timeout'),
      makeRivalGame('4', 'black', 'win', '1. e4 d5 2. Nf3 dxe4'),
    ]

    const profile = buildScoutProfile('Ahmet', games)
    expect(profile.games).toBe(4)
    expect(profile.archetype).toBe('early-queen')
    expect(profile.earlyQueenRate).toBeGreaterThanOrEqual(0.75)
    expect(profile.blackVsE4[0]).toMatchObject({
      san: 'd5',
      count: 2,
      share: 1,
      guideId: 'e4-responses',
      lineId: 'scandinavian',
    })
    expect(profile.weaknesses).toContain('overextends-queen')
    expect(profile.weaknesses).toContain('time-trouble')

    // Opening book stores Ahmet's 1.e4 as White and 1...d5 as Black
    const startKey = bookFenKey('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')
    expect(profile.openingBook[startKey]?.[0]).toMatchObject({ uci: 'e2e4', san: 'e4', count: 2 })

    const plan = buildBattlePlan(profile, null, null)
    expect(plan.map((p) => p.kind)).toContain('punish-early-queen')
    expect(plan.map((p) => p.kind)).toContain('prepare-e4-reply')
  })

  it('inverts head-to-head games from the user’s perspective into rival games', () => {
    const userGame: Game = {
      ...makeRivalGame('x', 'white', 'win', '1. e4 d5'),
      username: 'me',
      userColor: 'white',
      outcome: 'loss',
      resultCode: 'checkmated',
      endReason: 'checkmated',
      white: { username: 'Me', rating: 600 },
      black: { username: 'Ahmet', rating: 580 },
    }

    const inverted = invertGamesForRival('Ahmet', [userGame])
    expect(inverted).toHaveLength(1)
    expect(inverted[0]).toMatchObject({
      userColor: 'black',
      outcome: 'win',
      resultCode: 'win',
    })
  })
})
