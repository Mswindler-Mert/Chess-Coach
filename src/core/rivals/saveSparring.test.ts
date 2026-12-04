import { describe, expect, it } from 'vitest'
import { buildReplay } from '../games/replay'
import { buildSparringGameRecord, formatPgnClock, isSparringGameId } from './saveSparring'

describe('saveSparring', () => {
  it('builds a valid Game record with clocks that buildReplay parses cleanly', () => {
    const game = buildSparringGameRecord({
      id: 'sparring-123',
      ownerUsername: 'mswindler07',
      botName: 'Ahmet (İkiz)',
      botRating: 650,
      userColor: 'white',
      outcome: 'win',
      endReason: 'checkmated',
      moves: [
        { san: 'e4', clockSeconds: 298 },
        { san: 'e5', clockSeconds: 295 },
        { san: 'Qh5', clockSeconds: 290 },
      ],
      timeClass: 'blitz',
      timeControl: '300',
      endTime: 1_700_000_000_000,
    })

    expect(isSparringGameId(game.id)).toBe(true)
    expect(game.username).toBe('mswindler07')
    expect(game.outcome).toBe('win')
    expect(game.plies).toBe(3)

    const replay = buildReplay(game.pgn)
    expect(replay.moves.map((m) => m.san)).toEqual(['e4', 'e5', 'Qh5'])
    expect(replay.moves[0]?.clockSeconds).toBe(298)
    expect(replay.moves[1]?.clockSeconds).toBe(295)
    expect(replay.moves[2]?.clockSeconds).toBe(290)
  })

  it('supports custom scenario FEN positions for saved recovery matches', () => {
    const customFen = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 2 3'
    const game = buildSparringGameRecord({
      id: 'sparring-fen-1',
      ownerUsername: 'mswindler07',
      botName: 'Zayıflık Avcısı',
      botRating: 700,
      userColor: 'white',
      outcome: 'loss',
      endReason: 'resigned',
      startFen: customFen,
      moves: [{ san: 'c3' }, { san: 'Nf6' }],
      endTime: 1_700_000_000_000,
    })

    const replay = buildReplay(game.pgn)
    expect(replay.startFen).toBe(customFen)
    expect(replay.moves.map((m) => m.san)).toEqual(['c3', 'Nf6'])
  })

  it('formats PGN clock tags cleanly', () => {
    expect(formatPgnClock(45)).toBe('0:00:45')
    expect(formatPgnClock(302)).toBe('0:05:02')
  })
})
