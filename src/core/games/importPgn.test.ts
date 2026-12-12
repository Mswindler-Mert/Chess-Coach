import { describe, expect, it } from 'vitest'
import { fixtureGames } from '../../../tests/helpers'
import {
  extractChessComGameInfo,
  inferTimeClass,
  isImportedGameId,
  parseImportedChessComPgn,
  parsePgnHeaders,
} from './importPgn'

describe('importPgn', () => {
  it('extracts game id and kind from Chess.com URLs', () => {
    expect(extractChessComGameInfo('https://www.chess.com/game/live/185206581592')).toEqual({
      gameId: '185206581592',
      kind: 'live',
      canonicalUrl: 'https://www.chess.com/game/live/185206581592',
    })
    expect(
      extractChessComGameInfo('https://www.chess.com/analysis/game/daily/792403399?tab=review'),
    ).toEqual({
      gameId: '792403399',
      kind: 'daily',
      canonicalUrl: 'https://www.chess.com/game/daily/792403399',
    })
    expect(extractChessComGameInfo('https://www.chess.com/play/online')).toBeNull()
    expect(extractChessComGameInfo('https://lichess.org/abcdefgh')).toBeNull()
  })

  it('infers time classes using Chess.com thresholds', () => {
    expect(inferTimeClass('60')).toBe('bullet')
    expect(inferTimeClass('120+1')).toBe('bullet')
    expect(inferTimeClass('180')).toBe('blitz')
    expect(inferTimeClass('180+2')).toBe('blitz')
    expect(inferTimeClass('600')).toBe('rapid')
    expect(inferTimeClass('900+10')).toBe('rapid')
    expect(inferTimeClass('1/259200')).toBe('daily')
    expect(inferTimeClass('1800', 'daily')).toBe('daily')
  })

  it('parses headers and converts a finished Chess.com PGN into a Game record', () => {
    const raw = fixtureGames[1]! // Black wins by checkmate (Mswindler07 is Black)
    const headers = parsePgnHeaders(raw.pgn)
    expect(headers.White).toBe('OGET3555')
    expect(headers.Black).toBe('Mswindler07')

    const game = parseImportedChessComPgn({
      pgn: raw.pgn,
      ownerUsername: 'mswindler07',
    })
    expect(game.id).toBe('chesscom-185206717546')
    expect(isImportedGameId(game.id)).toBe(true)
    expect(game.username).toBe('mswindler07')
    expect(game.userColor).toBe('black')
    expect(game.outcome).toBe('win')
    expect(game.endReason).toBe('checkmated')
    expect(game.timeClass).toBe('rapid')
    expect(game.plies).toBe(14)
    expect(game.opening?.name).toBe('Three Knights Opening 3...Bc5')
  })

  it('rejects unfinished games and non-standard variants', () => {
    const ongoing = '[White "A"]\n[Black "B"]\n[Result "*"]\n\n1. e4 e5 *'
    expect(() => parseImportedChessComPgn({ pgn: ongoing })).toThrow(/finished/i)

    const chess960 =
      '[Variant "Chess960"]\n[White "A"]\n[Black "B"]\n[Result "1-0"]\n\n1. e4 e5 1-0'
    expect(() => parseImportedChessComPgn({ pgn: chess960 })).toThrow(/variant/i)
  })

  it('stores only an address rebuilt from a recognised Chess.com game link', () => {
    const pgn = (link: string) =>
      `[White "A"]\n[Black "B"]\n[Result "1-0"]\n[Link "${link}"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0`

    const fromLink = parseImportedChessComPgn({
      pgn: pgn('https://www.chess.com/game/live/123?ref=x'),
    })
    expect(fromLink.url).toBe('https://www.chess.com/game/live/123')

    const foreignParam = parseImportedChessComPgn({
      pgn: pgn('https://www.chess.com/game/live/123'),
      url: 'https://example.org/game/live/123',
    })
    expect(foreignParam.url).toBe('https://www.chess.com/game/live/123')

    const foreignOnly = parseImportedChessComPgn({ pgn: pgn('https://example.org/game/live/9') })
    expect(foreignOnly.url).toBe('')
  })
})
