import { defaultHttpDeps, fetchArchives, fetchMonth } from '../core/api/chesscom'
import { normalizeAccount } from '../core/api/username'
import { extractChessComGameInfo, parseImportedChessComPgn } from '../core/games/importPgn'
import type { Game } from '../core/games/model'
import { buildPgnFromTcn } from '../core/games/tcn'
import {
  createSyncStore,
  findGameByChessComId,
  getLastUsername,
  invalidateGames,
  setLastUsername,
} from './games'
import { db } from './schema'

export interface ImportBridgeInput {
  gameId?: string
  url?: string
  username?: string
  pgn?: string
  tcn?: string
  headers?: string
  timestamps?: string
}

export type ImportBridgeResult =
  | { status: 'ready'; game: Game; alreadyExisted: boolean }
  | { status: 'needs-username'; gameId?: string; url?: string }
  | { status: 'not-found-in-api'; username: string; gameId: string }

const RECENT_ARCHIVE_SEARCH_LIMIT = 3

function parseHeadersJson(raw: string | undefined): Record<string, string> | undefined {
  if (!raw) return undefined
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return undefined
    const out: Record<string, string> = {}
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string') out[k] = v
    }
    return out
  } catch {
    return undefined
  }
}

/**
 * Resolves a game sent from the Chess.com browser extension (or deep link):
 * 1. Returns immediately if the game is already stored in IndexedDB.
 * 2. If PGN or TCN+headers are provided, parses, validates (finished standard game), and stores it.
 * 3. Otherwise searches the user's recent Chess.com monthly archives sequentially via the Public API.
 */
export async function importGameFromBridge(input: ImportBridgeInput): Promise<ImportBridgeResult> {
  const urlInfo = input.url ? extractChessComGameInfo(input.url) : null
  const gameId = input.gameId?.replace(/[^a-zA-Z0-9_-]/g, '') || urlInfo?.gameId
  const canonicalUrl = input.url || urlInfo?.canonicalUrl

  const requestedAccount = input.username ? normalizeAccount('chesscom', input.username) : null
  const savedAccount = await getLastUsername()
  const fallbackAccount = savedAccount && !savedAccount.startsWith('lichess:') ? savedAccount : null
  const owner = requestedAccount ?? fallbackAccount ?? undefined

  if (gameId) {
    const existing = await findGameByChessComId(gameId, owner)
    if (existing) {
      await setLastUsername(existing.username)
      return { status: 'ready', game: existing, alreadyExisted: true }
    }
  }

  let pgn = input.pgn?.trim()
  if (!pgn && input.tcn) {
    pgn = buildPgnFromTcn({
      tcn: input.tcn,
      headers: parseHeadersJson(input.headers),
      timestamps: input.timestamps,
    })
  }

  if (pgn) {
    const game = parseImportedChessComPgn({
      pgn,
      ...(gameId ? { gameId } : {}),
      ...(canonicalUrl ? { url: canonicalUrl } : {}),
      ...(owner ? { ownerUsername: owner } : {}),
    })
    await db.games.put(game)
    invalidateGames(game.username)
    await setLastUsername(game.username)
    return { status: 'ready', game, alreadyExisted: false }
  }

  if (!owner) {
    return {
      status: 'needs-username',
      ...(gameId ? { gameId } : {}),
      ...(canonicalUrl ? { url: canonicalUrl } : {}),
    }
  }

  if (!gameId) {
    throw new Error('Missing Chess.com game ID or PGN')
  }

  // Fallback: look up the game from the user's most recent Chess.com archives sequentially.
  const archives = await fetchArchives(owner, defaultHttpDeps)
  const store = createSyncStore(owner)
  const recent = archives.slice(-RECENT_ARCHIVE_SEARCH_LIMIT).reverse()
  for (const archiveUrl of recent) {
    const rawGames = await fetchMonth(archiveUrl, defaultHttpDeps)
    await store.saveMonth(archiveUrl, rawGames, Date.now())
    const found = await findGameByChessComId(gameId, owner)
    if (found) {
      await setLastUsername(found.username)
      return { status: 'ready', game: found, alreadyExisted: false }
    }
  }

  return { status: 'not-found-in-api', username: owner, gameId }
}
