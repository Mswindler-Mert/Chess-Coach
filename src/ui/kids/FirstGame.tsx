import type { Color, Square } from 'chess.js'
import { useEffect, useState } from 'react'
import { attacks, checkArrows, inCheck, wayMoves } from '../../core/kids/attack'
import { colorAt, type KidMove, type Placement } from '../../core/kids/board'
import { castleWays } from '../../core/kids/castle'
import {
  acceptResign,
  canUndo,
  childPlays,
  hasWon,
  isChildsTurn,
  isPlayable,
  lastMove,
  light,
  lynxChooses,
  lynxLooks,
  lynxPlays,
  matchBoard,
  matchMoves,
  offersToResign,
  startMatch,
  takenFrom,
  turnOf,
  undo,
  type Match,
} from '../../core/kids/match'
import { starCount, starsOf, withMatch, withSave } from '../../core/kids/progress'
import type { KidLine } from '../../core/kids/types'
import { t } from '../../i18n'
import { navigate } from '../router'
import { ArriveScreen } from './ArriveScreen'
import { FOX_FACE, LYNX } from './art'
import type { GameProps } from './GameScreen'
import { useJournal } from './journal'
import { KidBoard } from './KidBoard'
import { useKidLayout } from './layout'
import { KidButton, PlayFrame } from './parts'
import { PieceIcon } from './PieceIcon'
import { playKid } from './sounds'
import { today } from './useToday'

const LYNX_MS = 1100
/** Longer when the fox has just said something that matters. */
const READ_MS = 2200
/** How long "Sure?" waits for the second tap. */
const SURE_MS = 3000

const WORRIED: readonly KidLine[] = ['kids.match.check', 'kids.match.danger']

/** Why a move that the child tried is not allowed, when there is something to say about it. */
function refusal(board: Placement, { from, to }: KidMove): KidLine | null {
  if (board[from] === 'wK' && from === 'e1' && !board[to]) {
    const way = castleWays(board).find(({ move }) => move.to === to)
    if (way) return way.bar ? `kids.castle.${way.bar}` : 'kids.match.noCastle'
  }
  const goesThere = wayMoves(board, 'w').some((way) => way.from === from && way.to === to)
  if (!goesThere) return null
  return inCheck(board, 'w') ? 'kids.wrong.stillCheck' : 'kids.wrong.exposed'
}

