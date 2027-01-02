import type { Square } from 'chess.js'
import { useEffect, useState, type ReactNode } from 'react'
import { attacks, checkArrows, inCheck, kingOf, wayMoves } from '../../core/kids/attack'
import { colorAt, type KidMove } from '../../core/kids/board'
import type { GameState, KidGame } from '../../core/kids/game'
import { withRound, type KidProgress, type KidProgressMap } from '../../core/kids/progress'
import type { KidLine } from '../../core/kids/types'
import { t } from '../../i18n'
import { navigate } from '../router'
import { useJournal } from './journal'
import { KidBoard } from './KidBoard'
import { KidButton, PlayFrame } from './parts'
import { playKid } from './sounds'
import type { UpdateKid } from './useKidProgress'
import { today } from './useToday'

/** Long enough to see that the lynx is the one moving. */
const LYNX_MS = 900

export interface GameProps {
  id: string
  all: KidProgressMap
  progress: KidProgress | undefined
  update: UpdateKid
}

/** How one small game looks and what the fox says in it. */
export interface GameLook<S extends GameState> {
  game: KidGame<S>
  title: KidLine
  rules: KidLine
  draw: KidLine
  /** What the red squares of the second round mean, when it is more than losing a piece. */
  lantern?: KidLine
  /** Every piece shows what it is worth. */
  values?: boolean
  /** Next to the close button: points, flags, moves left. */
  status?: (state: S) => ReactNode
  /** How this game ended, when "You won" or "The lynx won" does not say it all. */
  end?: (state: S) => KidLine | null
  /** Something the child has to know now; also asked while the lynx thinks. */
  note?: (state: S) => KidLine | null
}

/**
 * A small game against the lynx. Who does not win plays a second round with the lantern on: the
 * squares where the chosen piece would be lost turn red. After that the way is open either way.
 */
export function GameScreen<S extends GameState>({
  id,
  progress,
  update,
  look,
}: GameProps & { look: GameLook<S> }) {
  const { game } = look
  const [state, setState] = useState(game.start)
  const [lantern, setLantern] = useState(() => (progress?.lostRounds ?? 0) > 0)
  const [round, setRound] = useState(0)
  const [selected, setSelected] = useState<Square | null>(null)
  /** A piece of the lynx that shows where it looks. */
  const [looking, setLooking] = useState<Square | null>(null)
  const [last, setLast] = useState<KidMove | null>(null)
  /** Why the piece went back. */
  const [refused, setRefused] = useState<KidLine | null>(null)
  const { board, turn, result } = state
  const moving = result === null && turn === 'w'
  const open = Boolean(progress?.finishedOn)
  const journal = useJournal()

  const apply = (move: KidMove) => {
    const next = game.play(state, move)
    if (!last) {
      journal.at('game')
      if (lantern) journal.light()
    }
    setState(next)
    setLast(move)
    setSelected(null)
    setLooking(null)
    setRefused(null)
    if (next.result) {
      const won = next.result === 'white'
      if (won) playKid('finish', 0.15)
      // Without a win the first round is followed by another one.
      const over = won || open || (progress?.lostRounds ?? 0) > 0
      journal.result(won ? 'won' : next.result === 'black' ? 'lost' : 'draw', over)
      update(id, (p) => withRound(p, won, today()))
    }
  }

  useEffect(() => {
    if (result !== null || turn !== 'b') return
    const timer = window.setTimeout(() => {
      const move = game.lynx(state, Math.random)
      if (move) apply(move)
    }, LYNX_MS)
    return () => window.clearTimeout(timer)
    // `apply` only depends on `state`.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [state])

  const from = (square: Square) =>
    game
      .moves(state)
      .filter((move) => move.from === square)
      .map((move) => move.to)
  const dots = moving && selected ? from(selected) : []
  const risky = lantern && dots.length > 0 ? game.risky(state, selected!) : []

  const move = (m: KidMove): boolean => {
    if (!moving) return false
    if (from(m.from).includes(m.to)) {
      apply(m)
      return true
    }
    // The piece goes that way, but the king would stay in danger. Without a king the move is only
    // not allowed any more, as after the last move of "collect".
    const goes = wayMoves(board, 'w').some((way) => way.from === m.from && way.to === m.to)
    if (goes && kingOf(board, 'w')) {
      setRefused(inCheck(board, 'w') ? 'kids.wrong.stillCheck' : 'kids.wrong.exposed')
      setSelected(null)
    }
    return false
  }

  const tap = (square: Square) => {
    setRefused(null)
    const color = colorAt(board, square)
    if (color === 'w') {
      setSelected(square === selected ? null : square)
      setLooking(null)
    } else if (selected && move({ from: selected, to: square })) return
    else {
      setSelected(null)
      setLooking(color === 'b' && square !== looking ? square : null)
    }
  }

  const again = (withLantern: boolean) => {
    setState(game.start())
    setRound(round + 1)
    setLantern(withLantern)
    setSelected(null)
    setLooking(null)
    setLast(null)
    setRefused(null)
  }

  const end = result && look.end?.(state)
  const line: KidLine = end
    ? end
    : result === 'white'
      ? 'kids.game.won'
      : result === 'black'
        ? 'kids.game.lost'
        : result === 'draw'
          ? look.draw
          : turn === 'b'
            ? (look.note?.(state) ?? 'kids.game.lynx')
            : refused
              ? refused
              : looking
                ? 'kids.ask.looks'
                : (look.note?.(state) ??
                  (last
                    ? 'kids.game.yours'
                    : lantern
                      ? (look.lantern ?? 'kids.game.lantern')
                      : look.rules))

  const passed = result !== null && open && result !== 'white'
  return (
    <PlayFrame
      title={look.title}
      turn={round}
      says={passed ? [line, 'kids.game.passed'] : [line]}
      pose={result === 'white' ? 'jump' : result ? 'think' : 'stand'}
      rival={turn === 'b' && result === null ? 'speaks' : 'quiet'}
      steps={look.status?.(state)}
      board={
        <KidBoard
          key={round}
          id="kid-game"
          board={board}
          active={moving}
          selected={selected ?? last?.to}
          dots={dots}
          looks={moving && looking ? attacks(board, looking) : []}
          values={look.values}
          bad={dots.filter((square) => risky.includes(square))}
          good={result === 'white' && last ? [last.to] : []}
          hop={result === 'white' && last ? last.to : null}
          threats={checkArrows(board)}
          onSquare={tap}
          onDrop={move}
          onLift={(square) => {
            setSelected(square)
            setLooking(null)
          }}
        />
      }
      foot={
        result &&
        (open ? (
          <>
            <KidButton
              small
              onClick={() => {
                journal.again()
                again(false)
              }}
            >
              {t('kids.map.replay')}
            </KidButton>
            <KidButton main onClick={() => navigate({ name: 'kids', view: 'map' })}>
              {t('kids.continue')}
            </KidButton>
          </>
        ) : (
          <KidButton main onClick={() => again(true)}>
            {t('kids.game.round2')}
          </KidButton>
        ))
      }
    >
      <p className={result === 'white' ? 'kid-good' : undefined}>{t(line)}</p>
      {passed && <p className="kid-bubble-sub">{t('kids.game.passed')}</p>}
    </PlayFrame>
  )
}
