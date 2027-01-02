import { useContext, type ReactNode } from 'react'
import type { Stars } from '../../core/kids/progress'
import type { Session } from '../../core/kids/session'
import type { KidLine } from '../../core/kids/types'
import { t } from '../../i18n'
import { routeHref } from '../router'
import { FOX, FOX_FACE, LYNX, PlaySceneContext, SCENES, type FoxPose, type Scene } from './art'
import { useKidLayout } from './layout'
import { CloseContext } from './places'
import { STAR_S } from './sounds'
import { STAR_PATH } from './star'
import { u } from './units'
import { canRead, repeat, useReading, useVoice } from './voice'

export function SceneImage({ scene }: { scene: Scene }) {
  const { wide } = useKidLayout()
  return <img className="kid-scene" src={SCENES[scene][wide ? 'wide' : 'tall']} alt="" />
}

/** The three stars of a stop; the middle one sits a little higher. */
export function StarRow({
  stars,
  size,
  pop = false,
}: {
  stars: Stars
  size: number
  /** They come up one after the other, in time with `playStars`. */
  pop?: boolean
}) {
  return (
    <span style={{ display: 'flex', justifyContent: 'center', gap: u(size * 0.1) }}>
      {[stars.first, stars.second, stars.third].map((on, i) => (
        <svg
          key={i}
          aria-hidden="true"
          viewBox="0 0 24 24"
          className={pop && on ? 'kid-star-pop' : undefined}
          style={{
            width: u(size),
            height: u(size),
            translate: `0 ${i === 1 ? u(-size * 0.16) : '0'}`,
            animationDelay: `${STAR_S[i]}s`,
          }}
        >
          <path
            d={STAR_PATH}
            fill={on ? '#ffcf3f' : '#0b2244'}
            stroke={on ? (size > 40 ? '#c08a00' : '#7a5a00') : '#c3d7f2'}
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        </svg>
      ))}
    </span>
  )
}

export function StarIcon({ size }: { size: number }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" style={{ width: u(size), height: u(size) }}>
      <path d={STAR_PATH} fill="#ffcf3f" stroke="#c08a00" strokeWidth="1.6" />
    </svg>
  )
}

export function CloseLink() {
  const to = useContext(CloseContext)
  return (
    <a
      className="kid-square-btn"
      href={routeHref(to)}
      aria-label={t(to.name === 'kids' ? 'kids.close' : 'journey.look.close')}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
      >
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
    </a>
  )
}

/** Reads the screen once more. Only there when something on it has been recorded. */
export function ListenButton({ lines }: { lines: readonly KidLine[] }) {
  if (!canRead(useVoice(), lines)) return null
  return (
    <button type="button" className="kid-square-btn" aria-label={t('kids.listen')} onClick={repeat}>
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M4 10v4h4l5 4V6L8 10zM16.500 9a4 4 0 0 1 0 6M19 6.500a8 8 0 0 1 0 11" />
      </svg>
    </button>
  )
}

/** Has something read that is not in a `PlayFrame`. */
export function Reading({ title, lines }: { title: KidLine; lines: readonly KidLine[] }) {
  useReading({ title, turn: '', lines })
  return null
}

/** One bar per question: done, waiting, or coming back. `filled` is the one just solved. */
export function Steps({ session, filled }: { session: Session; filled: number | null }) {
  const total = session.items.length
  const current = session.queue[0] ?? total - 1
  const label = t('kids.bars', { total, current: current + 1 })
  return (
    <div className="kid-steps" role="img" aria-label={label}>
      {session.items.map((item, i) => (
        <span
          key={item.task}
          className={
            i === filled
              ? 'kid-step-filled'
              : item.done
                ? 'kid-step-done'
                : i === current
                  ? 'kid-step-now'
                  : item.returned > 0
                    ? 'kid-step-back'
                    : undefined
          }
        />
      ))}
    </div>
  )
}

export interface PlayFrameProps {
  title: KidLine
  board: ReactNode
  /** Next to the close button. */
  steps?: ReactNode
  /** Goes up with every new question. */
  turn?: number
  /** What the fox says, to be read aloud; `children` shows it. */
  says: readonly KidLine[]
  children: ReactNode
  pose: FoxPose
  /** The lynx plays too; `speaks` while it is its turn. */
  rival?: 'quiet' | 'speaks'
  /** Pieces to take, above the buttons. */
  shelf?: ReactNode
  /** Buttons at the bottom. */
  foot: ReactNode
}

/** Board, sentence, fox and buttons: side by side on a tablet, in one column on a phone. */
export function PlayFrame({
  title,
  turn = 0,
  says,
  board,
  steps,
  children,
  pose,
  rival,
  shelf,
  foot,
}: PlayFrameProps) {
  const { wide } = useKidLayout()
  const scene = useContext(PlaySceneContext)
  useReading({ title, turn: String(turn), lines: says })
  const bar = (
    <div className="kid-bar">
      <CloseLink />
      {steps}
    </div>
  )
  const heading = (
    <div className="kid-title">
      <h1 style={{ fontSize: u(wide ? 44 : 28) }}>{t(title)}</h1>
      <ListenButton lines={[title, ...says]} />
    </div>
  )
  const bubble = (
    <div className="kid-bubble" aria-live="polite">
      {children}
    </div>
  )
  return (
    <>
      <SceneImage scene={scene} />
      {wide ? (
        <div className="kid-play">
          {board}
          <div className="kid-side">
            {bar}
            {heading}
            {bubble}
            <div className="kid-fox-box">
              <img
                src={FOX[pose]}
                alt=""
                style={rival && { width: '50%', opacity: rival === 'speaks' ? 0.6 : 1 }}
              />
              {rival && (
                <img
                  src={LYNX}
                  alt=""
                  style={{ left: '50%', width: '50%', opacity: rival === 'speaks' ? 1 : 0.6 }}
                />
              )}
            </div>
            {shelf}
            <div className="kid-foot">{foot}</div>
          </div>
        </div>
      ) : (
        <div className="kid-play">
          {bar}
          {heading}
          {board}
          <div className="kid-talk">
            <div className="kid-face">
              <img src={rival === 'speaks' ? LYNX : FOX_FACE[pose]} alt="" />
            </div>
            {bubble}
          </div>
          {shelf}
          <div className="kid-foot">{foot}</div>
        </div>
      )}
    </>
  )
}

export function KidButton({
  children,
  main = false,
  small = false,
  waits = false,
  onClick,
}: {
  children: ReactNode
  main?: boolean
  small?: boolean
  /** On screen already, but not to be pressed yet. */
  waits?: boolean
  onClick: () => void
}) {
  const names = ['kid-btn', main && 'kid-btn-main', small && 'kid-btn-small']
  return (
    <button
      type="button"
      className={names.filter(Boolean).join(' ')}
      disabled={waits}
      onClick={onClick}
    >
      {children}
    </button>
  )
}
