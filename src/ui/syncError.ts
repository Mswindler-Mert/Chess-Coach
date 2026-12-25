import { ChessComError } from '../core/api/chesscom'
import { sourceOf } from '../core/api/source'
import type { MessageKey } from '../i18n'

/** The message for a failed game download. */
export function syncErrorKey(error: unknown, username: string): MessageKey {
  if (error instanceof ChessComError) {
    if (error.kind === 'not-found') return `sync.error.notFound.${sourceOf(username)}`
    if (error.kind === 'rate-limited') return 'sync.error.rateLimited'
    if (error.kind === 'network') return 'sync.error.network'
  }
  return 'sync.error.other'
}
