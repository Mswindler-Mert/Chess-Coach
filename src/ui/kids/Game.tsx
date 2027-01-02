import { checkHunt, FLAGS_TO_WIN, type CheckHunt, type Flag } from '../../core/kids/checkHunt'
import { typeAt } from '../../core/kids/board'
import { collect, type Collect } from '../../core/kids/collect'
import { hasBoth, isCircling, lastChase, type LastChase } from '../../core/kids/lastChase'
import { pawnWar, type PawnWar } from '../../core/kids/pawnWar'
import type { KidLine } from '../../core/kids/types'
import { t } from '../../i18n'
import { FOX_FACE, LYNX } from './art'
import { FirstGame } from './FirstGame'
import { GameScreen, type GameLook, type GameProps } from './GameScreen'
import { PieceIcon } from './PieceIcon'

const PAWN_WAR: GameLook<PawnWar> = {
  game: pawnWar,
  title: 'kids.stop.pawn-war',
  rules: 'kids.war.rules',
  draw: 'kids.war.draw',
}

const COLLECT: GameLook<Collect> = {
  game: collect,
  title: 'kids.stop.collect',
  rules: 'kids.collect.rules',
  draw: 'kids.collect.draw',
  values: true,
  status: ({ points, left }) => (
    <Score mine={points.w} theirs={points.b}>
      {t('kids.game.left', { count: Math.ceil(left / 2) })}
    </Score>
  ),
  note: ({ left, turn }) => (left === 0 && turn === 'w' ? 'kids.collect.takeBack' : null),
}

const HUNT: GameLook<CheckHunt> = {
  game: checkHunt,
  title: 'kids.stop.check-hunt',
  rules: 'kids.hunt.rules',
  draw: 'kids.hunt.draw',
  end: ({ end, result }) =>
    end === 'stalemate'
      ? 'kids.hunt.stalemate'
      : end === 'mate'
        ? result === 'white'
          ? 'kids.hunt.mate'
          : 'kids.hunt.mated'
        : null,
  status: ({ flags, left }) => (
    <div className="kid-score">
      <Flags face={FOX_FACE.stand} name={t('kids.game.you')} color="w" flags={flags.w} />
      <Flags face={LYNX} name={t('kids.lynx')} color="b" flags={flags.b} />
      <small>{t('kids.game.left', { count: Math.max(0, Math.ceil(left / 2)) })}</small>
    </div>
  ),
  note: huntNote,
}

function huntNote({ board, pending, extra, gained, flags, turn }: CheckHunt): KidLine | null {
  if (pending.length > 0) {
    if (turn === 'w') return 'kids.hunt.inCheck'
    return pending.every((square) => flags.w.includes(typeAt(board, square)!))
      ? 'kids.hunt.again'
      : 'kids.hunt.pending'
  }
  if (gained === 'w') return 'kids.hunt.mine'
  if (gained === 'b') return flags.b.at(-1) === 'gift' ? 'kids.hunt.taken' : 'kids.hunt.theirs'
  return extra ? 'kids.hunt.extra' : null
}

const CHASE: GameLook<LastChase> = {
  game: lastChase,
  title: 'kids.stop.last-chase',
  rules: 'kids.chase.rules',
  draw: 'kids.chase.moves',
  lantern: 'kids.chase.lantern',
  end: ({ end }) => end && CHASE_ENDS[end],
  status: ({ left }) => (
    <div className="kid-score">
      <small>{t('kids.game.left', { count: left })}</small>
    </div>
  ),
  note: (state) => {
    if (state.turn === 'b') return null
    if (state.lost) return 'kids.chase.lost'
    if (!isCircling(state)) return null
    return hasBoth(state) ? 'kids.chase.other' : 'kids.chase.king'
  },
}

const CHASE_ENDS = {
  mate: 'kids.chase.mate',
  stalemate: 'kids.chase.stalemate',
  moves: 'kids.chase.moves',
  pieces: 'kids.chase.pieces',
} as const satisfies Record<NonNullable<LastChase['end']>, KidLine>

/** The flags of one side, each with the piece that earned it. */
function Flags({
  face,
  name,
  color,
  flags,
}: {
  face: string
  name: string
  color: 'w' | 'b'
  flags: readonly Flag[]
}) {
  return (
    <span
      className="kid-flags"
      role="img"
      aria-label={`${name}: ${t('kids.hunt.flags', { count: flags.length })}`}
    >
      <img src={face} alt="" />
      {Array.from({ length: FLAGS_TO_WIN }, (_, i) => {
        const flag = flags[i]
        return (
          <i key={i} data-on={flag !== undefined || undefined}>
            {flag === 'gift' ? (
              <svg viewBox="0 0 24 24" fill="none" stroke="#12305a" strokeWidth="2.6">
                <path d="M6 21V4h11l-3 4 3 4H6" strokeLinejoin="round" strokeLinecap="round" />
              </svg>
            ) : (
              flag && <PieceIcon icon={color + flag.toUpperCase()} size={30} />
            )}
          </i>
        )
      })}
    </span>
  )
}

/** What both sides have so far. */
function Score({ mine, theirs, children }: { mine: number; theirs: number; children: string }) {
  return (
    <div className="kid-score">
      <span>
        <img src={FOX_FACE.stand} alt={t('kids.game.you')} />
        {mine}
      </span>
      <span>
        <img src={LYNX} alt={t('kids.lynx')} />
        {theirs}
      </span>
      <small>{children}</small>
    </div>
  )
}

/** The small games at the end of the regions. */
export function Game(props: GameProps) {
  switch (props.id) {
    case 'pawn-war':
      return <GameScreen {...props} look={PAWN_WAR} />
    case 'collect':
      return <GameScreen {...props} look={COLLECT} />
    case 'check-hunt':
      return <GameScreen {...props} look={HUNT} />
    case 'last-chase':
      return <GameScreen {...props} look={CHASE} />
    case 'first-game':
      return <FirstGame {...props} />
    default:
      return null
  }
}
