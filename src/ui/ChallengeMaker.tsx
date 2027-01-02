import { useEffect, useState, type SyntheticEvent } from 'react'
import { toFen } from '../core/kids/board'
import type { NodeId } from '../core/kids/path'
import { codeOf, openedStops, readChallenge, readCode, suggest } from '../core/kids/pick'
import type { KidProgressMap } from '../core/kids/progress'
import { questionOf } from '../core/kids/question'
import { taskOf } from '../core/kids/session'
import { KID_STOPS, stopOf } from '../core/kids/stops'
import { listKidProgress } from '../db/kids'
import { t } from '../i18n'
import { placeName, questionName } from './journeyText'
import { setChallenge, useChallenge } from './kids/challenge'
import { MiniBoard } from './MiniBoard'
import { fullAddress } from './router'
import { ShareButton } from './ShareButton'

const QUIET_BUTTON =
  'min-h-11 rounded-xl border border-slate-700 px-4 font-semibold text-slate-100 hover:border-slate-500'

/**
 * For the grown-up: pick a stop, get three questions of it as a link or a short code. On the
 * child's device the code puts a small flag on the map.
 */
export function ChallengeMaker() {
  const [all, setAll] = useState<KidProgressMap | null>(null)
  useEffect(() => {
    let current = true
    void listKidProgress()
      // No database (private window): the same as nothing played.
      .catch(() => ({}))
      .then((progress) => current && setAll(progress))
    return () => {
      current = false
    }
  }, [])
  return (
    <details className="rounded-xl border border-slate-800 bg-slate-900 p-4 text-sm">
      <summary className="cursor-pointer font-semibold text-slate-100">
        {t('journey.dare.title')}
      </summary>
      {all && <Maker all={all} />}
    </details>
  )
}

function Maker({ all }: { all: KidProgressMap }) {
  const opened = openedStops(all)
  // On another phone nothing is known about the child.
  const here = opened.length > 0
  const stops = here ? opened : KID_STOPS.map((stop) => stop.id as NodeId)
  const [stopId, setStopId] = useState(stops.at(here ? -1 : 0)!)
  const [seed, setSeed] = useState(0)
  const stop = stopOf(stopId)!
  const questions = suggest(stopId, seed)
  const code = codeOf({ stopId, questions })
  const link = fullAddress({ name: 'kids', view: 'challenge', id: code })

  return (
    <div className="mt-4 flex flex-col items-start gap-4 text-slate-300">
      <p>{t('journey.dare.about')}</p>
      <label className="flex w-full flex-col gap-1.5">
        {t('journey.dare.stop')}
        <select
          value={stopId}
          onChange={(event) => setStopId(event.target.value as NodeId)}
          className="min-h-11 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 text-base text-slate-100"
        >
          {stops.map((id) => (
            <option key={id} value={id}>
              {placeName(id)}
            </option>
          ))}
        </select>
      </label>
      {!here && <p>{t('journey.dare.unknown')}</p>}
      <ul className="grid w-full max-w-md grid-cols-3 gap-3">
        {questions.map(({ task, serial }) => (
          <li key={task} className="flex flex-col gap-1">
            <MiniBoard
              fen={toFen(questionOf(taskOf(stop, task), serial).board)}
              orientation="white"
            />
            <span className="text-xs text-slate-400">{questionName(stopId, task)}</span>
          </li>
        ))}
      </ul>
      <button type="button" className={QUIET_BUTTON} onClick={() => setSeed(seed + 1)}>
        {t('journey.dare.others')}
      </button>
      <p>
        {t('journey.dare.code')}{' '}
        <strong className="text-lg tracking-wide text-slate-50 tabular-nums select-all">
          {code}
        </strong>
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <ShareButton
          key={code}
          text={`${t('journey.dare.message', { code })}\n${link}`}
          label={t('journey.dare.share')}
        />
        {here && (
          <button
            type="button"
            className={QUIET_BUTTON}
            onClick={() => setChallenge({ stopId, questions })}
          >
            {t('journey.dare.here')}
          </button>
        )}
      </div>
      {here && <Waiting all={all} />}
    </div>
  )
}

/** What waits on the map of this device, and where a code from somebody else goes in. */
function Waiting({ all }: { all: KidProgressMap }) {
  const waiting = useChallenge()
  const [refused, setRefused] = useState(false)
  const now = waiting ? readCode(waiting) : null

  const enter = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = event.currentTarget
    const picked = readChallenge(all, String(new FormData(form).get('code')))
    setRefused(!picked)
    if (!picked) return
    setChallenge(picked)
    form.reset()
  }

  return (
    <div className="flex w-full flex-col items-start gap-3 border-t border-slate-800 pt-4">
      <form onSubmit={enter} className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1.5">
          {t('journey.dare.enter')}
          <input
            name="code"
            required
            maxLength={40}
            inputMode="text"
            autoComplete="off"
            placeholder="6-52-31"
            className="min-h-11 w-40 rounded-lg border border-slate-700 bg-slate-950 px-3 text-base text-slate-100"
          />
        </label>
        <button type="submit" className={QUIET_BUTTON}>
          {t('journey.dare.add')}
        </button>
      </form>
      <p role="status" className="empty:hidden">
        {refused
          ? t('journey.dare.refused')
          : now && t('journey.dare.waiting', { name: placeName(now.stopId) })}
      </p>
      {now && (
        <button type="button" className={QUIET_BUTTON} onClick={() => setChallenge(null)}>
          {t('journey.dare.remove')}
        </button>
      )}
    </div>
  )
}
