import { describe, expect, it } from 'vitest'
import '../extension/shared.js'
import { parseRoute } from '../src/ui/router'

interface BridgeApi {
  DEFAULT_APP_URL: string
  parseChessComGameUrl: (url: string) => {
    gameId: string
    kind: string
    isAnalysisPage: boolean
    canonicalUrl: string
  } | null
  evaluateGamePageSafety: (args: {
    url: string
    hasActiveControls: boolean
    hasFinishedIndicator: boolean
  }) => { state: string; gameInfo: unknown }
  isFinishedCallbackPayload: (payload: unknown) => boolean
  isAllowedAppBaseUrl: (url: string) => boolean
  normalizeAppBaseUrl: (url: string) => string
  buildChessCoachImportUrl: (args: Record<string, unknown>) => string
  buildDomPgn: (args: {
    whiteName: string
    blackName: string
    whiteRating?: number
    blackRating?: number
    result: string
    moves: string[]
    url?: string
  }) => string
}

const bridge = (globalThis as unknown as { ChessCoachBridge: BridgeApi }).ChessCoachBridge

describe('Chess.com extension Fair Play & URL bridge', () => {
  it('blocks live games whenever active controls are present, even on a game URL', () => {
    expect(
      bridge.evaluateGamePageSafety({
        url: 'https://www.chess.com/game/live/185206581592',
        hasActiveControls: true,
        hasFinishedIndicator: true,
      }).state,
    ).toBe('live-active')

    expect(
      bridge.evaluateGamePageSafety({
        url: 'https://www.chess.com/game/live/185206581592',
        hasActiveControls: false,
        hasFinishedIndicator: false,
      }).state,
    ).toBe('unknown')

    expect(
      bridge.evaluateGamePageSafety({
        url: 'https://www.chess.com/play/online',
        hasActiveControls: false,
        hasFinishedIndicator: false,
      }).state,
    ).toBe('not-game')
  })

  it('allows finished game pages and analysis pages when active controls are absent', () => {
    expect(
      bridge.evaluateGamePageSafety({
        url: 'https://www.chess.com/game/live/185206581592',
        hasActiveControls: false,
        hasFinishedIndicator: true,
      }).state,
    ).toBe('finished')

    expect(
      bridge.evaluateGamePageSafety({
        url: 'https://www.chess.com/analysis/game/live/185206581592?tab=review',
        hasActiveControls: false,
        hasFinishedIndicator: false,
      }).state,
    ).toBe('finished')
  })

  it('rejects unfinished callback payloads and variants', () => {
    expect(
      bridge.isFinishedCallbackPayload({
        game: { isFinished: false, pgnHeaders: { Result: '*' } },
      }),
    ).toBe(false)

    expect(
      bridge.isFinishedCallbackPayload({
        game: { isFinished: true, pgnHeaders: { Result: '*', Variant: 'Standard' } },
      }),
    ).toBe(false)

    expect(
      bridge.isFinishedCallbackPayload({
        game: { isFinished: true, pgnHeaders: { Result: '1-0', Variant: 'Chess960' } },
      }),
    ).toBe(false)

    expect(
      bridge.isFinishedCallbackPayload({
        game: { isFinished: true, pgnHeaders: { Result: '1-0' } },
      }),
    ).toBe(true)
  })

  it('builds a Chess-Coach #/import URL that round-trips through parseRoute', () => {
    const pgn = bridge.buildDomPgn({
      whiteName: 'Alice',
      blackName: 'Bob',
      whiteRating: 800,
      blackRating: 790,
      result: '1-0',
      moves: ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#'],
      url: 'https://www.chess.com/game/live/999999',
    })
    const url = bridge.buildChessCoachImportUrl({
      appBaseUrl: bridge.DEFAULT_APP_URL,
      gameId: '999999',
      url: 'https://www.chess.com/game/live/999999',
      username: 'Alice',
      pgn,
    })

    const hash = url.slice(url.indexOf('#'))
    const route = parseRoute(hash)
    expect(route).toEqual({
      name: 'import',
      gameId: '999999',
      url: 'https://www.chess.com/game/live/999999',
      username: 'Alice',
      pgn,
      analyze: true,
    })
  })

  it('accepts only https or local http app addresses', () => {
    for (const ok of [
      'https://mswindler-mert.github.io/Chess-Coach/',
      'https://example.org/app',
      'http://localhost:5173/Chess-Coach/',
      'http://127.0.0.1:4173/',
    ]) {
      expect(bridge.isAllowedAppBaseUrl(ok)).toBe(true)
    }
    for (const bad of [
      'http://example.org/',
      'http://localhost.example.org/',
      'javascript:alert(1)',
      'data:text/html,hi',
      'ftp://localhost/',
      'https://user:pass@example.org/',
      'not a url',
      '',
    ]) {
      expect(bridge.isAllowedAppBaseUrl(bad)).toBe(false)
    }
  })

  it('falls back to the default app address for rejected input', () => {
    expect(bridge.normalizeAppBaseUrl('http://example.org/app')).toBe(bridge.DEFAULT_APP_URL)
    expect(bridge.normalizeAppBaseUrl('javascript:alert(1)')).toBe(bridge.DEFAULT_APP_URL)
    expect(bridge.normalizeAppBaseUrl('')).toBe(bridge.DEFAULT_APP_URL)
    expect(bridge.normalizeAppBaseUrl('http://localhost:5173/Chess-Coach#/x')).toBe(
      'http://localhost:5173/Chess-Coach/',
    )
    expect(bridge.normalizeAppBaseUrl('https://example.org/app')).toBe('https://example.org/app/')
  })
})
