import type { MoveComment } from '../core/analysis/moveComment'
import type { EndgameHintExplanation, EndgameMoveNote } from '../core/endgames/coach'
import { t, type MessageKey } from '../i18n'

function moveCommentKey(comment: MoveComment): MessageKey {
  switch (comment.kind) {
    case 'hanging-piece':
      return comment.piece ? 'comment.hanging-piece' : 'comment.hanging-piece.any'
    case 'allowed-fork':
      return comment.piece && comment.targetPiece
        ? 'comment.allowed-fork.detail'
        : 'comment.allowed-fork'
    case 'missed-fork':
      return comment.piece && comment.targetPiece
        ? 'comment.missed-fork.detail'
        : 'comment.missed-fork'
    case 'allowed-pin':
      return comment.piece && comment.square && comment.targetPiece
        ? 'comment.allowed-pin.detail'
        : 'comment.allowed-pin'
    case 'missed-pin':
      return comment.piece && comment.square && comment.targetPiece
        ? 'comment.missed-pin.detail'
        : 'comment.missed-pin'
    case 'allowed-skewer':
      return comment.piece && comment.targetPiece
        ? 'comment.allowed-skewer.detail'
        : 'comment.allowed-skewer'
    case 'missed-skewer':
      return comment.piece && comment.targetPiece
        ? 'comment.missed-skewer.detail'
        : 'comment.missed-skewer'
    case 'discovered-attack':
      if (comment.doubleCheck) return 'comment.discovered-attack.doubleCheck'
      if (comment.piece && comment.square) return 'comment.discovered-attack.detail'
      return 'comment.discovered-attack'
    case 'missed-free-piece':
      return comment.piece && comment.square
        ? 'comment.missed-free-piece.detail'
        : 'comment.missed-free-piece'
    default:
      return `comment.${comment.kind}`
  }
}

/** The one-line comment text for a move: wording from i18n, plus "better move" when known. */
export function formatMoveComment(comment: MoveComment): string {
  const piece = comment.piece ? t(`piece.${comment.piece}`) : ''
  const target = comment.targetPiece ? t(`piece.${comment.targetPiece}`) : ''
  const text = t(moveCommentKey(comment), {
    piece,
    target,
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

/** Human-readable coach explanation for an endgame hint move. */
export function formatEndgameHint(hint: EndgameHintExplanation): string {
  const piece = hint.piece ? t(`piece.${hint.piece}`) : ''
  return t(`endgame.coach.hint.${hint.kind}` as MessageKey, {
    piece,
    square: hint.square ?? '',
    target: hint.targetSquare ?? '',
  })
}

/** Human-readable coach feedback note after a user move in an endgame exercise. */
export function formatEndgameNote(note: EndgameMoveNote): string {
  const piece = note.piece ? t(`piece.${note.piece}`) : ''
  return t(`endgame.coach.note.${note.kind}` as MessageKey, {
    piece,
    square: note.square ?? '',
    target: note.targetSquare ?? '',
  })
}
