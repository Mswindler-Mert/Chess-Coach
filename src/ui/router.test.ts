import { describe, expect, it, vi } from 'vitest'
import { desktopRoute, parseRoute, redirect, routeHref, type Route } from './router'

describe('router', () => {
  const routes: Route[] = [
    { name: 'home' },
    { name: 'overview', username: 'mswindler07' },
    { name: 'games', username: 'mswindler07' },
    { name: 'history', username: 'mswindler07' },
    { name: 'history', username: 'mswindler07', id: 'abc' },
    { name: 'more', username: 'mswindler07' },
    { name: 'settings', username: 'mswindler07' },
    { name: 'rivals', username: 'mswindler07' },
    { name: 'rivals', username: 'mswindler07', rival: 'ahmet' },
    {
      name: 'rivals',
      username: 'mswindler07',
      tab: 'nemesis',
      fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 2 3',
      color: 'white',
    },
    { name: 'game', username: 'mswindler07', id: 'abc' },
    { name: 'game', username: 'mswindler07', id: 'abc', ply: 17 },
    { name: 'game', username: 'mswindler07', id: 'abc', analyze: true },
    {
      name: 'import',
      gameId: '185206581592',
      username: 'mswindler07',
      url: 'https://www.chess.com/game/live/185206581592',
      analyze: true,
    },
    { name: 'import', pgn: '1. e4 e5 1-0', analyze: false },
    { name: 'puzzles', username: 'mswindler07' },
    { name: 'puzzles', username: 'mswindler07', focus: 'endgame' },
    { name: 'pack', username: 'mswindler07' },
    { name: 'pack', username: 'mswindler07', theme: 'fork' },
    { name: 'dashboard', username: 'mswindler07' },
    { name: 'openings', username: 'mswindler07' },
    { name: 'openings', username: 'mswindler07', guide: 'e4-responses' },
    { name: 'openings', username: 'mswindler07', guide: 'e4-responses', line: 'scandinavian' },
    { name: 'hanging', username: 'mswindler07' },
    { name: 'hanging', username: 'mswindler07', mode: 'reflex' },
    { name: 'hanging', username: 'mswindler07', mode: 'check' },
    { name: 'mates', username: 'mswindler07' },
    { name: 'journey' },
    { name: 'kids' },
    { name: 'kids', view: 'start' },
    { name: 'kids', view: 'map' },
    { name: 'kids', view: 'stop', id: 'rook-bishop' },
    { name: 'kids', view: 'star', id: 'knight' },
    { name: 'kids', view: 'game', id: 'pawn-war' },
    { name: 'kids', view: 'look', id: '6-52' },
    { name: 'kids', view: 'challenge' },
    { name: 'kids', view: 'challenge', id: '6-52-31' },
    { name: 'vision', username: 'mswindler07' },
    { name: 'tactics', username: 'mswindler07' },
    { name: 'tactics', username: 'mswindler07', guide: 'fork-escape' },
    { name: 'tactics', username: 'mswindler07', guide: 'fork-escape', line: 'guard-fork-square' },
    { name: 'videos', username: 'mswindler07' },
    { name: 'videos', username: 'mswindler07', request: 'abc_DEF-123' },
    { name: 'videos', username: 'mswindler07', lesson: 'yt-abc_DEF-123' },
    { name: 'videos', username: 'mswindler07', lesson: 'club-legal-mate', role: 'refute' },
    { name: 'endgames', username: 'mswindler07' },
    { name: 'endgames', username: 'mswindler07', lesson: 'lucena' },
    { name: 'endgames', username: 'mswindler07', lesson: 'abc-123:57' },
  ]

  it('round-trips every route through its hash', () => {
    for (const route of routes) expect(parseRoute(routeHref(route))).toEqual(route)
  })

  it('ignores an invalid ply', () => {
    expect(parseRoute('#/u/x/game/abc/zero')).toEqual({ name: 'game', username: 'x', id: 'abc' })
    expect(parseRoute('#/u/x/game/abc/0')).toEqual({ name: 'game', username: 'x', id: 'abc' })
  })

  it('ignores an invalid pack theme', () => {
    expect(parseRoute('#/u/x/pack/notATheme')).toEqual({ name: 'pack', username: 'x' })
  })

  it('falls back to home on a malformed percent-escape', () => {
    expect(parseRoute('#/u/%E0%A4%A')).toEqual({ name: 'home' })
    expect(parseRoute('#/u/x/game/%')).toEqual({ name: 'home' })
  })
})

describe('desktopRoute', () => {
  const username = 'mswindler07'

  it('opens phone-only screens as the closest full page', () => {
    expect(desktopRoute({ name: 'history', username })).toEqual({ name: 'games', username })
    expect(desktopRoute({ name: 'history', username, id: 'abc' })).toEqual({
      name: 'game',
      username,
      id: 'abc',
    })
    expect(desktopRoute({ name: 'more', username })).toEqual({ name: 'overview', username })
    expect(desktopRoute({ name: 'settings', username })).toEqual({ name: 'overview', username })
  })

  it('leaves every other route alone', () => {
    const route: Route = { name: 'puzzles', username, focus: 'endgame' }
    expect(desktopRoute(route)).toBe(route)
  })
})

describe('redirect', () => {
  it('replaces the current location with the route hash', () => {
    const replace = vi.fn<(href: string) => void>()
    const history = { state: { entry: true }, replaceState: vi.fn<(state: unknown) => void>() }
    vi.stubGlobal('window', { location: { replace }, history })
    try {
      redirect({ name: 'pack', username: 'mswindler07', theme: 'endgame' })
      redirect({ name: 'pack', username: 'mswindler07' })
      expect(replace.mock.calls).toEqual([
        ['#/u/mswindler07/pack/endgame'],
        ['#/u/mswindler07/pack'],
      ])
      // The mark of the first page stays with its place in the history.
      expect(history.replaceState).toHaveBeenLastCalledWith({ entry: true }, '')
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
