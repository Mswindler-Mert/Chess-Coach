import type { Square } from 'chess.js'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import {
  ARMY,
  canCheck,
  checkSetup,
  onShelf,
  settle,
  setupBoard,
  SETUP_ROUNDS,
  startSetup,
  takePiece,
  tapSetup,
  type ArmyPiece,
  type Setup,
  type SetupRound,
} from '../../core/kids/setup'
import type { KidLine } from '../../core/kids/types'
import { t } from '../../i18n'
import { useJournal } from './journal'
import { KidBoard } from './KidBoard'
import { boardSize, useKidLayout } from './layout'
import { KidButton, PlayFrame } from './parts'
import { PieceIcon } from './PieceIcon'
import { playAnswer } from './sounds'
import { useReady } from './useReady'

/** How long the wrong pieces, or a pair put right, stay in view. */
const SETTLE_MS = 1800
/** The finger has to move this far before a piece leaves the shelf. */
const DRAG_PX = 8

const FIRST_RANK = [...'abcdefgh'].map((file) => `${file}1` as Square)

/** It stands where "Next" stood in the round before, so it does not work at once. */
function SkipButton({ onClick }: { onClick: () => void }) {
  const ready = useReady()
  return (
    <KidButton small waits={!ready} onClick={onClick}>
      {t('kids.continue')}
    </KidButton>
  )
}

/** "Set up your army": with the fox, from memory, and finding what the lynx has swapped. */
export function SetupPhase({
  title,
  first,
  canSkip,
  onRound,
  onDone,
}: {
  title: KidLine
  /** The round to start with. */
  first: SetupRound
  /** The child has done this before. */
  canSkip: boolean
  /** Called when a round begins, to store it. */
  onRound: (round: SetupRound) => void
  onDone: () => void
}) {
  const [state, setState] = useState(() => startSetup(first))
  const { round, hand, done, waits, tone, wrong } = state
  const journal = useJournal()
  useEffect(() => journal.at(`setup-${round + 1}`), [journal, round])
  useEffect(() => {
    if (wrong.length === 0) return
    journal.wrong(false)
    playAnswer(false)
  }, [journal, wrong])
  useEffect(() => {
    if (!done) return
    journal.right()
    playAnswer(true)
  }, [journal, done])

  useEffect(() => {
    if (!waits) return
    const timer = window.setTimeout(() => setState(settle), SETTLE_MS)
    return () => window.clearTimeout(timer)
  }, [waits])

  const goOn = () => {
    const next = round + 1
    if (next === SETUP_ROUNDS) return onDone()
    onRound(next as SetupRound)
    setState(startSetup(next as SetupRound))
  }

  /** A piece pulled from one square to another; true when it may stay there. */
  const drag = (from: Square, to: Square): boolean => {
    if (!state.placed[from] || round === 0 || (round === 1 && state.placed[to])) return false
    const next = tapSetup(tapSetup({ ...state, chosen: null }, from), to)
    // Dropped outside the first rank: it stays where it was.
    if (round === 1 && !next.placed[to]) return false
    setState(next)
    return next.placed !== state.placed
  }

  const empty = FIRST_RANK.filter((square) => !state.placed[square])
  return (
    <PlayFrame
      title={title}
      says={[state.say]}
      pose={tone === 'good' ? 'jump' : tone === 'bad' ? 'think' : 'stand'}
      steps={
        <div className="kid-steps" role="img" aria-label={t('kids.setup.round', { no: round + 1 })}>
          {Array.from({ length: SETUP_ROUNDS }, (_, i) => (
            <span
              key={i}
              className={
                i < round || (i === round && done)
                  ? 'kid-step-done'
                  : i === round
                    ? 'kid-step-now'
                    : undefined
              }
            />
          ))}
        </div>
      }
      board={
        <KidBoard
          key={round}
          id="kid-setup"
          board={setupBoard(state)}
          active={!done && !waits}
          selected={state.chosen}
          dots={hand && !done ? empty : []}
          bad={state.wrong}
          good={tone === 'good' ? FIRST_RANK : []}
          onSquare={(square) => setState(tapSetup(state, square))}
          onDrop={({ from, to }) => drag(from, to)}
        />
      }
      shelf={round < 2 && !done && <Shelf state={state} onState={setState} />}
      foot={
        <>
          {canSkip && !done && <SkipButton key={round} onClick={onDone} />}
          {done ? (
            <KidButton main onClick={goOn}>
              {t('kids.continue')}
            </KidButton>
          ) : (
            canCheck(state) && (
              <KidButton main onClick={() => setState(checkSetup(state))}>
                {t('kids.setup.check')}
              </KidButton>
            )
          )}
        </>
      }
    >
      <p className={tone === 'good' ? 'kid-good' : undefined}>{t(state.say)}</p>
    </PlayFrame>
  )
}

interface Held {
  type: ArmyPiece
  x: number
  y: number
}

/** The pieces still to be put down: tap one and then a square, or pull it onto the board. */
function Shelf({ state, onState }: { state: Setup; onState: (state: Setup) => void }) {
  const layout = useKidLayout()
  const [held, setHeld] = useState<Held | null>(null)
  const start = useRef<Held | null>(null)
  const dragged = useRef(false)
  const size = boardSize(layout) / 8 / layout.u

  const down = (type: ArmyPiece, e: PointerEvent) => {
    dragged.current = false
    // With the fox the order is fixed: only the piece in hand can be pulled.
    if (state.round === 0 && type !== state.hand) return
    start.current = { type, x: e.clientX, y: e.clientY }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const move = (e: PointerEvent) => {
    const from = start.current
    if (!from) return
    if (!held && Math.hypot(e.clientX - from.x, e.clientY - from.y) < DRAG_PX) return
    dragged.current = true
    setHeld({ type: from.type, x: e.clientX, y: e.clientY })
  }
  const drop = (e: PointerEvent) => {
    start.current = null
    if (!held) return
    setHeld(null)
    const square = document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest('[data-square]')
      ?.getAttribute('data-square') as Square | null | undefined
    const taken = takePiece(state, held.type)
    // On an occupied square the piece goes back to the shelf.
    onState(square && !state.placed[square] ? tapSetup(taken, square) : taken)
  }

  return (
    <div className="kid-shelf">
      {ARMY.map((type) => {
        const count = onShelf(state, type)
        const name = t(`piece.${type}`)
        return (
          <button
            key={type}
            type="button"
            aria-label={t('kids.setup.shelf', { piece: name, count })}
            aria-pressed={state.hand === type && count > 0}
            disabled={count === 0}
            onClick={() => {
              if (!dragged.current) onState(takePiece(state, type))
            }}
            onPointerDown={(e) => down(type, e)}
            onPointerMove={move}
            onPointerUp={drop}
            onPointerCancel={() => {
              start.current = null
              setHeld(null)
            }}
          >
            <PieceIcon icon={`w${type.toUpperCase()}`} size={layout.wide ? 64 : 44} />
            <span>{count > 1 ? `×${count}` : ' '}</span>
          </button>
        )
      })}
      {held && (
        <div className="kid-held" style={{ left: held.x, top: held.y }}>
          <PieceIcon icon={`w${held.type.toUpperCase()}`} size={size} />
        </div>
      )}
    </div>
  )
}
