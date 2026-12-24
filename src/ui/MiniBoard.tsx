import { memo } from 'react'
import { defaultPieces } from 'react-chessboard'
import type { Color } from '../core/games/model'
import { useBoardColors } from './theme'

/** A still picture of a position: no drag layer, so a long list of them stays cheap. */
export const MiniBoard = memo(function MiniBoard({
  fen,
  orientation,
}: {
  fen: string
  orientation: Color
}) {
  const colors = useBoardColors()
  const cells: (string | null)[] = []
  for (const ch of fen.split(' ')[0] ?? '') {
    if (ch === '/') continue
    const empty = Number(ch)
    if (empty > 0) for (let i = 0; i < empty; i++) cells.push(null)
    else cells.push(`${ch === ch.toUpperCase() ? 'w' : 'b'}${ch.toUpperCase()}`)
  }
  const shown = orientation === 'white' ? cells : cells.toReversed()
  return (
    <div
      aria-hidden="true"
      className="grid aspect-square w-full grid-cols-8 overflow-hidden rounded"
    >
      {shown.map((piece, i) => {
        const Piece = piece ? defaultPieces[piece] : undefined
        const light = (Math.floor(i / 8) + i) % 2 === 0
        return (
          <div
            key={i}
            className="aspect-square min-w-0"
            style={light ? colors.lightSquareStyle : colors.darkSquareStyle}
          >
            {Piece && <Piece />}
          </div>
        )
      })}
    </div>
  )
})
