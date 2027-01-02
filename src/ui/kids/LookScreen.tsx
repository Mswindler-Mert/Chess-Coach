import { useEffect, useState } from 'react'
import { nodeOf } from '../../core/kids/path'
import { pickedSession, readCode } from '../../core/kids/pick'
import { stopOf } from '../../core/kids/stops'
import { t } from '../../i18n'
import { navigate, type Route } from '../router'
import { FOX, PlaySceneContext } from './art'
import { useKidLayout } from './layout'
import { KidButton, SceneImage } from './parts'
import { CloseContext } from './places'
import { TaskPhase } from './TaskPhase'
import { u } from './units'

const HOME: Route = { name: 'home' }

/**
 * A question from the grown-up's page, just as the child sees it. It opens on any phone: nothing is
 * read from or written to the record of a child, and there are no stars.
 */
export function LookScreen({ code }: { code: string }) {
  const { wide } = useKidLayout()
  const picked = readCode(code)
  const [round, setRound] = useState(0)
  const [over, setOver] = useState(false)
  const known = picked !== null
  useEffect(() => {
    if (!known) navigate(HOME)
  }, [known])
  if (!picked) return null

  if (!over) {
    return (
      <CloseContext value={HOME}>
        <PlaySceneContext value={nodeOf(picked.stopId)?.region === 'castle' ? 'castle' : 'task'}>
          <TaskPhase
            key={round}
            stop={stopOf(picked.stopId)!}
            initial={pickedSession(picked.questions)}
            onSession={() => undefined}
            onEnd={() => setOver(true)}
          />
        </PlaySceneContext>
      </CloseContext>
    )
  }
  return (
    <>
      <SceneImage scene="end" />
      <div
        className="kid-play"
        style={{
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: u(wide ? 24 : 20),
          textAlign: 'center',
        }}
      >
        <img src={FOX.stand} alt="" style={{ width: u(wide ? 240 : 180) }} />
        <h1 style={{ fontSize: u(wide ? 52 : 34) }}>{t('journey.look.done')}</h1>
        <p style={{ fontSize: u(wide ? 26 : 19), lineHeight: 1.35 }}>{t('journey.look.note')}</p>
        <div className="kid-foot" style={{ width: '100%', maxWidth: u(560) }}>
          <KidButton
            onClick={() => {
              setRound(round + 1)
              setOver(false)
            }}
          >
            {t('journey.look.again')}
          </KidButton>
          <KidButton main onClick={() => navigate(HOME)}>
            {t('journey.look.close')}
          </KidButton>
        </div>
      </div>
    </>
  )
}
