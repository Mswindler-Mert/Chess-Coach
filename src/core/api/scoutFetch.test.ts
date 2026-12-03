import { describe, expect, it } from 'vitest'
import { fixtureGames, jsonResponse, lichessNdjson } from '../../../tests/helpers'
import { fetchScoutGames } from './scoutFetch'

describe('fetchScoutGames', () => {
  it('fetches recent Chess.com games for a scouted player without touching storage', async () => {
    const deps = {
      sleep: async () => undefined,
      fetch: async (url: string) => {
        if (url.endsWith('/archives')) {
          return jsonResponse({
            archives: ['https://api.chess.com/pub/player/mswindler07/games/2026-11'],
          })
        }
        return jsonResponse({ games: fixtureGames })
      },
    }

    const games = await fetchScoutGames('chesscom', 'mswindler07', deps)
    expect(games.length).toBeGreaterThan(0)
    expect(games[0]?.username).toBe('mswindler07')
  })

  it('fetches recent Lichess games for a scouted player', async () => {
    const deps = {
      sleep: async () => undefined,
      fetch: async () => new Response(lichessNdjson, { status: 200 }),
    }
    const games = await fetchScoutGames('lichess', 'thibault', deps)
    expect(games.length).toBeGreaterThan(0)
    expect(games[0]?.username).toBe('lichess:thibault')
  })
})
