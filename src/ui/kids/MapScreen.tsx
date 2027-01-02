import { useState, type CSSProperties } from 'react'
import { armyOf, nextStar, type ShelfPiece } from '../../core/kids/army'
import { KID_PATH, nodeOf, REGIONS, type NodeId } from '../../core/kids/path'
import { readChallenge } from '../../core/kids/pick'
import { reviewPick } from '../../core/kids/review'
import {
  isCamping,
  nextNode,
  nodeState,
  starCount,
  starsOf,
  thirdStar,
  totalStars,
  type KidProgress,
  type KidProgressMap,
} from '../../core/kids/progress'
import { isBuilt, stopOf } from '../../core/kids/stops'
import type { KidLine, RegionId } from '../../core/kids/types'
import { t } from '../../i18n'
import { navigate, routeHref } from '../router'
import { ArmyShelf } from './ArmyShelf'
import { FOX, FOX_FACE, SCENES } from './art'
import { useChallenge } from './challenge'
import { useKidLayout } from './layout'
import { NODE_SPOTS, REGION_VIEW, roadPath, type Point } from './mapLayout'
import { KidButton, SceneImage, StarIcon, StarRow, Reading } from './parts'
import { PieceIcon } from './PieceIcon'
import { placeRoute } from './places'
import { u } from './units'
import { useToday } from './useToday'

type Node = (typeof KID_PATH)[number]

/** Drawn size of the phone map and of the card below it. */
const TALL_MAP = { width: 390, height: 674 }
const TALL_CARD = 170

const inRegion = (region: RegionId) => KID_PATH.filter((n) => n.region === region)

