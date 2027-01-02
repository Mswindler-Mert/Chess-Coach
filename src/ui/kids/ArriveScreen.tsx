import { useEffect } from 'react'
import { ALL_STARS, nextStar } from '../../core/kids/army'
import { totalStars, type KidProgressMap } from '../../core/kids/progress'
import type { KidLine } from '../../core/kids/types'
import { t } from '../../i18n'
import { navigate } from '../router'
import { FOX, LYNX } from './art'
import { useKidLayout } from './layout'
import { KidButton, ListenButton, SceneImage, StarIcon } from './parts'
import { PieceIcon } from './PieceIcon'
import { playKid } from './sounds'
import { u } from './units'
import { useReading } from './voice'

const PARADE = ['P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R']

/** The end of the journey: the whole army, all stars, and what is still waiting on the map. */
export function ArriveScreen({
  all,
  won,
  onAgain,
}: {
  all: KidProgressMap
  won: boolean
  onAgain: () => void
}) {
  const { wide } = useKidLayout()
  const stars = totalStars(all)
  const says: readonly KidLine[] = [
    won ? 'kids.arrive.won' : 'kids.arrive.played',
    nextStar(all) ? 'kids.arrive.missing' : 'kids.arrive.all',
  ]
  useReading({ title: 'kids.arrive.title', turn: 'end', lines: says })
  useEffect(() => playKid('finish'), [])

  const heading = (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: u(14) }}>
      <h1 style={{ fontSize: u(wide ? 68 : 40), lineHeight: 1.1, textAlign: 'center' }}>
        {t('kids.arrive.title')}
      </h1>
      <ListenButton lines={['kids.arrive.title', ...says]} />
    </div>
  )
  const army = (
    <div className="kid-parade" aria-hidden="true">
      {PARADE.map((piece, i) => (
        <PieceIcon key={i} icon={`w${piece}`} size={wide ? 68 : 38} />
      ))}
    </div>
  )
  const count = (
    <div
      role="img"
      aria-label={t('kids.arrive.stars', { total: ALL_STARS, count: stars })}
      className="kid-stars-total"
    >
      <StarIcon size={wide ? 52 : 36} />
      <span>
        {stars} <small>/ {ALL_STARS}</small>
      </span>
      <i>
        <b style={{ width: `${(stars / ALL_STARS) * 100}%` }} />
      </i>
    </div>
  )
  const words = (
    <div style={{ fontSize: u(wide ? 28 : 20), lineHeight: 1.3, textAlign: 'center' }}>
      <p className="kid-good">{t(says[0]!)}</p>
      <p style={{ color: '#dbe7f7', fontSize: '0.85em' }}>{t(says[1]!)}</p>
    </div>
  )
  const friends = (
    <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <img src={FOX.jump} alt="" style={{ width: u(wide ? 250 : 120) }} />
      <img src={LYNX} alt="" style={{ width: u(wide ? 190 : 92) }} />
    </div>
  )
  const buttons = (
    <div className="kid-foot" style={{ width: '100%', maxWidth: u(600) }}>
      <KidButton small={false} onClick={onAgain}>
        {t('kids.arrive.again')}
      </KidButton>
      <KidButton main onClick={() => navigate({ name: 'kids', view: 'map' })}>
        {t(nextStar(all) ? 'kids.arrive.map' : 'kids.close')}
      </KidButton>
    </div>
  )

  return (
    <>
      <SceneImage scene="castle" />
      {wide ? (
        <div
          className="kid-play"
          style={{ justifyContent: 'center', padding: `${u(36)} ${u(50)}` }}
        >
          <div style={{ flex: '0 1 auto', alignSelf: 'flex-end' }}>{friends}</div>
          <div
            style={{
              display: 'flex',
              flex: '1 1 0',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'space-evenly',
              height: '100%',
            }}
          >
            {heading}
            {army}
            {count}
            {words}
            {buttons}
          </div>
        </div>
      ) : (
        <div
          className="kid-play"
          style={{
            alignItems: 'center',
            justifyContent: 'space-evenly',
            padding: `${u(28)} ${u(16)} ${u(24)}`,
          }}
        >
          {heading}
          {army}
          {count}
          {words}
          {friends}
          {buttons}
        </div>
      )}
    </>
  )
}
