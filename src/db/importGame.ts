import { defaultHttpDeps, fetchArchives, fetchMonth } from '../core/api/chesscom'
import type { RawGame } from '../core/api/types'
import { normalizeAccount } from '../core/api/username'
import { extractChessComGameInfo, parseImportedChessComPgn } from '../core/games/importPgn'
import {
  chooseImportOwner,
  isImportTooLarge,
  MAX_IMPORT_TEXT_LENGTH,
  type ImportOwnerMatch,
} from '../core/games/importReview'
import { normalizeGame, type Game } from '../core/games/model'
import { buildPgnFromTcn } from '../core/games/tcn'
import { broadcast } from './crossTab'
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

/** A game that is ready to be saved once the user confirms it. Nothing is stored yet. */
export interface ImportPreview {
  status: 'preview'
  game: Game
  match: ImportOwnerMatch
  /** Where the game came from: the link itself, or a month of the owner's Chess.com archive. */
  source: { kind: 'pgn' } | { kind: 'archive'; archiveUrl: string; rawGames: RawGame[] }
}

export type ImportPrepareResult =
  | { status: 'existing'; game: Game }
  | ImportPreview
  | { status: 'too-large' }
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

/** Chess.com accounts synced on this device (plus the last one opened). */
async function knownChessComAccounts(): Promise<string[]> {
  const [synced, last] = await Promise.all([
    db.archives.orderBy('username').uniqueKeys(),
    getLastUsername(),
  ])
  const accounts = new Set(synced.map(String))
  if (last) accounts.add(last)
  return [...accounts].filter((a) => !a.startsWith('lichess:'))
}

/**
 * Resolves a game sent from the Chess.com browser extension (or a deep link) without saving
 * anything. Returns the stored game if it is already here, otherwise a preview for the user
 * to confirm with `confirmImport`.
 * 1. If PGN or TCN+headers are provided, parses and validates them (finished standard game).
 * 2. Otherwise looks the game up in the owner's recent Chess.com monthly archives, one by one.
 */
export async function prepareImport(input: ImportBridgeInput): Promise<ImportPrepareResult> {
  if (isImportTooLarge(input)) return { status: 'too-large' }

  const urlInfo = input.url ? extractChessComGameInfo(input.url) : null
  const gameId = input.gameId?.replace(/[^a-zA-Z0-9_-]/g, '') || urlInfo?.gameId
  const canonicalUrl = urlInfo?.canonicalUrl

  const requestedAccount = input.username ? normalizeAccount('chesscom', input.username) : null
  const knownAccounts = await knownChessComAccounts()
  const savedAccount = await getLastUsername()
  const fallbackAccount = savedAccount && !savedAccount.startsWith('lichess:') ? savedAccount : null
  const owner = requestedAccount ?? fallbackAccount ?? undefined

  if (gameId) {
    const existing = await findGameByChessComId(gameId, owner)
    if (existing) return { status: 'existing', game: existing }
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
    if (pgn.length > MAX_IMPORT_TEXT_LENGTH) return { status: 'too-large' }
    const game = parseImportedChessComPgn({
      pgn,
      ...(gameId ? { gameId } : {}),
      ...(canonicalUrl ? { url: canonicalUrl } : {}),
      ...(requestedAccount ? { ownerUsername: requestedAccount } : {}),
      knownAccounts,
    })
    const { match } = chooseImportOwner({
      white: game.white.username,
      black: game.black.username,
      requested: requestedAccount,
      knownAccounts,
    })
    return { status: 'preview', game, match, source: { kind: 'pgn' } }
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

  // Look the game up in the owner's most recent Chess.com archives, sequentially (read only).
  const archives = await fetchArchives(owner, defaultHttpDeps)
  const recent = archives.slice(-RECENT_ARCHIVE_SEARCH_LIMIT).reverse()
  for (const archiveUrl of recent) {
    const rawGames = await fetchMonth(archiveUrl, defaultHttpDeps)
    for (const raw of rawGames) {
      const game = normalizeGame(raw, owner)
      if (!game || extractChessComGameInfo(game.url)?.gameId !== gameId) continue
      const match: ImportOwnerMatch = knownAccounts.includes(owner) ? 'known' : 'requested'
      return { status: 'preview', game, match, source: { kind: 'archive', archiveUrl, rawGames } }
    }
  }

  return { status: 'not-found-in-api', username: owner, gameId }
}

/**
 * Saves a previewed game after the user confirmed it. The last opened account changes only
 * when the game belongs to one of the user's accounts.
 */
export async function confirmImport(preview: ImportPreview): Promise<Game> {
  let saved = preview.game
  if (preview.source.kind === 'archive') {
    await createSyncStore(preview.game.username).saveMonth(
      preview.source.archiveUrl,
      preview.source.rawGames,
      Date.now(),
    )
    saved = (await db.games.get(preview.game.id)) ?? preview.game
  } else {
    await db.games.put(preview.game)
    invalidateGames(preview.game.username)
    broadcast({ type: 'games-changed', username: preview.game.username })
  }
  if (preview.match !== 'none') await setLastUsername(saved.username)
  return saved
}
