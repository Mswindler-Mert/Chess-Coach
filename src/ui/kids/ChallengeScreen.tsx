import { useEffect, useState } from 'react'
import { nodeOf } from '../../core/kids/path'
import { pickedSession, readChallenge, type Picked } from '../../core/kids/pick'
import type { KidProgressMap } from '../../core/kids/progress'
import { questionOf } from '../../core/kids/question'
import { taskOf } from '../../core/kids/session'
import { stopOf } from '../../core/kids/stops'
import { t } from '../../i18n'
import { navigate, type Route } from '../router'
import { FOX, PlaySceneContext } from './art'
import { setChallenge, useChallenge } from './challenge'
import { KidBoard } from './KidBoard'
import { useKidLayout } from './layout'
import { KidButton, ListenButton, PlayFrame, SceneImage } from './parts'
import { playKid } from './sounds'
import { TaskPhase } from './TaskPhase'
import { u } from './units'
import { useReading } from './voice'

const MAP: Route = { name: 'kids', view: 'map' }

/** A link with a challenge: it waits on the map from now on, and the child goes on as before. */
export function ChallengeLink({ code, all }: { code: string; all: KidProgressMap }) {
  useEffect(() => {
    const picked = readChallenge(all, code)
    if (picked) setChallenge(picked)
    navigate(MAP)
  }, [all, code])
  return null
}

/** Up to three questions somebody has picked. No stars and no notes: it is only for fun. */
export function ChallengeScreen({ all }: { all: KidProgressMap }) {
  const waiting = useChallenge()
  // It is taken off the map at the end, while this screen still needs it.
  const [picked] = useState(() => (waiting ? readChallenge(all, waiting) : null))
  const [phase, setPhase] = useState<'offer' | 'play' | 'end'>('offer')
  const known = picked !== null
  useEffect(() => {
    if (!known) navigate(MAP)
  }, [known])
  if (!picked) return null

  const stop = stopOf(picked.stopId)!
  return (
    <PlaySceneContext value={nodeOf(stop.id)?.region === 'castle' ? 'castle' : 'task'}>
      {phase === 'offer' ? (
        <Offer picked={picked} onStart={() => setPhase('play')} />
      ) : phase === 'play' ? (
        <TaskPhase
          stop={stop}
          initial={pickedSession(picked.questions)}
          onSession={() => undefined}
          onEnd={() => {
            setChallenge(null)
            setPhase('end')
          }}
        />
      ) : (
        <Done />
      )}
    </PlaySceneContext>
  )
}

function Offer({
  picked: { stopId, questions },
  onStart,
}: {
  picked: Picked
  onStart: () => void
}) {
  const stop = stopOf(stopId)!
  const [{ task, serial }] = questions as [Picked['questions'][number]]
  return (
    <PlayFrame
      title="kids.dare.title"
      says={['kids.dare.say']}
      pose="stand"
      board={
        <KidBoard
          id="kid-dare"
          board={questionOf(taskOf(stop, task), serial).board}
          values={stop.values}
        />
      }
      foot={
        <>
          <KidButton
            small
            onClick={() => {
              setChallenge(null)
              navigate(MAP)
            }}
          >
            {t('kids.dare.drop')}
          </KidButton>
          <KidButton main onClick={onStart}>
            {t('kids.offer.start')}
          </KidButton>
        </>
      }
    >
      <p>{t('kids.dare.say')}</p>
    </PlayFrame>
  )
}

function Done() {
  const { wide } = useKidLayout()
  useReading({ title: 'kids.dare.done', turn: 'end', lines: ['kids.dare.praise'] })
  useEffect(() => playKid('finish'), [])
  return (
    <>
      <SceneImage scene="end" />
      <div className="kid-play kid-alone">
        <img src={FOX.jump} alt="" style={{ width: u(wide ? 270 : 210) }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: u(12) }}>
          <h1 style={{ fontSize: u(wide ? 52 : 32), lineHeight: 1.15 }}>{t('kids.dare.done')}</h1>
          <ListenButton lines={['kids.dare.done', 'kids.dare.praise']} />
        </div>
        <p className="kid-good" style={{ fontSize: u(wide ? 28 : 21) }}>
          {t('kids.dare.praise')}
        </p>
        <div className="kid-foot" style={{ width: '100%', maxWidth: u(wide ? 440 : 358) }}>
          <KidButton main onClick={() => navigate(MAP)}>
            {t('kids.close')}
          </KidButton>
        </div>
      </div>
    </>
  )
}
