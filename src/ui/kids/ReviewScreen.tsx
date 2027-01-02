import { useEffect, useState } from 'react'
import { nodeOf } from '../../core/kids/path'
import { pickedSession, type Picked } from '../../core/kids/pick'
import type { KidProgressMap } from '../../core/kids/progress'
import { questionOf } from '../../core/kids/question'
import { reviewPick } from '../../core/kids/review'
import { taskOf } from '../../core/kids/session'
import { stopOf } from '../../core/kids/stops'
import { dayKey } from '../../core/training/daily'
import { t } from '../../i18n'
import { navigate, redirect, type Route } from '../router'
import { PlaySceneContext } from './art'
import { Closing } from './Closing'
import { KidBoard } from './KidBoard'
import { useKidLayout } from './layout'
import { KidButton, ListenButton, PlayFrame } from './parts'
import { playKid } from './sounds'
import { TaskPhase } from './TaskPhase'
import { u } from './units'
import { useReading } from './voice'

const MAP: Route = { name: 'kids', view: 'map' }

/** Goes up with every round that was played to its end, so that the next one is another. */
let played = 0

/** Another start on another day. */
const dayNumber = () => Math.floor(Date.parse(dayKey(new Date())) / 86_400_000)

/**
 * A few questions from stops behind the child. Only when it asks for it: no stars, no notes, and
 * nothing is lost by not coming.
 */
export function ReviewScreen({ all }: { all: KidProgressMap }) {
  const [picked] = useState(() => reviewPick(all, dayNumber() + played))
  const [phase, setPhase] = useState<'offer' | 'play' | 'end'>('offer')
  const known = picked !== null
  useEffect(() => {
    if (!known) redirect(MAP)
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
            played++
            setPhase('end')
          }}
        />
      ) : (
        <Done picked={picked} />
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
      title={nodeOf(stopId)!.name}
      says={['kids.dare.say']}
      pose="stand"
      board={
        <KidBoard
          id="kid-review"
          board={questionOf(taskOf(stop, task), serial).board}
          values={stop.values}
        />
      }
      foot={
        <KidButton main onClick={onStart}>
          {t('kids.offer.start')}
        </KidButton>
      }
    >
      <p>{t('kids.dare.say')}</p>
    </PlayFrame>
  )
}

/** What the stop taught, said once more. */
function Done({ picked: { stopId } }: { picked: Picked }) {
  const { wide } = useKidLayout()
  const { name } = nodeOf(stopId)!
  const { done } = stopOf(stopId)!
  useReading({ title: name, turn: 'end', lines: [done] })
  useEffect(() => playKid('finish'), [])
  return (
    <Closing
      pose="jump"
      words={
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: u(12) }}>
            <h1 style={{ fontSize: u(wide ? 46 : 30), lineHeight: 1.15 }}>{t(name)}</h1>
            <ListenButton lines={[name, done]} />
          </div>
          <p className="kid-good" style={{ fontSize: u(wide ? 28 : 21) }}>
            {t(done)}
          </p>
        </>
      }
      buttons={
        <KidButton main onClick={() => navigate(MAP)}>
          {t('kids.close')}
        </KidButton>
      }
    />
  )
}