export function MapScreen({ all }: { all: KidProgressMap }) {
  const layout = useKidLayout()
  const next = nextNode(all)
  const home = next?.id ?? 'first-game'
  // At the end of the road: the first stop that still has a star to give.
  const [chosen, setChosen] = useState<NodeId>(next?.id ?? nextStar(all) ?? home)
  const region = nodeOf(chosen)!.region

  const goRegion = (to: RegionId) => setChosen(next?.region === to ? next.id : inRegion(to)[0]!.id)

  const shared = { all, home, chosen, choose: setChosen }
  const card = <PlaceCard all={all} id={chosen} onBack={() => setChosen(home)} />
  const stars = totalStars(all)
  const starPill = (
    <div
      className="kid-pill"
      aria-label={t('kids.map.stars', { count: stars })}
      style={{ height: u(layout.wide ? 52 : 44), padding: `0 ${u(16)}`, fontSize: u(24) }}
    >
      <StarIcon size={24} />
      {stars}
    </div>
  )
  const back = (
    <a className="kid-square-btn" href={routeHref({ name: 'kids' })} aria-label={t('kids.title')}>
      <Chevron />
    </a>
  )
  const count = (r: RegionId) => {
    const stops = inRegion(r).filter((n) => n.no !== null)
    return `${stops.filter((n) => all[n.id]?.finishedOn).length}/${stops.length}`
  }

  if (layout.wide) {
    return (
      <>
        <SceneImage scene="map" />
        <div className="kid-stage" style={{ width: u(1280), height: u(800) }}>
          <Road spots="wide" nodes={KID_PATH} width={1280} height={800} home={home} />
          {KID_PATH.map((node) => (
            <MapNode key={node.id} node={node} spot={NODE_SPOTS[node.id].wide} {...shared} />
          ))}
          <WalkingFox spot={NODE_SPOTS[home].wide} />
          <div style={{ position: 'absolute', left: u(32), top: u(26) }}>{back}</div>
          <div className="kid-tabs" style={{ position: 'absolute', left: u(320), top: u(24) }}>
            {REGIONS.map((r) => (
              <button key={r} type="button" aria-pressed={r === region} onClick={() => goRegion(r)}>
                {t(`kids.region.${r}`)} <span>{count(r)}</span>
              </button>
            ))}
          </div>
          <div style={{ position: 'absolute', right: u(32), top: u(24) }}>{starPill}</div>
          <div style={{ position: 'absolute', left: u(320), top: u(92), width: u(640) }}>
            {card}
            <div style={{ display: 'flex', alignItems: 'center', gap: u(16), marginTop: u(12) }}>
              <ArmyShelf army={armyOf(all)} size={50} onPick={showPiece} />
              <ReviewButton all={all} />
              <ChallengeFlag all={all} />
            </div>
          </div>
        </div>
      </>
    )
  }

  const at = REGIONS.indexOf(region)
  // Shorter screens get a smaller map; the picture is then stretched to reach the edges.
  const area = layout.height - TALL_CARD
  const scale = Math.min(1, area / TALL_MAP.height, layout.width / TALL_MAP.width)
  const stretch = Math.max(1, layout.width / (TALL_MAP.width * scale))
  const view = REGION_VIEW[region]
  const nodes = inRegion(region)
  return (
    <>
      <div
        style={{
          position: 'absolute',
          inset: `0 0 ${u(TALL_CARD - 20)}`,
          overflow: 'hidden',
          background: '#0e2246',
        }}
      >
        <div
          style={
            {
              position: 'absolute',
              left: '50%',
              bottom: u(20),
              translate: '-50% 0',
              '--u': `${layout.u * scale}px`,
              width: u(TALL_MAP.width),
              height: u(TALL_MAP.height),
            } as CSSProperties
          }
        >
          <div
            style={{
              position: 'absolute',
              inset: 0,
              scale: String(stretch),
              transformOrigin: '50% 100%',
            }}
          >
            <img
              className="kid-tall-picture"
              src={SCENES.map.tall}
              alt=""
              style={{
                left: u(-view.x),
                width: u(640),
                height: u(1138),
                transform: `translateY(${u(-view.y)})`,
              }}
            />
          </div>
          <Road spots="tall" nodes={nodes} {...TALL_MAP} home={home} />
          {nodes.map((node) => (
            <MapNode key={node.id} node={node} spot={NODE_SPOTS[node.id].tall} {...shared} />
          ))}
          {nodes.some((n) => n.id === home) && <WalkingFox spot={NODE_SPOTS[home].tall} />}
        </div>
      </div>
      <div
        style={{
          position: 'absolute',
          inset: `${u(12)} ${u(12)} auto`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        {back}
        <div style={{ display: 'flex', alignItems: 'center', gap: u(6) }}>
          <button
            type="button"
            className="kid-square-btn"
            aria-label={t('kids.map.prev')}
            disabled={at === 0}
            onClick={() => goRegion(REGIONS[at - 1]!)}
          >
            <Chevron />
          </button>
          <div
            className="kid-pill"
            style={{
              justifyContent: 'center',
              width: u(112),
              height: u(44),
              fontSize: u(19),
            }}
          >
            {t(`kids.region.${region}`)} {count(region)}
          </div>
          <button
            type="button"
            className="kid-square-btn"
            aria-label={t('kids.map.next')}
            disabled={at === REGIONS.length - 1}
            onClick={() => goRegion(REGIONS[at + 1]!)}
          >
            <Chevron right />
          </button>
        </div>
        {starPill}
      </div>
      <div
        style={{
          position: 'absolute',
          inset: `${u(60)} 0 auto`,
          display: 'flex',
          justifyContent: 'center',
        }}
      >
        <ArmyShelf army={armyOf(all)} size={30} onPick={showPiece} />
        <div style={{ position: 'absolute', left: u(12), top: 0 }}>
          <ReviewButton all={all} />
        </div>
        <div style={{ position: 'absolute', right: u(12), top: 0 }}>
          <ChallengeFlag all={all} />
        </div>
      </div>
      <div style={{ position: 'absolute', inset: 'auto 0 0', height: u(TALL_CARD) }}>{card}</div>
    </>
  )
}

const showPiece = (piece: ShelfPiece) => navigate({ name: 'kids', view: 'piece', id: piece })

/** Old questions once more, for a child that wants to. It never calls for attention. */
function ReviewButton({ all }: { all: KidProgressMap }) {
  if (!reviewPick(all, 0)) return null
  return (
    <a
      className="kid-square-btn"
      href={routeHref({ name: 'kids', view: 'review' })}
      aria-label={t('kids.map.review')}
    >
      <Again />
    </a>
  )
}

const Again = () => (
  <svg
    aria-hidden="true"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    style={{ width: '54%', height: '54%' }}
  >
    <path d="M19 12a7 7 0 1 1-2.500-5.400M17.500 3v4.500H13" />
  </svg>
)

/** Somebody has sent a challenge. It waits here and never comes up by itself. */
function ChallengeFlag({ all }: { all: KidProgressMap }) {
  const waiting = useChallenge()
  if (!waiting || !readChallenge(all, waiting)) return null
  return (
    <a
      className="kid-square-btn kid-flag"
      href={routeHref({ name: 'kids', view: 'challenge' })}
      aria-label={t('kids.dare.flag')}
    >
      <Flag />
    </a>
  )
}

const Flag = () => (
  <svg aria-hidden="true" viewBox="0 0 24 24" style={{ width: '54%', height: '54%' }}>
    <path d="M6 21V4" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    <path d="M6 4h13l-4 4.500 4 4.500H6z" fill="currentColor" />
  </svg>
)

function Chevron({ right = false }: { right?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="3.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={right ? 'M9 5l7 7-7 7' : 'M15 5l-7 7 7 7'} />
    </svg>
  )
}

/** The road: dark edge, blue way, and yellow as far as the child has come. */
function Road({
  spots,
  nodes,
  width,
  height,
  home,
}: {
  spots: 'wide' | 'tall'
  nodes: readonly Node[]
  width: number
  height: number
  home: NodeId
}) {
  const points = nodes.map((n): Point => NODE_SPOTS[n.id][spots])
  const reached = nodes.findIndex((n) => n.id === home)
  const first = KID_PATH.findIndex((n) => n.id === nodes[0]!.id)
  const behind = KID_PATH.findIndex((n) => n.id === home) > first + nodes.length - 1
  const walked = behind ? points : points.slice(0, reached + 1)
  const line = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${width} ${height}`}
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
    >
      <path d={roadPath(points)} stroke="#081a35" strokeOpacity="0.7" strokeWidth="20" {...line} />
      <path d={roadPath(points)} stroke="#5b8fc9" strokeWidth="11" {...line} />
      <path d={roadPath(walked)} stroke="#ffcf3f" strokeWidth="11" {...line} />
    </svg>
  )
}

function WalkingFox({ spot }: { spot: Point }) {
  // Left of the button, or right of it and lower at the edge, where the names leave room.
  const edge = spot.x < 190
  return (
    <img
      src={FOX.stand}
      alt=""
      style={{
        position: 'absolute',
        left: u(edge ? spot.x + 44 : spot.x - 142),
        top: u(edge ? spot.y - 34 : spot.y - 78),
        width: u(80),
        height: u(98),
        objectFit: 'contain',
        pointerEvents: 'none',
      }}
    />
  )
}

const DISC = {
  done: ['#17814a', '#0d3f24', '#ffffff'],
  current: ['#ffcf3f', '#c08a00', '#2b1d00'],
  locked: ['#2f62a6', '#0a1f3d', '#ffffff'],
} as const

function MapNode({
  node,
  spot,
  all,
  chosen,
  choose,
}: {
  node: Node
  spot: Point
  all: KidProgressMap
  chosen: NodeId
  choose: (id: NodeId) => void
}) {
  const state = nodeState(all, node.id)
  const stars = starsOf(all[node.id])
  const on = chosen === node.id
  const size = state === 'current' ? 76 : node.no === null ? 50 : 62
  const [fill, shade, ink] = DISC[state]
  const name = t(node.name)
  const status =
    state === 'done' && node.no !== null
      ? t('kids.map.stars', { count: starCount(stars) })
      : t(`kids.map.${state}`)
  return (
    <button
      type="button"
      className="kid-node"
      aria-pressed={on}
      aria-label={`${
        node.no === null ? t('kids.map.game', { name }) : t('kids.map.stop', { no: node.no, name })
      }, ${status}`}
      onClick={() => choose(node.id)}
      style={{ left: u(spot.x - 84), top: u(spot.y - size / 2) }}
    >
      <span
        className="kid-node-disc"
        style={{
          width: u(size),
          height: u(size),
          background: fill,
          color: ink,
          boxShadow: [
            `0 ${u(6)} 0 ${shade}`,
            on
              ? `0 0 0 ${u(5)} #ffffff`
              : state === 'current' && `0 0 0 ${u(7)} rgba(255, 207, 63, 0.35)`,
          ]
            .filter(Boolean)
            .join(', '),
        }}
      >
        {node.icon ? <PieceIcon icon={node.icon} size={size * 0.72} /> : <Flag />}
      </span>
      {node.no !== null && (
        <span className="kid-node-no" style={{ left: u(84 - size / 2 - 8) }}>
          {node.no}
        </span>
      )}
      {stars.first && node.no !== null && (
        <span className="kid-node-stars">
          <StarRow stars={stars} size={19} />
        </span>
      )}
      <span
        className="kid-node-name"
        style={{
          marginTop: u(stars.first && node.no !== null ? 2 : 10),
          boxShadow: on ? `0 0 0 ${u(2)} #ffcf3f` : undefined,
        }}
      >
        {name}
      </span>
    </button>
  )
}

