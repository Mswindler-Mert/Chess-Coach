import { describe, expect, it } from 'vitest'
import { fixtureGames } from '../../../tests/helpers'
import { buildReplay } from './replay'
import { buildPgnFromTcn, decodeTcnMoves } from './tcn'

describe('tcn', () => {
  it('decodes every move in every standard Chess.com fixture game identically to its PGN', () => {
    for (const raw of fixtureGames) {
      if (!raw.tcn || raw.rules !== 'chess') continue
      const expected = buildReplay(raw.pgn)
      const decoded = decodeTcnMoves(raw.tcn)
      expect(decoded).toHaveLength(expected.moves.length)

      const rebuiltPgn = buildPgnFromTcn({
        tcn: raw.tcn,
        headers: {
          White: raw.white.username,
          Black: raw.black.username,
          Result: '1-0',
        },
      })
      const actual = buildReplay(rebuiltPgn)
      expect(actual.moves.map((m) => m.uci)).toEqual(expected.moves.map((m) => m.uci))
      expect(actual.moves.map((m) => m.san)).toEqual(expected.moves.map((m) => m.san))
    }
  })

  it('decodes pawn promotion moves accurately', () => {
    // From fixture game 136368350772: d7d8=Q encoded as "Z~"
    const promoOnly = decodeTcnMoves('Z~')
    expect(promoOnly).toEqual([{ from: 'd7', to: 'd8', promotion: 'q' }])
  })

  it('includes clock comments when moveTimestamps are supplied', () => {
    const pgn = buildPgnFromTcn({
      tcn: 'mC0K',
      headers: { White: 'Alice', Black: 'Bob', Result: '*' },
      timestamps: '1800,1795',
    })
    const replay = buildReplay(pgn)
    expect(replay.moves.map((m) => m.san)).toEqual(['e4', 'e5'])
    expect(replay.moves.map((m) => m.clockSeconds)).toEqual([180, 179.5])
  })

  it('rejects odd-length, drop, or invalid TCN strings', () => {
    expect(() => decodeTcnMoves('abc')).toThrow(/length/i)
    expect(() => decodeTcnMoves('m?a*')).toThrow(/drop/i)
    expect(() => decodeTcnMoves('a\u0000')).toThrow(/invalid/i)
  })
})
