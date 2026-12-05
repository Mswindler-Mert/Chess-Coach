import { describe, expect, it } from 'vitest'
import type { GameAnalysis, MoveAnalysis } from '../analysis/types'
import type { Color, Game, Outcome } from '../games/model'
import { analyzeHeadToHead, listFrequentRivals } from './headToHead'

function makeGame(
  id: string,
  oppName: string,
  oppRating: number,
  userColor: Color,
  outcome: Outcome,
  endTime: number,
  pgn: string,
): Game {
  const me = { username: 'me', rating: 600 }
  const opp = { username: oppName, rating: oppRating }
  return {
    id,
    username: 'me',
    url: `https://example.com/${id}`,
    timeClass: 'blitz',
    timeControl: '180',
    rated: true,
    endTime,
    userColor,
    outcome,
    resultCode: outcome === 'win' ? 'win' : 'checkmated',
    endReason: 'checkmated',
    white: userColor === 'white' ? me : opp,
    black: userColor === 'black' ? me : opp,
    opening: null,
    plies: 6,
    pgn,
  }
}

function makeBlunderAnalysis(ply: number, color: Color, san: string): GameAnalysis {
  const move: MoveAnalysis = {
    ply,
    color,
    uci: 'f1c4',
    san,
    winBefore: 55,
    winAfter: 15,
    loss: 40,
    moveClass: 'blunder',
    phase: 'opening',
  }
  return {
    positions: [
      { score: { type: 'cp', value: 20 }, bestMove: 'e4d5', pv: ['e4d5'], depth: 12 },
      { score: { type: 'cp', value: -20 }, bestMove: 'd7d5', pv: ['d7d5'], depth: 12 },
      { score: { type: 'cp', value: 25 }, bestMove: 'e4d5', pv: ['e4d5'], depth: 12 },
      { score: { type: 'cp', value: 350 }, bestMove: 'd5c4', pv: ['d5c4'], depth: 12 },
    ],
    moves: [
      {
        ply: 1,
        color: 'white',
        uci: 'e2e4',
        san: 'e4',
        winBefore: 50,
        winAfter: 52,
        loss: 0,
        moveClass: 'best',
        phase: 'opening',
      },
      {
        ply: 2,
        color: 'black',
        uci: 'd7d5',
        san: 'd5',
        winBefore: 48,
        winAfter: 50,
        loss: 0,
        moveClass: 'good',
        phase: 'opening',
      },
      move,
    ],
    summary: {
      white: { inaccuracy: 0, mistake: 0, blunder: color === 'white' ? 1 : 0 },
      black: { inaccuracy: 0, mistake: 0, blunder: color === 'black' ? 1 : 0 },
    },
  }
}

describe('listFrequentRivals', () => {
  it('groups opponents case-insensitively and sorts by game count', () => {
    const games = [
      makeGame('1', 'Ahmet', 550, 'white', 'win', 1000, '1. e4 e5'),
      makeGame('2', 'ahmet', 565, 'black', 'loss', 2000, '1. e4 e5'),
      makeGame('3', 'Ahmet', 570, 'white', 'loss', 3000, '1. e4 d5'),
      makeGame('4', 'SoloGuy', 600, 'white', 'win', 4000, '1. d4 d5'),
      makeGame('5', 'Zeynep', 700, 'white', 'win', 2500, '1. e4 c5'),
      makeGame('6', 'Zeynep', 710, 'black', 'draw', 3500, '1. d4 d5'),
    ]

    const rivals = listFrequentRivals(games, 2)
    expect(rivals.map((r) => r.key)).toEqual(['ahmet', 'zeynep'])
    expect(rivals[0]).toMatchObject({
      username: 'Ahmet',
      latestRating: 570,
      games: 3,
      wins: 1,
      losses: 2,
      draws: 0,
    })
    expect(rivals[0]?.asWhite).toMatchObject({ games: 2, wins: 1, losses: 1 })
    expect(rivals[0]?.asBlack).toMatchObject({ games: 1, wins: 0, losses: 1 })
  })
})

describe('analyzeHeadToHead', () => {
  it('isolates diagnosis and critical blunders made specifically against that rival', () => {
    const g1 = makeGame('g1', 'Ahmet', 580, 'white', 'loss', 2000, '1. e4 d5 2. Bc4 dxc4')
    const g2 = makeGame(
      'g2',
      'Other',
      600,
      'white',
      'loss',
      3000,
      '1. e4 e5 2. Qh5 Nc6 3. Qxf7+ Kxf7',
    )
    const analyses = new Map<string, GameAnalysis>([['g1', makeBlunderAnalysis(3, 'white', 'Bc4')]])

    const report = analyzeHeadToHead('ahmet', [g1, g2], analyses)
    expect(report).not.toBeNull()
    expect(report?.games).toBe(1)
    expect(report?.analyzedGames).toBe(1)
    expect(report?.myAccuracy).not.toBeNull()
    expect(report?.rivalAccuracy).not.toBeNull()
    expect(report?.diagnosis.worstPiece).toBe('b')
    expect(report?.criticalMoments[0]).toMatchObject({
      gameId: 'g1',
      ply: 3,
      moveNumber: 2,
      san: 'Bc4',
      loss: 40,
    })
  })
})
