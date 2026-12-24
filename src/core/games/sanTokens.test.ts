import { describe, expect, it } from 'vitest'
import { fixtureGames, lichessNdjson } from '../../../tests/helpers'
import { buildReplay } from './replay'
import { bareSan, isStandardStart, openingSans, pgnSans } from './sanTokens'

const lichessPgns = lichessNdjson
  .trim()
  .split('\n')
  .map((line) => (JSON.parse(line) as { pgn: string }).pgn)

describe('pgnSans', () => {
  it('reads the same moves as chess.js in every fixture game', () => {
    const pgns = [...fixtureGames.map((g) => g.pgn ?? ''), ...lichessPgns]
    let compared = 0
    for (const pgn of pgns) {
      let expected: string[]
      try {
        expected = buildReplay(pgn).moves.map((m) => bareSan(m.san))
      } catch {
        continue // Odds chess and other variants chess.js cannot replay.
      }
      expect(pgnSans(pgn)).toEqual(expected)
      compared++
    }
    expect(compared).toBeGreaterThan(8)
  })

  it('skips comments, variations, numbers and results', () => {
    const pgn =
      '[Event "a4 Nf3"]\n[White "e4"]\n\n1. e4 {best e5?} e5 (1... c5 2. Nf3 (2. c3 d5) d6) 2. Nf3! $1 Nc6 ; Bb5\n3. O-O-O b8=Q+ 4. exd8=N# O-O 1-0'
    expect(pgnSans(pgn)).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'O-O-O', 'b8=Q', 'exd8=N', 'O-O'])
  })

  it('stops early when asked to', () => {
    expect(pgnSans('1. e4 e5 2. Nf3 Nc6', 3)).toEqual(['e4', 'e5', 'Nf3'])
    expect(pgnSans('')).toEqual([])
  })

  it('reads a game only once', () => {
    const game = { pgn: '1. e4 e5' }
    expect(openingSans(game)).toBe(openingSans(game))
  })

  it('knows games with their own start position', () => {
    expect(isStandardStart('[Event "x"]\n\n1. e4')).toBe(true)
    expect(isStandardStart('[SetUp "1"]\n[FEN "8/8/8/8/8/8/8/K1k5 w - - 0 1"]\n\n1. Ka2')).toBe(
      false,
    )
  })
})