/** The stars of the real game are for winning it. */
function matchGoal(progress: KidProgress | undefined): KidLine {
  const { first, second, third } = starsOf(progress)
  if (!first || third) return 'kids.goal.first-game'
  return second ? 'kids.map.matchAgain' : 'kids.map.matchWin'
}

/** What can be done at the chosen place. */
function PlaceCard({ all, id, onBack }: { all: KidProgressMap; id: NodeId; onBack: () => void }) {
  const { wide } = useKidLayout()
  const node = nodeOf(id)!
  const today = useToday()
  const state = nodeState(all, id)
  const before = nextNode(all)
  const building = !isBuilt(id)
  const camping = !building && state === 'current' && isCamping(all, id, today)
  const star = state === 'done' && stopOf(id) && thirdStar(all[id], today) === 'open'
  const open = state !== 'locked' && !building && !camping
  const name = t(node.name)
  const text = building
    ? t('kids.map.building')
    : state === 'locked' && before
      ? t('kids.map.before', { name: t(before.name) })
      : camping
        ? t('kids.map.camp')
        : star
          ? t('kids.map.starGoal')
          : t(id === 'first-game' ? matchGoal(all[id]) : node.goal)
  /** Before the first stop: what the journey is for. */
  const begins = id === KID_PATH[0]!.id && !all[id]?.startedOn
  const play = all[id]?.save ? 'resume' : state === 'done' ? 'replay' : 'play'

  return (
    <div
      aria-live="polite"
      style={{
        display: 'flex',
        boxSizing: 'border-box',
        flexDirection: wide ? 'row' : 'column',
        alignItems: wide ? 'center' : 'stretch',
        justifyContent: 'space-between',
        gap: u(wide ? 20 : 8),
        height: wide ? undefined : '100%',
        minHeight: wide ? u(112) : undefined,
        padding: wide ? `${u(16)} ${u(20)} ${u(18)} ${u(28)}` : `${u(14)} ${u(18)} ${u(22)}`,
        borderRadius: wide ? u(28) : `${u(28)} ${u(28)} 0 0`,
        background: '#0b2244',
      }}
    >
      {begins ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: u(14), flex: '1 1 0' }}>
          <div className="kid-face" style={{ width: u(64), height: u(64) }}>
            <img src={FOX_FACE.stand} alt="" />
          </div>
          <p style={{ fontSize: u(wide ? 25 : 18), lineHeight: 1.25 }}>{t('kids.map.table')}</p>
          <Reading title="kids.map.table" lines={[]} />
        </div>
      ) : (
        <div style={{ flex: '1 1 0', minWidth: 0 }}>
          <p style={{ fontSize: u(wide ? 28 : 23), fontWeight: 800, lineHeight: 1.2 }}>
            {node.no === null ? t('kids.map.game', { name }) : `${node.no}. ${name}`}
          </p>
          <p style={{ color: '#dbe7f7', fontSize: u(wide ? 21 : 18), lineHeight: 1.3 }}>{text}</p>
          {camping && <Reading title={node.name} lines={['kids.map.camp']} />}
        </div>
      )}
      {(open || (id !== before?.id && before)) && (
        <div
          style={{ display: 'flex', flex: 'none', gap: u(12), minWidth: wide ? u(170) : undefined }}
        >
          {open ? (
            <>
              <KidButton main={!star} onClick={() => navigate(placeRoute(id))}>
                {t(`kids.map.${play}`)}
              </KidButton>
              {star && (
                <KidButton main onClick={() => navigate({ name: 'kids', view: 'star', id })}>
                  {t('kids.map.star')}
                </KidButton>
              )}
            </>
          ) : (
            <KidButton onClick={onBack}>{t('kids.map.back')}</KidButton>
          )}
        </div>
      )}
    </div>
  )
}
