import '@fontsource-variable/baloo-2'
import './kids.css'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import {
  INTRO_ID,
  isCamping,
  nodeState,
  thirdStar,
  withFinish,
  type KidProgressMap,
} from '../../core/kids/progress'
import { armyOf } from '../../core/kids/army'
import { nodeOf } from '../../core/kids/path'
import { isBuilt, stopOf } from '../../core/kids/stops'
import { navigate, redirect, type Route } from '../router'
import { PlaySceneContext } from './art'
import { IntroScreen } from './IntroScreen'
import { ChallengeLink, ChallengeScreen } from './ChallengeScreen'
import { Game } from './Game'
import { JournalContext, useRecorder } from './journal'
import { keepStorage } from './keep'
import { KidLayoutContext, useMeasuredLayout } from './layout'
import { LookScreen } from './LookScreen'
import { MapScreen } from './MapScreen'
import { PieceCard } from './PieceCard'
import { rememberKids } from './profile'
import { ReviewScreen } from './ReviewScreen'
import { wakeKidSounds } from './sounds'
import { StopScreen } from './StopScreen'
import { TitleScreen } from './TitleScreen'
import { isTrial } from './trial'
import { useKidProgress, type UpdateKid } from './useKidProgress'
import { today } from './useToday'
import { useVoiceFiles } from './voice'

type KidsRoute = Extract<Route, { name: 'kids' }>

type LockableOrientation = ScreenOrientation & { lock?: (to: 'any') => Promise<void> }

/** The installed app is fixed to portrait; the kids mode may also be held sideways. */
function useFreeRotation() {
  useEffect(() => {
    const orientation = screen.orientation as LockableOrientation | undefined
    // Only works in an installed app; elsewhere the browser refuses, which is fine.
    void orientation?.lock?.('any').catch(() => undefined)
    return () => orientation?.unlock?.()
  }, [])
}

/** The kids mode: its own screens, progress and look, apart from the grown-up pages. */
export function KidsApp({ route }: { route: KidsRoute }) {
  const room = useRef<HTMLDivElement>(null)
  const layout = useMeasuredLayout(room)
  const looking = route.view === 'look'
  useFreeRotation()
  useVoiceFiles(!looking)
  useEffect(() => {
    document.addEventListener('pointerdown', wakeKidSounds, true)
    document.addEventListener('pointerup', wakeKidSounds, true)
    return () => {
      document.removeEventListener('pointerdown', wakeKidSounds, true)
      document.removeEventListener('pointerup', wakeKidSounds, true)
    }
  }, [])

  return (
    <div
      className={layout.wide ? 'kid kid-wide' : 'kid kid-tall'}
      style={{ '--u': `${layout.u}px` } as CSSProperties}
    >
      <div className="kid-room" ref={room}>
        <KidLayoutContext value={layout}>
          {looking ? <LookScreen key={route.id} code={route.id} /> : <Journey route={route} />}
        </KidLayoutContext>
      </div>
    </div>
  )
}

/** Everything that belongs to the child who plays on this device. */
function Journey({ route }: { route: Exclude<KidsRoute, { view: 'look' }> }) {
  const { all, update } = useKidProgress()
  // A challenge may also be opened by the grown-up who sends it; that phone stays as it is.
  const [sent] = useState(route.view === 'challenge' && route.id !== undefined)
  // A look at the title screen does not make this a child's device yet; going on does.
  const playing = route.view !== undefined
  useEffect(() => {
    if (isTrial() || sent) return
    if (playing) rememberKids(true)
    // Weeks of play are in here; the grown-up's page tells when the browser does not promise.
    void keepStorage()
  }, [sent, playing])
  return all && <Screen route={route} all={all} update={update} />
}

function Screen({
  route,
  all,
  update,
}: {
  route: Exclude<KidsRoute, { view: 'look' }>
  all: KidProgressMap
  update: UpdateKid
}) {
  switch (route.view) {
    case undefined:
      return <TitleScreen introDone={Boolean(all[INTRO_ID]?.finishedOn)} />
    case 'start':
      return (
        <IntroScreen
          onDone={() => {
            update(INTRO_ID, (p) => withFinish(p, false, today()))
            navigate({ name: 'kids', view: 'map' })
          }}
        />
      )
    case 'map':
      return <MapScreen all={all} />
    case 'review':
      return <ReviewScreen all={all} />
    case 'piece':
      return <Card key={route.id} id={route.id} all={all} />
    case 'challenge':
      return route.id ? <ChallengeLink code={route.id} all={all} /> : <ChallengeScreen all={all} />
    default:
      return (
        <Place
          key={`${route.view}:${route.id}`}
          star={route.view === 'star'}
          id={route.id}
          all={all}
          update={update}
        />
      )
  }
}

/** Only a piece that is on the table has something to show. */
function Card({ id, all }: { id: string; all: KidProgressMap }) {
  const piece = armyOf(all).find((collected) => collected === id)
  useEffect(() => {
    if (!piece) redirect({ name: 'kids', view: 'map' })
  }, [piece])
  return piece ? <PieceCard piece={piece} /> : null
}

/** A place on the map, if the child may be there; a link to a locked one leads to the map. */
function Place({
  id,
  star,
  all,
  update,
}: {
  id: string
  star: boolean
  all: KidProgressMap
  update: UpdateKid
}) {
  // Decided on the way in: finishing the stop must not throw the child out of it.
  const [allowed] = useState(() => {
    const day = today()
    if (!isBuilt(id) || nodeState(all, id) === 'locked' || isCamping(all, id, day)) return false
    return !star || (stopOf(id) !== undefined && thirdStar(all[id], day) === 'open')
  })
  useEffect(() => {
    if (!allowed) redirect({ name: 'kids', view: 'map' })
  }, [allowed])
  if (!allowed) return null
  return <Visit id={id} star={star} all={all} update={update} />
}

function Visit({
  id,
  star,
  all,
  update,
}: {
  id: string
  star: boolean
  all: KidProgressMap
  update: UpdateKid
}) {
  const stop = stopOf(id)
  const journal = useRecorder(
    id,
    star ? 'star' : stop ? 'learn' : 'game',
    Boolean(all[id]?.finishedOn),
  )
  return (
    <JournalContext value={journal}>
      <PlaySceneContext value={nodeOf(id)?.region === 'castle' ? 'castle' : 'task'}>
        {stop ? (
          <StopScreen stop={stop} star={star} all={all} update={update} />
        ) : (
          <Game id={id} all={all} progress={all[id]} update={update} />
        )}
      </PlaySceneContext>
    </JournalContext>
  )
}
