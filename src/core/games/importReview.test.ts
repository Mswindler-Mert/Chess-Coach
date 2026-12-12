import { describe, expect, it } from 'vitest'
import { fixtureGames } from '../../../tests/helpers'
import { parseImportedChessComPgn } from './importPgn'
import {
  chooseImportOwner,
  isImportTooLarge,
  MAX_IMPORT_TEXT_LENGTH,
  summarizeImport,
} from './importReview'

describe('isImportTooLarge', () => {
  it('accepts fields up to the limit and rejects longer ones', () => {
    const atLimit = 'x'.repeat(MAX_IMPORT_TEXT_LENGTH)
    expect(isImportTooLarge({ pgn: atLimit, tcn: atLimit })).toBe(false)
    expect(isImportTooLarge({})).toBe(false)
    for (const key of ['pgn', 'tcn', 'headers', 'timestamps'] as const) {
      expect(isImportTooLarge({ [key]: `${atLimit}x` })).toBe(true)
    }
  })
})

describe('chooseImportOwner', () => {
  it('prefers a synced account that played', () => {
    expect(chooseImportOwner({ white: 'Alice', black: 'Bob', knownAccounts: ['bob'] })).toEqual({
      owner: 'bob',
      color: 'black',
      match: 'known',
    })
    expect(
      chooseImportOwner({
        white: 'Alice',
        black: 'Bob',
        requested: 'alice',
        knownAccounts: ['bob', 'alice'],
      }),
    ).toEqual({ owner: 'alice', color: 'white', match: 'known' })
  })

  it('uses the requested name when it played but is not synced yet', () => {
    expect(chooseImportOwner({ white: 'Alice', black: 'Bob', requested: 'BOB' })).toEqual({
      owner: 'bob',
      color: 'black',
      match: 'requested',
    })
  })

  it('never links a game to an account that did not play in it', () => {
    expect(
      chooseImportOwner({
        white: 'Alice',
        black: 'Bob',
        requested: 'mswindler07',
        knownAccounts: ['mswindler07'],
      }),
    ).toEqual({ owner: 'alice', color: 'white', match: 'none' })
  })
})

describe('parseImportedChessComPgn owner', () => {
  const pgn = '[White "Alice"]\n[Black "Bob"]\n[Result "0-1"]\n\n1. f3 e5 2. g4 Qh4# 0-1'

  it("keeps another player's game under White, not under the requested account", () => {
    const game = parseImportedChessComPgn({
      pgn,
      ownerUsername: 'mswindler07',
      knownAccounts: ['mswindler07'],
    })
    expect(game.username).toBe('alice')
    expect(game.userColor).toBe('white')
    expect(game.outcome).toBe('loss')
  })

  it('rejects an oversized PGN', () => {
    const huge = `${pgn}\n{${'x'.repeat(MAX_IMPORT_TEXT_LENGTH)}}`
    expect(() => parseImportedChessComPgn({ pgn: huge })).toThrow(/too large/i)
  })
})

describe('summarizeImport', () => {
  it('describes the game from the board, not from the owner', () => {
    const raw = fixtureGames[1]! // Black (Mswindler07) wins by checkmate in 14 plies
    const game = parseImportedChessComPgn({ pgn: raw.pgn, ownerUsername: 'mswindler07' })
    const summary = summarizeImport(game)
    expect(summary.moves).toBe(7)
    expect(summary.result).toBe('0-1')
    expect(summary.white.username).toBe(game.white.username)
    expect(summary.black.username.toLowerCase()).toBe('mswindler07')
    expect(summary.timeClass).toBe('rapid')
    expect(summary.endTime).toBe(game.endTime)
  })

  it('reports a draw and an unknown move count', () => {
    const game = parseImportedChessComPgn({
      pgn: '[White "A"]\n[Black "B"]\n[Result "1/2-1/2"]\n\n1. e4 e5 1/2-1/2',
    })
    expect(summarizeImport(game).result).toBe('½-½')
    expect(summarizeImport({ ...game, plies: null }).moves).toBeNull()
  })
})
