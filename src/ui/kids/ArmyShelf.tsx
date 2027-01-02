import { useLayoutEffect, useRef, type RefObject } from 'react'
import { SHELF, type ShelfPiece } from '../../core/kids/army'
import { t } from '../../i18n'
import { PieceIcon } from './PieceIcon'
import { playKid } from './sounds'
import { useReducedMotion } from './useReducedMotion'

const FLY_MS = 800

const iconOf = (piece: ShelfPiece) => `w${piece.toUpperCase()}`

/** The table in the castle with the pieces collected so far; the others leave an empty place. */
export function ArmyShelf({
  army,
  size,
  from,
  onPick,
}: {
  army: readonly ShelfPiece[]
  size: number
  /** Where the pieces come from: a piece that is added flies over from its `data-gain` picture. */
  from?: RefObject<HTMLElement | null>
  /** Makes the collected pieces buttons. */
  onPick?: (piece: ShelfPiece) => void
}) {
  return (
    <div
      className="kid-army"
      role={onPick ? 'group' : 'img'}
      aria-label={t('kids.map.army', { total: SHELF.length, count: army.length })}
    >
      {SHELF.map((piece) => (
        <span key={piece} data-on={army.includes(piece) || undefined}>
          <span className="kid-army-ghost">
            <PieceIcon icon={iconOf(piece)} size={size} />
          </span>
          {army.includes(piece) && <Standing piece={piece} size={size} from={from} />}
          {onPick && army.includes(piece) && (
            <button
              type="button"
              className="kid-army-pick"
              aria-label={t('kids.map.howMoves', { piece: t(`piece.${piece}`) })}
              onClick={() => onPick(piece)}
            />
          )}
        </span>
      ))}
    </div>
  )
}

function Standing({
  piece,
  size,
  from,
}: {
  piece: ShelfPiece
  size: number
  from: RefObject<HTMLElement | null> | undefined
}) {
  const own = useRef<HTMLSpanElement>(null)
  const calm = useReducedMotion()
  useLayoutEffect(() => {
    const start = from?.current?.querySelector(`[data-gain="${piece}"]`)?.getBoundingClientRect()
    if (!start || !own.current || calm) return
    const end = own.current.getBoundingClientRect()
    const x = start.left + start.width / 2 - end.left - end.width / 2
    const y = start.top + start.height / 2 - end.top - end.height / 2
    const flight = own.current.animate(
      [
        { transform: `translate(${x}px, ${y}px) scale(${start.width / end.width})` },
        { transform: 'translate(0, 0) scale(1.25)', offset: 0.85 },
        { transform: 'none' },
      ],
      { duration: FLY_MS, easing: 'ease-in-out' },
    )
    flight.onfinish = () => playKid('move')
    return () => flight.cancel()
    // Only when the piece is put there.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <span className="kid-army-piece" ref={own}>
      <PieceIcon icon={iconOf(piece)} size={size} />
    </span>
  )
}
