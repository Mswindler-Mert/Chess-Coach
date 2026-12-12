import { Chess } from 'chess.js'
import {
  openingFromEcoUrl,
  outcomeFromResult,
  type Color,
  type Game,
  type TimeClass,
} from './model'
import { buildReplay } from './replay'

export const IMPORTED_GAME_PREFIX = 'chesscom-'

export function isImportedGameId(gameId: string): boolean {
  return gameId.startsWith(IMPORTED_GAME_PREFIX)
}

export interface ChessComUrlInfo {
  gameId: string
  kind: 'live' | 'daily' | 'unknown'
  canonicalUrl: string
}

/**
 * Extracts the numeric Chess.com game id and game kind from a Chess.com URL such as:
 * - `https://www.chess.com/game/live/123456789`
 * - `https://www.chess.com/game/daily/123456789`
 * - `https://www.chess.com/analysis/game/live/123456789?tab=review`
 * - `https://www.chess.com/live/game/123456789`
 */
export function extractChessComGameInfo(rawUrl: string): ChessComUrlInfo | null {
  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    return null
  }
  if (!/(^|\.)chess\.com$/i.test(parsed.hostname)) return null

  const match =
    parsed.pathname.match(/^\/(?:analysis\/)?game\/(live|daily)\/(\d+)(?:\/|$)/i) ??
    parsed.pathname.match(/^\/live\/game\/(\d+)(?:\/|$)/i) ??
    parsed.pathname.match(/^\/game\/(\d+)(?:\/|$)/i)

  if (!match) return null

  if (match.length === 3) {
    const kind = match[1]!.toLowerCase() === 'daily' ? 'daily' : 'live'
    const gameId = match[2]!
    return {
      gameId,
      kind,
      canonicalUrl: `https://www.chess.com/game/${kind}/${gameId}`,
    }
  }

  const gameId = match[1]!
  const kind = parsed.pathname.toLowerCase().includes('/live/') ? 'live' : 'unknown'
  return {
    gameId,
    kind,
    canonicalUrl: `https://www.chess.com/game/${kind === 'live' ? 'live/' : ''}${gameId}`,
  }
}

/** Parses `[Key "Value"]` headers from a PGN string. */
export function parsePgnHeaders(pgn: string): Record<string, string> {
  const headers: Record<string, string> = {}
  const headerRegex = /^\s*\[([A-Za-z0-9_]+)\s+"((?:[^"\\]|\\.)*)"\]/gm
  for (const match of pgn.matchAll(headerRegex)) {
    const key = match[1]
    const val = match[2]?.replace(/\\"/g, '"').replace(/\\\\/g, '\\')
    if (key && val !== undefined) headers[key] = val
  }
  return headers
}

/**
 * Infers Chess.com `TimeClass` from a PGN `TimeControl` header (e.g. `"180+2"`, `"600"`, `"1/86400"`).
 * Uses Chess.com's `base + 40 * increment` threshold (<180 bullet, <600 blitz, >=600 rapid).
 */
export function inferTimeClass(
  timeControl: string | undefined,
  kindHint: 'live' | 'daily' | 'unknown' = 'unknown',
): TimeClass {
  const tc = (timeControl ?? '').trim()
  if (kindHint === 'daily' || tc.includes('/')) return 'daily'
  const match = tc.match(/^(\d+)(?:\+(\d+))?$/)
  if (!match) return 'rapid'
  const base = Number(match[1])
  const inc = Number(match[2] ?? '0')
  const estimated = base + 40 * inc
  if (estimated < 180) return 'bullet'
  if (estimated < 600) return 'blitz'
  return 'rapid'
}

function parsePgnTimestamp(headers: Record<string, string>, fallbackNow: number): number {
  const dateStr = headers.UTCDate ?? headers.EndDate ?? headers.Date
  const timeStr = headers.UTCTime ?? headers.EndTime ?? headers.StartTime ?? '00:00:00'
  if (!dateStr) return fallbackNow
  const d = dateStr.match(/^(\d{4})\.(\d{2})\.(\d{2})$/)
  if (!d) return fallbackNow
  const t = timeStr.match(/^(\d{1,2}):(\d{2}):(\d{2})$/)
  const h = t ? Number(t[1]) : 0
  const m = t ? Number(t[2]) : 0
  const s = t ? Number(t[3]) : 0
  const ms = Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3]), h, m, s)
  return Number.isFinite(ms) ? ms : fallbackNow
}

function inferLoserCode(termination: string | undefined, pgn: string): string {
  const term = (termination ?? '').toLowerCase()
  if (term.includes('checkmate') || term.includes('mat')) return 'checkmated'
  if (term.includes('time') || term.includes('süre')) return 'timeout'
  if (term.includes('resign') || term.includes('terk')) return 'resigned'
  if (term.includes('abandon')) return 'abandoned'

  try {
    const chess = new Chess()
    chess.loadPgn(pgn)
    if (chess.isCheckmate()) return 'checkmated'
  } catch {
    // Ignore and fall back to resigned
  }
  return 'resigned'
}