/** The first real game: from the first move to the end, with lantern and take-backs. */
export function FirstGame({ id, all, progress, update }: GameProps) {
  const [match, setMatch] = useState<Match>(() => {
    const save = progress?.save
    return save?.phase === 'match' && isPlayable(save.match) ? save.match : startMatch()
  })
  /** What the child had before this match. */
  const [before, setBefore] = useState(progress)
  const firstTime = !before?.finishedOn
  /** Goes up with every new match. */
  const [round, setRound] = useState(0)
  const [arrived, setArrived] = useState(false)
  const [selected, setSelected] = useState<Square | null>(null)
  /** A piece of the lynx that shows where it looks. */
  const [looking, setLooking] = useState<Square | null>(null)
  const [refused, setRefused] = useState<KidLine | null>(null)

  const board = matchBoard(match)
  const mine = isChildsTurn(match)
  const won = hasWon(match)
  const last = lastMove(match)
  const journal = useJournal()

  const calm = () => {
    setSelected(null)
    setLooking(null)
    setRefused(null)
  }
  const go = (next: Match) => {
    if (next === match) return
    setMatch(next)
    calm()
    if (next.end) {
      const lost = next.end === 'mated'
      if (hasWon(next)) playKid('finish', 0.15)
      journal.result(hasWon(next) ? 'won' : lost ? 'lost' : 'draw', true)
    } else if (next.moves.length > 0) journal.at('game')
    update(id, (p) =>
      next.end
        ? withMatch(p, hasWon(next), today())
        : withSave(p, { phase: 'match', match: next }, today()),
    )
  }

  const startOver = () => {
    // Until the castle has been shown, the next end still leads there.
    if (arrived) setBefore(progress)
    setArrived(false)
    setRound(round + 1)
    go(startMatch())
  }
  const playAgain = () => {
    journal.again()
    startOver()
  }

  const takeBack = () => {
    journal.undo()
    go(undo(match))
  }

  const thinking = match.end === null && turnOf(match) === 'b'
  useEffect(() => {
    if (!thinking) return
    const timer = window.setTimeout(
      () => {
        const move = lynxChooses(match, Math.random)
        if (move) go(lynxPlays(match, move))
      },
      match.say === 'kids.match.noCastle' ? READ_MS : LYNX_MS,
    )
    return () => window.clearTimeout(timer)
    // `go` only depends on `match`.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [match, thinking])

  const dots =
    mine && selected
      ? matchMoves(match)
          .filter((way) => way.from === selected)
          .map((way) => way.to)
      : []

  const move = (way: KidMove): boolean => {
    if (!mine) return false
    const next = childPlays(match, way)
    if (next === match) {
      calm()
      setRefused(refusal(board, way))
      return false
    }
    go(next)
    return true
  }

  const tap = (square: Square) => {
    const color = colorAt(board, square)
    if (color !== 'w' && selected && dots.includes(square)) {
      move({ from: selected, to: square })
    } else if (color === 'w') {
      calm()
      setSelected(square === selected ? null : square)
    } else if (selected) move({ from: selected, to: square })
    else {
      calm()
      setLooking(color === 'b' && square !== looking ? square : null)
    }
  }

  if (arrived) return <ArriveScreen all={all} won={won} onAgain={playAgain} />
  // The castle is reached once; later only a new star is worth a stop there.
  const arrives = firstTime || starCount(starsOf(progress)) > starCount(starsOf(before))
  const worried = match.end ? !won : WORRIED.includes(match.say)
  const say = refused ?? (looking ? 'kids.ask.looks' : match.say)
  const says: KidLine[] = [say]
  if (say === match.say && match.sub) says.push(match.sub)
  if (match.end && firstTime) says.push('kids.match.journey')
  return (
    <PlayFrame
      title="kids.stop.first-game"
      says={says}
      pose={won ? 'jump' : worried || refused ? 'think' : 'stand'}
      rival={thinking ? 'speaks' : 'quiet'}
      steps={<Taken match={match} />}
      board={
        <KidBoard
          key={round}
          id="kid-match"
          board={board}
          active={mine}
          selected={selected ?? last?.to}
          dots={dots}
          looks={mine && looking ? attacks(board, looking) : []}
          lit={match.lit ? lynxLooks(match) : []}
          good={won && last ? [last.to] : []}
          hop={match.end === 'mate' && last ? last.to : null}
          threats={checkArrows(board)}
          onSquare={tap}
          onDrop={move}
          onLift={(square) => {
            calm()
            setSelected(square)
          }}
        />
      }
      foot={
        match.end ? (
          <>
            {canUndo(match) && (
              <KidButton small onClick={takeBack}>
                {t('kids.match.undo', { count: match.undos })}
              </KidButton>
            )}
            <KidButton small onClick={playAgain}>
              {t('kids.match.again')}
            </KidButton>
            <KidButton
              main
              onClick={() => (arrives ? setArrived(true) : navigate({ name: 'kids', view: 'map' }))}
            >
              {t('kids.continue')}
            </KidButton>
          </>
        ) : (
          <>
            <KidButton
              small
              waits={!mine || match.lit}
              onClick={() => {
                // With none left the button only says so.
                if (match.lights > 0) journal.light()
                go(light(match))
              }}
            >
              {t('kids.match.lantern', { count: match.lights })}
            </KidButton>
            <KidButton small waits={!canUndo(match)} onClick={takeBack}>
              {t('kids.match.undo', { count: match.undos })}
            </KidButton>
            {offersToResign(match) ? (
              <KidButton main small onClick={() => go(acceptResign(match))}>
                {t('kids.match.accept')}
              </KidButton>
            ) : (
              <Restart waits={match.moves.length < 2} onClick={startOver} />
            )}
          </>
        )
      }
    >
      {says.map((line, i) => (
        <p key={line} className={i > 0 ? 'kid-bubble-sub' : won ? 'kid-good' : undefined}>
          {t(line)}
        </p>
      ))}
    </PlayFrame>
  )
}

/** Starting over throws the game away, so it takes two taps. */
function Restart({ waits, onClick }: { waits: boolean; onClick: () => void }) {
  const [sure, setSure] = useState(false)
  useEffect(() => {
    if (!sure) return
    const timer = window.setTimeout(() => setSure(false), SURE_MS)
    return () => window.clearTimeout(timer)
  }, [sure])
  return (
    <KidButton
      small
      main={sure}
      waits={waits}
      onClick={() => {
        setSure(!sure)
        if (sure) onClick()
      }}
    >
      {t(sure ? 'kids.match.sure' : 'kids.match.restart')}
    </KidButton>
  )
}

/** The pieces each side has taken. */
function Taken({ match }: { match: Match }) {
  const { wide } = useKidLayout()
  const row = (from: Color, face: string, label: KidLine) => (
    <div role="group" aria-label={t(label)}>
      <img src={face} alt="" />
      {takenFrom(match, from).map(({ type, count }) => (
        <span key={type}>
          <PieceIcon icon={from + type.toUpperCase()} size={wide ? 30 : 24} />
          {count > 1 && count}
        </span>
      ))}
    </div>
  )
  return (
    <div className="kid-taken">
      {row('b', FOX_FACE.stand, 'kids.match.youTook')}
      {row('w', LYNX, 'kids.match.lynxTook')}
    </div>
  )
}
