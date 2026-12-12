;(function (root) {
  const DEFAULT_APP_URL = 'https://mswindler-mert.github.io/Chess-Coach/'
  const LOCAL_APP_URL = 'http://localhost:5173/Chess-Coach/'
  const FINISHED_RESULTS = new Set(['1-0', '0-1', '1/2-1/2'])

  function parseChessComGameUrl(rawUrl) {
    let parsed
    try {
      parsed = new URL(rawUrl)
    } catch {
      return null
    }
    if (!/(^|\.)chess\.com$/i.test(parsed.hostname)) return null

    const path = parsed.pathname
    const isAnalysisPage = /^\/analysis\/game\//i.test(path)

    const typedMatch = path.match(/^\/(?:analysis\/)?game\/(live|daily)\/(\d+)(?:\/|$)/i)
    if (typedMatch) {
      const kind = typedMatch[1].toLowerCase() === 'daily' ? 'daily' : 'live'
      const gameId = typedMatch[2]
      return {
        gameId,
        kind,
        isAnalysisPage,
        canonicalUrl: `https://www.chess.com/game/${kind}/${gameId}`,
      }
    }

    const legacyLive = path.match(/^\/live\/game\/(\d+)(?:\/|$)/i)
    if (legacyLive) {
      const gameId = legacyLive[1]
      return {
        gameId,
        kind: 'live',
        isAnalysisPage: false,
        canonicalUrl: `https://www.chess.com/game/live/${gameId}`,
      }
    }

    const genericMatch = path.match(/^\/game\/(\d+)(?:\/|$)/i)
    if (genericMatch) {
      const gameId = genericMatch[1]
      return {
        gameId,
        kind: 'unknown',
        isAnalysisPage: false,
        canonicalUrl: `https://www.chess.com/game/${gameId}`,
      }
    }

    return null
  }

  /**
   * Fair-play guard: active game controls ALWAYS force `live-active`.
   * Only returns `finished` when no active controls exist and a finished indicator is present.
   */
  function evaluateGamePageSafety({ url, hasActiveControls, hasFinishedIndicator }) {
    const gameInfo = parseChessComGameUrl(url)
    if (!gameInfo) {
      return { state: 'not-game', gameInfo: null }
    }
    if (hasActiveControls) {
      return { state: 'live-active', gameInfo }
    }
    if (gameInfo.isAnalysisPage || hasFinishedIndicator) {
      return { state: 'finished', gameInfo }
    }
    return { state: 'unknown', gameInfo }
  }

  function isFinishedCallbackPayload(payload) {
    const game = payload && payload.game
    if (!game || game.isFinished !== true) return false
    const headers = game.pgnHeaders
    if (!headers || !FINISHED_RESULTS.has(String(headers.Result || '').trim())) return false
    const variant = String(headers.Variant || '')
      .trim()
      .toLowerCase()
    if (variant && variant !== 'standard' && variant !== 'chess') return false
    return true
  }

  const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1'])

  /** Only https sites, or plain http on this computer (local development). */
  function isAllowedAppBaseUrl(rawBase) {
    let parsed
    try {
      parsed = new URL(String(rawBase || '').trim())
    } catch {
      return false
    }
    if (parsed.username || parsed.password) return false
    if (parsed.protocol === 'https:') return true
    return parsed.protocol === 'http:' && LOCAL_HOSTS.has(parsed.hostname)
  }

  function normalizeAppBaseUrl(rawBase) {
    const trimmed = String(rawBase || '').trim()
    const withoutHash = trimmed.split('#')[0]
    if (!withoutHash || !isAllowedAppBaseUrl(withoutHash)) return DEFAULT_APP_URL
    return withoutHash.endsWith('/') ? withoutHash : `${withoutHash}/`
  }

  function buildChessCoachImportUrl({
    appBaseUrl,
    gameId,
    url,
    username,
    pgn,
    tcn,
    headers,
    timestamps,
    analyze = true,
  }) {
    const base = normalizeAppBaseUrl(appBaseUrl)
    const params = new URLSearchParams()
    if (gameId) params.set('gameId', String(gameId))
    if (url) params.set('url', String(url))
    if (username) params.set('username', String(username))
    if (pgn) params.set('pgn', String(pgn))
    if (tcn) params.set('tcn', String(tcn))
    if (headers && typeof headers === 'object') {
      params.set('headers', JSON.stringify(headers))
    } else if (typeof headers === 'string' && headers.trim()) {
      params.set('headers', headers.trim())
    }
    if (timestamps) params.set('timestamps', String(timestamps))
    if (analyze === false) params.set('analyze', '0')
    return `${base}#/import?${params.toString()}`
  }

  function buildDomPgn({ whiteName, blackName, whiteRating, blackRating, result, moves, url }) {
    if (!FINISHED_RESULTS.has(result) || !Array.isArray(moves) || moves.length === 0) {
      return ''
    }
    const clean = (s) => String(s || '').replace(/"/g, '')
    const headers = [
      `[Event "Live Chess"]`,
      `[Site "Chess.com"]`,
      `[White "${clean(whiteName || 'White')}"]`,
      `[Black "${clean(blackName || 'Black')}"]`,
      `[Result "${result}"]`,
    ]
    if (whiteRating) headers.push(`[WhiteElo "${Number(whiteRating) || 0}"]`)
    if (blackRating) headers.push(`[BlackElo "${Number(blackRating) || 0}"]`)
    if (url) headers.push(`[Link "${clean(url)}"]`)

    const tokens = []
    for (let i = 0; i < moves.length; i++) {
      if (i % 2 === 0) tokens.push(`${Math.floor(i / 2) + 1}.`)
      tokens.push(moves[i])
    }
    tokens.push(result)
    return `${headers.join('\n')}\n\n${tokens.join(' ')}`
  }

  root.ChessCoachBridge = {
    DEFAULT_APP_URL,
    LOCAL_APP_URL,
    FINISHED_RESULTS,
    parseChessComGameUrl,
    evaluateGamePageSafety,
    isFinishedCallbackPayload,
    isAllowedAppBaseUrl,
    normalizeAppBaseUrl,
    buildChessCoachImportUrl,
    buildDomPgn,
  }
})(globalThis)
