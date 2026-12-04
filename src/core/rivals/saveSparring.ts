import { Chess } from 'chess.js'
import type { Color, Game, Outcome, TimeClass } from '../games/model'

export const STANDARD_START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
export const SPARRING_GAME_PREFIX = 'sparring-'

export interface SparringMoveInput {
  san: string
  /** Remaining mover clock after this move in seconds, when playing timed sparring. */
  clockSeconds?: number | null
}

export interface BuildSparringGameParams {
  id: string
  ownerUsername: string
  botName: string
  botRating: number
  userColor: Color
  outcome: Outcome
  endReason: string
  startFen?: string
  moves: readonly SparringMoveInput[]
  timeClass?: TimeClass
  timeControl?: string
  endTime: number
}

/** Formats seconds into PGN `{[%clk H:MM:SS]}` format so `parseClocks()` reads it directly. */
export function formatPgnClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const rem = s % 60
  return `${h}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`
}

/** Builds a valid standard or custom-FEN PGN for a finished sparring match. */
export function buildSparringPgn(params: {
  whiteName: string
  blackName: string
  resultTag: '1-0' | '0-1' | '1/2-1/2'
  startFen: string
  moves: readonly SparringMoveInput[]
}): string {
  const { whiteName, blackName, resultTag, startFen, moves } = params
  const headers = [
    `[Event "Chess Coach Sparring"]`,
    `[White "${whiteName.replace(/"/g, '')}"]`,
    `[Black "${blackName.replace(/"/g, '')}"]`,
    `[Result "${resultTag}"]`,
  ]
  if (startFen !== STANDARD_START_FEN) {
    headers.push(`[SetUp "1"]`, `[FEN "${startFen}"]`)
  }

  const chess = new Chess(startFen)
  const tokens: string[] = []
  let needMoveNum = true

  for (const m of moves) {
    const turn = chess.turn()
    const fullMove = chess.moveNumber()
    const played = chess.move(m.san)
    if (turn === 'w') {
      tokens.push(`${fullMove}. ${played.san}`)
      needMoveNum = false
    } else {
      if (needMoveNum) {
        tokens.push(`${fullMove}... ${played.san}`)
        needMoveNum = false
      } else {
        tokens.push(played.san)
      }
    }
    if (m.clockSeconds !== null && m.clockSeconds !== undefined) {
      tokens.push(`{[%clk ${formatPgnClock(m.clockSeconds)}]}`)
      if (turn === 'b') needMoveNum = true
    }
  }
  tokens.push(resultTag)

  return `${headers.join('\n')}\n\n${tokens.join(' ')}`
}

/**
 * Converts a finished Sparring Arena session into a full `Game` record compatible with
 * IndexedDB (`db.games`), Stockfish `analyzeGame`, `GamePage`, and personal puzzle generation.
 */
export function buildSparringGameRecord(params: BuildSparringGameParams): Game {
  const startFen = params.startFen ?? STANDARD_START_FEN
  const whiteIsUser = params.userColor === 'white'
  const whiteName = whiteIsUser ? params.ownerUsername : params.botName
  const blackName = whiteIsUser ? params.botName : params.ownerUsername
  const resultTag: '1-0' | '0-1' | '1/2-1/2' =
    params.outcome === 'draw'
      ? '1/2-1/2'
      : (params.outcome === 'win') === whiteIsUser
        ? '1-0'
        : '0-1'

  const userInfo = { username: params.ownerUsername, rating: params.botRating }
  const botInfo = { username: params.botName, rating: params.botRating }

  return {
    id: params.id,
    username: params.ownerUsername.toLowerCase(),
    url: '',
    timeClass: params.timeClass ?? 'rapid',
    timeControl: params.timeControl ?? '-',
    rated: false,
    endTime: params.endTime,
    userColor: params.userColor,
    outcome: params.outcome,
    resultCode: params.outcome === 'win' ? 'win' : params.endReason,
    endReason: params.endReason,
    white: whiteIsUser ? userInfo : botInfo,
    black: whiteIsUser ? botInfo : userInfo,
    opening: null,
    plies: params.moves.length,
    pgn: buildSparringPgn({
      whiteName,
      blackName,
      resultTag,
      startFen,
      moves: params.moves,
    }),
  }
}

export function isSparringGameId(gameId: string): boolean {
  return gameId.startsWith(SPARRING_GAME_PREFIX)
}
