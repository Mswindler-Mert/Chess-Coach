import { collect, type Collect } from '../../core/kids/collect'
import { pawnWar, type PawnWar } from '../../core/kids/pawnWar'
import { t } from '../../i18n'
import { FOX_FACE, LYNX } from './art'
import { GameScreen, type GameLook, type GameProps } from './GameScreen'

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
  note: ({ left }) => (left === 0 ? 'kids.collect.takeBack' : null),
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
    default:
      return null
  }
}
