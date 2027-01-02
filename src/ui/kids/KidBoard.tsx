import type { Square } from 'chess.js'
import { useEffect, useRef, type ReactElement, type ReactNode } from 'react'
import { defaultArrowOptions } from 'react-chessboard'
import { colorAt, toFen, typeAt, type KidMove, type Placement } from '../../core/kids/board'
import { boardSound } from '../../core/kids/boardSound'
import { VALUE } from '../../core/kids/exchange'
import { Board } from '../Board'
import { boardSize, useKidLayout } from './layout'
import { playKid } from './sounds'
import { STAR_PATH } from './star'
import { useReducedMotion } from './useReducedMotion'

const LIGHT = '#e6effa'
const DARK = '#5b8fc9'
const YELLOW = '#ffcf3f'
const GREEN = '#6fe39b'
const RED = '#ff4d6a'
/** Lantern light on light and dark squares, and under a piece of the child. */
const LIT = ['#f7cfae', '#c98f6a', '#ff8a5c'] as const
const ARROW = { ...defaultArrowOptions, opacity: 0.9 }

/** How long a piece slides after a tap. */
export const SLIDE_MS = 260

export interface KidBoardProps {
  id: string
  board: Placement
  /** Whether the child can play now. */
  active?: boolean
  onSquare?: (square: Square) => void
  /** True when the piece may stay where it was dropped; the position must then change. */
  onDrop?: (move: KidMove) => boolean
  /** A piece is being picked up with the finger. */
  onLift?: (square: Square) => void
  selected?: Square | null
  /** Squares the chosen piece can go to. */
  dots?: readonly Square[]
  /** Squares an enemy piece looks at. */
  looks?: readonly Square[]
  /** Pieces that cannot move. */
  asleep?: readonly Square[]
  /** Every piece shows what it is worth. */
  values?: boolean
  /** Fireflies. */
  lights?: readonly Square[]
  /** Squares to look at. */
  rings?: readonly Square[]
  good?: readonly Square[]
  bad?: readonly Square[]
  /** The light of the lantern: squares the lynx looks at. */
  lit?: readonly Square[]
  /** The move to play. */
  arrow?: KidMove | null
  /** Checks, and what the lynx does. */
  threats?: readonly KidMove[]
  /** The piece here jumps and stars fly: a right move. */
  hop?: Square | null
}

const has = (list: readonly Square[] | undefined, square: Square) => list?.includes(square) ?? false

const toArrow = ({ from, to }: KidMove, color: string) => ({
  startSquare: from,
  endSquare: to,
  color,
})

/** Pieces make a sound when they move; a new position (a new `key`) comes up silently. */
function useBoardSound(board: Placement) {
  const before = useRef(board)
  useEffect(() => {
    const sound = boardSound(before.current, board)
    before.current = board
    if (sound) playKid(sound)
  }, [board])
}

/**
 * The board slides a piece wherever the same kind of piece turns up somewhere else. So a position
 * that does not follow from the one before by a move needs a new `key`.
 */
export function KidBoard(props: KidBoardProps) {
  const { id, board, active = false, hop, arrow } = props
  const layout = useKidLayout()
  const calm = useReducedMotion()
  const size = boardSize(layout)
  useBoardSound(board)

  return (
    <div className="kid-board" style={{ width: size, height: size }}>
      <div className="kid-board-clip">
        <Board
          options={{
            id,
            position: toFen(board).split(' ')[0]!,
            boardOrientation: 'white',
            showNotation: false,
            allowDrawingArrows: false,
            allowDragging: active,
            animationDurationInMs: calm ? 0 : SLIDE_MS,
            showAnimations: !calm,
            lightSquareStyle: { backgroundColor: LIGHT },
            darkSquareStyle: { backgroundColor: DARK },
            dropSquareStyle: { boxShadow: `inset 0 0 0 4px ${YELLOW}` },
            arrowOptions: ARROW,
            arrows: [
              ...(arrow ? [toArrow(arrow, YELLOW)] : []),
              ...(props.threats ?? []).map((threat) => toArrow(threat, RED)),
            ],
            canDragPiece: ({ piece }) => active && piece.pieceType.startsWith('w'),
            onPieceDrag: ({ square }) => square && props.onLift?.(square as Square),
            onPieceDrop: ({ sourceSquare, targetSquare }) =>
              targetSquare !== null &&
              targetSquare !== sourceSquare &&
              (props.onDrop?.({ from: sourceSquare as Square, to: targetSquare as Square }) ??
                false),
            onSquareClick: ({ square }) => active && props.onSquare?.(square as Square),
            squareRenderer: ({ square, children }) =>
              renderSquare(props, board, square as Square, children),
          }}
        />
      </div>
      {hop && !calm && <Burst square={hop} size={size} />}
    </div>
  )
}

const isDark = (square: Square) => ('abcdefgh'.indexOf(square[0]!) + Number(square[1])) % 2 === 1

function renderSquare(
  { selected, dots, looks, asleep, values, lights, rings, good, bad, lit, hop }: KidBoardProps,
  board: Placement,
  square: Square,
  children: ReactNode,
): ReactElement {
  const piece = colorAt(board, square)
  const tint = has(bad, square)
    ? RED
    : has(good, square)
      ? GREEN
      : selected === square
        ? YELLOW
        : has(lit, square)
          ? LIT[piece === 'w' ? 2 : isDark(square) ? 1 : 0]
          : undefined
  const ring = has(rings, square) || (piece !== null && has(dots, square))
  const look = has(looks, square)
  const sleeps = piece !== null && has(asleep, square)
  const type = typeAt(board, square)
  return (
    <div className="kid-square" style={{ backgroundColor: tint }}>
      {has(lights, square) && <span className="kid-light" />}
      <div
        className={['kid-piece', hop === square && 'kid-hop', sleeps && 'kid-asleep']
          .filter(Boolean)
          .join(' ')}
      >
        {children}
      </div>
      {has(dots, square) && piece === null && <span className="kid-dot" />}
      {look && piece === null && <span className="kid-dot kid-look" />}
      {ring && <span className="kid-ring" />}
      {look && piece !== null && !ring && <span className="kid-ring kid-look" />}
      {sleeps && (
        <span className="kid-zzz" aria-hidden="true">
          z<small>z</small>
        </span>
      )}
      {values && type && type !== 'k' && <span className="kid-value">{VALUE[type]}</span>}
    </div>
  )
}

/** Stars flying out of a square. */
function Burst({ square, size }: { square: Square; size: number }) {
  const cell = size / 8
  const left = ('abcdefgh'.indexOf(square[0]!) + 0.5) * cell
  const top = (8 - Number(square[1]) + 0.5) * cell
  const star = cell * 0.42
  return (
    <div className="kid-burst" aria-hidden="true" style={{ left, top }}>
      {[0, 45, 90, 135, 180, 225, 270, 315].map((turn) => (
        <span key={turn} style={{ rotate: `${turn}deg` }}>
          <svg
            width={star}
            height={star}
            viewBox="0 0 24 24"
            style={{ left: -star / 2, top: -star / 2 }}
          >
            <path d={STAR_PATH} fill={YELLOW} stroke="#c08a00" strokeWidth="1.6" />
          </svg>
        </span>
      ))}
    </div>
  )
}
