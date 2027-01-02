import { useEffect, useState } from 'react'
import {
  canSkip,
  withFinish,
  withSave,
  withSkipTry,
  withStarTry,
  type KidProgressMap,
  type LessonSave,
} from '../../core/kids/progress'
import {
  earnsSecondStar,
  fitsStop,
  isFinished,
  startSession,
  type Session,
} from '../../core/kids/session'
import type { KidStop } from '../../core/kids/types'
import { nodeOf } from '../../core/kids/path'
import { t } from '../../i18n'
import { EndScreen } from './EndScreen'
import { ExplorePhase } from './ExplorePhase'
import { useJournal } from './journal'
import { KidBoard } from './KidBoard'
import { KidButton, PlayFrame } from './parts'
import { SetupPhase } from './SetupPhase'
import { TaskPhase } from './TaskPhase'
import type { UpdateKid } from './useKidProgress'
import { today } from './useToday'
import { WatchPhase } from './WatchPhase'

type Phase = 'offer' | 'skip' | LessonSave['phase'] | 'star' | 'end'

/** Quizzes ask other positions from one day to the next. */
const dailySeed = () => Math.floor(Date.now() / 86_400_000)

/** One visit to a stop: the offer, the lesson, its questions and the stars. */
export function StopScreen({
  stop,
  star,
  all,
  update,
}: {
  stop: KidStop
  /** Two questions for the third star instead of the lesson. */
  star: boolean
  all: KidProgressMap
  update: UpdateKid
}) {
  const progress = all[stop.id]
  const title = nodeOf(stop.id)!.name
  const [finishedBefore] = useState(() => Boolean(progress?.finishedOn))
  const [view, setView] = useState<Omit<LessonSave, 'phase'> & { phase: Phase }>(() => {
    if (star) return { phase: 'star', session: startSession(stop, 'star', dailySeed()) }
    const save = progress?.save
    return save &&
      save.phase !== 'match' &&
      fitsStop(stop, save.session) &&
      !isFinished(save.session)
      ? save
      : { phase: 'offer', session: startSession(stop, 'learn') }
  })
  const { phase, session } = view
  const journal = useJournal()
  const { goal } = nodeOf(stop.id)!
  const ready = stop.setup ? 'kids.setup.army' : 'kids.offer.say'
  // Questions and rounds of the setup report themselves.
  useEffect(() => {
    if (phase === 'watch' || phase === 'explore') journal.at(phase)
  }, [journal, phase])

  const go = (next: LessonSave) => {
    update(stop.id, (p) => withSave(p, next, today()))
    setView(next)
  }
  const learn = () =>
    go({ phase: stop.setup ? 'setup' : 'watch', session: startSession(stop, 'learn') })

  /**
   * A quiz uses up its one try of the day with the wrong answer, not when it opens: the questions
   * stay the same all day, so leaving in the middle (or a reload) gains nothing.
   */
  /** The stars are the child's with the last right answer, whether or not "Next" is pressed. */
  const award = (done: Session) => {
    update(stop.id, (p) =>
      done.mode === 'star'
        ? withStarTry(p, true, today())
        : withFinish(p, done.mode === 'skip' || earnsSecondStar(done), today()),
    )
    journal.done()
  }

  const store = (next: Session) => {
    if (next.failed) {
      update(stop.id, (p) => (star ? withStarTry(p, false, today()) : withSkipTry(p, today())))
    } else if (isFinished(next)) {
      award(next)
    } else if (phase === 'tasks') {
      update(stop.id, (p) => withSave(p, { phase, session: next }, today()))
    }
  }

  /** A lost quiz leads to the lesson, a lost star to an end screen without it. */
  const end = (done: Session) => {
    if (done.mode === 'skip' && !isFinished(done)) {
      learn()
      return
    }
    if (!isFinished(done)) journal.done()
    setView({ phase: 'end', session: done })
  }

  switch (phase) {
    case 'offer':
      return (
        <PlayFrame
          title={title}
          says={[goal, ready]}
          pose="stand"
          board={
            <KidBoard
              id="kid-offer"
              board={stop.cover ?? stop.explore?.board ?? {}}
              values={stop.values}
            />
          }
          foot={
            <>
              {canSkip(progress, today()) && (
                <KidButton
                  small
                  onClick={() => {
                    journal.skip()
                    setView({ phase: 'skip', session: startSession(stop, 'skip', dailySeed()) })
                  }}
                >
                  {t('kids.offer.skip')}
                </KidButton>
              )}
              <KidButton main onClick={learn}>
                {t('kids.offer.start')}
              </KidButton>
            </>
          }
        >
          <p>{t(goal)}</p>
          <p className="kid-bubble-sub">{t(ready)}</p>
        </PlayFrame>
      )
    case 'setup':
      return (
        <SetupPhase
          title={title}
          first={view.round ?? 0}
          canSkip={finishedBefore}
          onRound={(round) => go({ phase, session, round })}
          onDone={() => go({ phase: 'watch', session })}
        />
      )
    case 'watch':
      return (
        <WatchPhase
          title={title}
          steps={stop.watch}
          values={stop.values}
          canSkip={finishedBefore}
          onDone={() => go({ phase: stop.explore ? 'explore' : 'tasks', session })}
        />
      )
    case 'explore':
      if (!stop.explore) break
      return (
        <ExplorePhase
          title={title}
          explore={stop.explore}
          onDone={() => go({ phase: 'tasks', session })}
        />
      )
    case 'end':
      return <EndScreen stop={stop} session={session} all={all} first={!finishedBefore} />
  }
  return <TaskPhase key={phase} stop={stop} initial={session} onSession={store} onEnd={end} />
}
