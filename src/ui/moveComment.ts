import type { MoveComment } from '../core/analysis/moveComment'
import { t, type MessageKey } from '../i18n'

/** The one-line comment text for a move: wording from i18n, plus "better move" when known. */
export function formatMoveComment(comment: MoveComment): string {
  const piece = comment.piece ? t(`piece.${comment.piece}`) : ''
  const key: MessageKey =
    comment.kind === 'hanging-piece' && !comment.piece
      ? 'comment.hanging-piece.any'
      : `comment.${comment.kind}`
  const text = t(key, {
    piece,
    square: comment.square ?? '',
    points: comment.points ?? 0,
    before: comment.before ?? 0,
    after: comment.after ?? 0,
  })
  // Errors with a clear alternative say so; the detailed coach box explains why.
  return comment.tone === 'bad' && comment.move
    ? `${text} ${t('viewer.analysis.better', { move: comment.move })}.`
    : text
}