function inferDrawCode(termination: string | undefined, pgn: string): string {
  const term = (termination ?? '').toLowerCase()
  if (term.includes('stalemate') || term.includes('pat')) return 'stalemate'
  if (term.includes('repetition') || term.includes('tekrar')) return 'repetition'
  if (term.includes('insufficient') || term.includes('yetersiz')) return 'insufficient'
  if (term.includes('50')) return '50move'
  if (term.includes('time vs insufficient')) return 'timevsinsufficient'
  if (term.includes('agreement')) return 'agreed'

  try {
    const chess = new Chess()
    chess.loadPgn(pgn)
    if (chess.isStalemate()) return 'stalemate'
    if (chess.isInsufficientMaterial()) return 'insufficient'
    if (chess.isThreefoldRepetition()) return 'repetition'
  } catch {
    // Ignore and fall back to agreed
  }
  return 'agreed'
}

function hashString(input: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

export interface ParseImportedPgnParams {
  pgn: string
  gameId?: string
  url?: string
  ownerUsername?: string
  now?: number
}

/**
 * Validates and converts a finished Chess.com PGN into a `Game` record ready for IndexedDB
 * and Stockfish analysis. Refuses unfinished games (`Result: "*"`) and non-standard variants.
 */
export function parseImportedChessComPgn(params: ParseImportedPgnParams): Game {
  const pgn = params.pgn.trim()
  if (!pgn) throw new Error('Empty PGN')

  const headers = parsePgnHeaders(pgn)
  const variant = headers.Variant?.trim().toLowerCase()
  if (variant && variant !== 'standard' && variant !== 'chess') {
    throw new Error(`Unsupported chess variant: ${headers.Variant}`)
  }

  const resultHeader = headers.Result?.trim()
  if (resultHeader !== '1-0' && resultHeader !== '0-1' && resultHeader !== '1/2-1/2') {
    throw new Error('Only finished games with a final result can be imported')
  }

  const replay = buildReplay(pgn)
  if (replay.moves.length === 0) {
    throw new Error('Game has no moves')
  }

  const whiteName = headers.White?.trim() || 'White'
  const blackName = headers.Black?.trim() || 'Black'
  const whiteRating = Number(headers.WhiteElo) || 0
  const blackRating = Number(headers.BlackElo) || 0

  const requestedOwner = params.ownerUsername?.trim().toLowerCase()
  let userColor: Color = 'white'
  let owner: string
  if (requestedOwner && blackName.toLowerCase() === requestedOwner) {
    userColor = 'black'
    owner = requestedOwner
  } else if (requestedOwner && whiteName.toLowerCase() === requestedOwner) {
    userColor = 'white'
    owner = requestedOwner
  } else {
    // When reviewing another player's game (or no username given), anchor to the requested user
    // or fall back to white's name so the GamePage works cleanly.
    userColor = 'white'
    owner = requestedOwner || whiteName.toLowerCase()
  }

  let whiteResult: string
  let blackResult: string
  if (resultHeader === '1-0') {
    whiteResult = 'win'
    blackResult = inferLoserCode(headers.Termination, pgn)
  } else if (resultHeader === '0-1') {
    blackResult = 'win'
    whiteResult = inferLoserCode(headers.Termination, pgn)
  } else {
    const drawCode = inferDrawCode(headers.Termination, pgn)
    whiteResult = drawCode
    blackResult = drawCode
  }

  const myResult = userColor === 'white' ? whiteResult : blackResult
  const opponentResult = userColor === 'white' ? blackResult : whiteResult
  const outcome = outcomeFromResult(myResult)
  const endReason = myResult === 'win' ? opponentResult : myResult

  const linkInfo =
    extractChessComGameInfo(params.url ?? '') ??
    extractChessComGameInfo(headers.Link ?? '') ??
    extractChessComGameInfo(headers.Site ?? '')
  const cleanGameId = params.gameId?.replace(/[^a-zA-Z0-9_-]/g, '') || linkInfo?.gameId
  const id = cleanGameId
    ? `${IMPORTED_GAME_PREFIX}${cleanGameId}`
    : `${IMPORTED_GAME_PREFIX}pgn-${hashString(pgn)}`
  // Only an address rebuilt from a recognised Chess.com game link is kept.
  const canonicalUrl = linkInfo?.canonicalUrl ?? ''

  const timeControl = headers.TimeControl?.trim() || '-'
  const kindHint =
    linkInfo?.kind ?? (headers.Event?.toLowerCase().includes('daily') ? 'daily' : 'live')
  const timeClass = inferTimeClass(timeControl, kindHint)

  const opening =
    openingFromEcoUrl(headers.ECOUrl) ??
    (headers.Opening?.trim() ? { name: headers.Opening.trim(), url: headers.ECOUrl ?? '' } : null)

  return {
    id,
    username: owner,
    url: canonicalUrl,
    timeClass,
    timeControl,
    rated: true,
    endTime: parsePgnTimestamp(headers, params.now ?? Date.now()),
    userColor,
    outcome,
    resultCode: myResult,
    endReason,
    white: { username: whiteName, rating: whiteRating },
    black: { username: blackName, rating: blackRating },
    opening,
    plies: replay.moves.length,
    pgn,
  }
}
