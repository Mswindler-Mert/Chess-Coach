import { memo } from 'react'
import { defaultPieces } from 'react-chessboard'
import type { Color } from '../core/games/model'
import { useBoardColors } from './theme'

/** Middle of a square such as "a1", counted in squares from the top left corner. */
function middle(square: string, orientation: Color): [number, number] {
  const file = square.charCodeAt(0) - 97
  const rank = Number(square[1]) - 1
  return orientation === 'white' ? [file + 0.5, 7.5 - rank] : [7.5 - file, rank + 0.5]
}

/** A move as an arrow, or one square as a ring. */
function Played({ move, orientation }: { move: string; orientation: Color }) {
  const [x1, y1] = middle(move.slice(0, 2), orientation)
  const ring = <circle cx={x1} cy={y1} r={0.42} fill="none" stroke="#e11d48" strokeWidth={0.13} />
  if (move.length < 4) return ring
  const [x2, y2] = middle(move.slice(2, 4), orientation)
  const length = Math.hypot(x2 - x1, y2 - y1)
  const [dx, dy] = [(x2 - x1) / length, (y2 - y1) / length]
  const [hx, hy] = [x2 - dx * 0.45, y2 - dy * 0.45]
  const head = `${x2},${y2} ${hx - dy * 0.28},${hy + dx * 0.28} ${hx + dy * 0.28},${hy - dx * 0.28}`
  return (
    <>
      <line x1={x1} y1={y1} x2={hx} y2={hy} stroke="#e11d48" strokeWidth={0.18} />
      <polygon points={head} fill="#e11d48" />
    </>
  )
}

/** A still picture of a position: no drag layer, so a long list of them stays cheap. */
export const MiniBoard = memo(function MiniBoard({
  fen,
  orientation,
  move,
  lights = [],
}: {
  fen: string
  orientation: Color
  /** "e2e4", or one square. */
  move?: string
  /** Goal squares. */
  lights?: readonly string[]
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
      className="relative grid aspect-square w-full grid-cols-8 overflow-hidden rounded"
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
      {(move || lights.length > 0) && (
        <svg viewBox="0 0 8 8" className="absolute inset-0 size-full opacity-85">
          {lights.map((square) => {
            const [cx, cy] = middle(square, orientation)
            return <circle key={square} cx={cx} cy={cy} r={0.22} fill="#f5b301" />
          })}
          {move && <Played move={move} orientation={orientation} />}
        </svg>
      )}
    </div>
  )
})
