import { defaultPieces } from 'react-chessboard'
import { u } from './units'

/** A chess piece as a picture, drawn like the ones on the board. */
export function PieceIcon({ icon, size }: { icon: string; size: number }) {
  return (
    <span
      aria-hidden="true"
      className="kid-node-piece"
      data-dark={icon.startsWith('b') || undefined}
      style={{ width: u(size), height: u(size) }}
    >
      {defaultPieces[icon]?.()}
    </span>
  )
}
