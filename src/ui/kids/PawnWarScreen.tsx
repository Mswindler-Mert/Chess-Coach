import type { Square } from 'chess.js'
import { useEffect, useState } from 'react'
import { colorAt, type KidMove } from '../../core/kids/board'
import {
  dangerSquares,
  lynxPawnMove,
  pawnMoves,
  playPawnWar,
  startPawnWar,
  type PawnWar,
} from '../../core/kids/pawnWar'
import { withRound, type KidProgress } from '../../core/kids/progress'
import type { KidLine } from '../../core/kids/types'
import { t } from '../../i18n'
import { navigate } from '../router'
import { KidBoard } from './KidBoard'
import { KidButton, PlayFrame } from './parts'
import type { UpdateKid } from './useKidProgress'
import { today } from './useToday'

const ID = 'pawn-war'
/** Long enough to see that the lynx is the one moving. */
const LYNX_MS = 900

const OVER: Record<NonNullable<PawnWar['result']>, KidLine> = {
  white: 'kids.war.won',
  black: 'kids.war.lost',
  draw: 'kids.war.draw',
}

export function PawnWarScreen({
  progress,
  update,
}: {
  progress: KidProgress | undefined
  update: UpdateKid
}) {
  const [game, setGame] = useState(startPawnWar)
  /** After a lost round the squares where a pawn would be taken turn red. */
  const [lantern, setLantern] = useState(() => (progress?.lostRounds ?? 0) > 0)
  const [selected, setSelected] = useState<Square | null>(null)
  const [last, setLast] = useState<KidMove | null>(null)
  const { board, turn, result } = game
  const moving = result === null && turn === 'w'

  const apply = (move: KidMove) => {
    const next = playPawnWar(game, move)
    setGame(next)
    setLast(move)
    setSelected(null)
    if (next.result) {
      const won = next.result === 'white'
      update(ID, (p) => withRound(p, won, today()))
    }
  }

  useEffect(() => {
    if (result !== null || turn !== 'b') return
    const timer = window.setTimeout(() => {
      const move = lynxPawnMove(game, Math.random)
      if (move) apply(move)
    }, LYNX_MS)
    return () => window.clearTimeout(timer)
    // `apply` only depends on `game`.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [game])

  const from = (square: Square) =>
    pawnMoves(board, 'w')
      .filter((move) => move.from === square)
      .map((move) => move.to)
  const dots = moving && selected ? from(selected) : []
  const danger = lantern ? dangerSquares(board, 'w') : []

  const move = (m: KidMove): boolean => {
    if (!moving || !from(m.from).includes(m.to)) return false
    apply(m)
    return true
  }

  const open = Boolean(progress?.finishedOn)
  const again = (withLantern: boolean) => {
    setGame(startPawnWar())
    setLantern(withLantern)
    setSelected(null)
    setLast(null)
  }

  return (
    <PlayFrame
      title="kids.war.title"
      pose={result === 'white' ? 'jump' : result ? 'think' : 'stand'}
      rival={turn === 'b' && result === null ? 'speaks' : 'quiet'}
      board={
        <KidBoard
          id="kid-war"
          board={board}
          active={moving}
          selected={selected ?? last?.to}
          dots={dots}
          bad={dots.filter((square) => danger.includes(square))}
          good={result === 'white' && last ? [last.to] : []}
          hop={result === 'white' && last ? last.to : null}
          onSquare={(square) => {
            if (colorAt(board, square) === 'w') setSelected(square === selected ? null : square)
            else if (selected) move({ from: selected, to: square })
          }}
          onDrop={move}
          onLift={setSelected}
        />
      }
      foot={
        result &&
        (open ? (
          <>
            <KidButton small onClick={() => again(false)}>
              {t('kids.map.replay')}
            </KidButton>
            <KidButton main onClick={() => navigate({ name: 'kids', view: 'map' })}>
              {t('kids.continue')}
            </KidButton>
          </>
        ) : (
          <KidButton main onClick={() => again(true)}>
            {t('kids.war.round2')}
          </KidButton>
        ))
      }
    >
      {result ? (
        <>
          <p className={result === 'white' ? 'kid-good' : undefined}>{t(OVER[result])}</p>
          {open && result !== 'white' && <p className="kid-bubble-sub">{t('kids.war.passed')}</p>}
        </>
      ) : (
        <p>
          {t(
            turn === 'b'
              ? 'kids.war.lynx'
              : last === null
                ? lantern
                  ? 'kids.war.lantern'
                  : 'kids.war.rules'
                : 'kids.war.yours',
          )}
        </p>
      )}
    </PlayFrame>
  )
}
