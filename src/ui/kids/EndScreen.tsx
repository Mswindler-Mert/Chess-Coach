import { nodeOf } from '../../core/kids/path'
import {
  isCamping,
  nextNode,
  starCount,
  starsOf,
  type KidProgressMap,
} from '../../core/kids/progress'
import { firstTries, isFinished, type Session } from '../../core/kids/session'
import { isBuilt } from '../../core/kids/stops'
import type { KidLine, KidStop } from '../../core/kids/types'
import { t } from '../../i18n'
import { navigate } from '../router'
import { FOX } from './art'
import { useKidLayout } from './layout'
import { KidButton, ListenButton, SceneImage, StarRow } from './parts'
import { PieceIcon } from './PieceIcon'
import { placeRoute } from './places'
import { u } from './units'
import { useToday } from './useToday'
import { useReading } from './voice'

/** Stars, what was learnt, and where the road goes on. */
export function EndScreen({
  stop,
  session,
  all,
}: {
  stop: KidStop
  session: Session
  all: KidProgressMap
}) {
  const { wide } = useKidLayout()
  const today = useToday()
  const stars = starsOf(all[stop.id])
  const next = nextNode(all)
  const camping = next !== null && isCamping(all, next.id, today)
  const open = session.mode !== 'star' && next !== null && isBuilt(next.id) && !camping
  const total = session.items.length
  const count = firstTries(session)
  const line: KidLine =
    session.mode === 'star'
      ? isFinished(session)
        ? 'kids.star.won'
        : 'kids.star.failed'
      : stop.done
  const says: KidLine[] = []
  if (session.mode === 'skip') says.push('kids.end.skipped')
  if (session.mode === 'learn') says.push('kids.end.firstTries')
  if (camping && session.mode !== 'star') says.push('kids.end.camp')
  useReading({ title: line, turn: 'end', lines: says })

  const row = (
    <div
      role="img"
      aria-label={t('kids.end.stars', { count: starCount(stars) })}
      style={{ position: 'relative' }}
    >
      <StarRow stars={stars} size={wide ? 128 : 88} />
      {!stars.third && session.mode !== 'star' && (
        <p
          style={{
            marginTop: u(8),
            textAlign: 'center',
            color: '#dbe7f7',
            fontSize: u(wide ? 22 : 17),
          }}
        >
          {t('kids.end.tomorrow')}
        </p>
      )}
    </div>
  )

  const words = (
    <div style={{ textAlign: 'center' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: u(12) }}>
        <h1 style={{ fontSize: u(wide ? 46 : 30), lineHeight: 1.15 }}>{t(line)}</h1>
        <ListenButton lines={[line, ...says]} />
      </div>
      {session.mode !== 'star' && (
        <>
          <p style={{ marginTop: u(10), fontSize: u(wide ? 26 : 19) }}>
            {session.mode === 'skip' ? t('kids.end.skipped') : t('kids.end.firstTries', { count })}
          </p>
          <div
            role="img"
            aria-label={t('kids.end.tries', { total, count })}
            style={{ display: 'flex', justifyContent: 'center', gap: u(8), marginTop: u(12) }}
          >
            {session.items.map((item) => (
              <span
                key={item.task}
                style={{
                  display: 'grid',
                  placeItems: 'center',
                  width: u(34),
                  height: u(34),
                  borderRadius: '50%',
                  background: item.first ? '#17814a' : '#24508c',
                }}
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth="3.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  style={{ width: '58%' }}
                >
                  <path d={item.first ? 'M5 13l4.500 4.500L19 7.500' : 'M6 12h12'} />
                </svg>
              </span>
            ))}
          </div>
        </>
      )}
      {camping && session.mode !== 'star' && (
        <p style={{ marginTop: u(14), color: '#ffcf3f', fontSize: u(wide ? 24 : 18) }}>
          {t('kids.end.camp')}
        </p>
      )}
    </div>
  )

  const buttons = (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: u(16),
        width: '100%',
        maxWidth: u(460),
      }}
    >
      {open && (
        <KidButton main onClick={() => navigate(placeRoute(next.id))}>
          {t('kids.end.next', { name: t(next.name) })}
        </KidButton>
      )}
      <KidButton main={!open} onClick={() => navigate({ name: 'kids', view: 'map' })}>
        {t('kids.close')}
      </KidButton>
    </div>
  )

  const pair = (
    <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <PieceIcon icon={nodeOf(stop.id)?.icon ?? 'wP'} size={wide ? 150 : 84} />
      <img
        src={isFinished(session) ? FOX.jump : FOX.stand}
        alt=""
        style={{ width: u(wide ? 250 : 140) }}
      />
    </div>
  )

  return (
    <>
      <SceneImage scene="end" />
      {wide ? (
        <div
          className="kid-play"
          style={{ justifyContent: 'center', padding: `${u(40)} ${u(60)}` }}
        >
          <div style={{ flex: '1 1 0', alignSelf: 'flex-end' }}>{pair}</div>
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
            {row}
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
            padding: `${u(36)} ${u(22)} ${u(28)}`,
          }}
        >
          {row}
          {words}
          {pair}
          {buttons}
        </div>
      )}
    </>
  )
}
