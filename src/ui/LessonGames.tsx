import { useEffect, useMemo, useState } from 'react'
import { roleColor } from '../core/lessons/compile'
import { indexEntryOf } from '../core/lessons/expand'
import type { LessonGame, RangedMatches } from '../core/lessons/match'
import type { LessonRole, VideoLesson } from '../core/lessons/types'
import { opponentOf } from '../core/games/model'
import { loadDecisionWins, loadLessonMatches } from '../db/lessonMatches'
import { formatPercent, t } from '../i18n'
import { formatDate, outcomeStyles } from './format'
import { routeHref } from './router'

const SHOWN = 5

/** "4." hamle: the move number of the half-move after `ply` half-moves. */
const moveNo = (ply: number) => Math.floor(ply / 2) + 1

/** The user's own games with this trap. Renders nothing when they never met it. */
export function LessonGames({
  username,
  lesson,
  role,
  onStart,
}: {
  username: string
  lesson: VideoLesson
  role: LessonRole
  /** Practise the lesson from the position of one of the user's games. */
  onStart: (match: LessonGame) => void
}) {
  const [now] = useState(() => Date.now())
  const entry = useMemo(() => indexEntryOf(lesson), [lesson])
  const [matches, setMatches] = useState<RangedMatches | null>(null)
  const [wins, setWins] = useState<Awaited<ReturnType<typeof loadDecisionWins>>>(new Map())

  useEffect(() => {
    let active = true
    void loadLessonMatches(username, [entry], now).then(async (found) => {
      const result = found.get(entry.id) ?? null
      if (!active || !result) return
      setMatches(result)
      const decisions = await loadDecisionWins(result.games)
      if (active) setWins(decisions)
    })
    return () => {
      active = false
    }
  }, [username, entry, now])

  const games = useMemo(
    () =>
      (matches?.games ?? [])
        .filter((m) => m.role === role)
        // Games where the trap worked teach the most; the sort keeps newest first within each.
        .sort((a, b) => Number(b.fell) - Number(a.fell))
        .slice(0, SHOWN),
    [matches, role],
  )
  if (!matches || games.length === 0) return null
  const counts = matches.counts[role]
  const color = roleColor(lesson.trapSide, role)

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-900/90 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold text-white">{t('lessons.games.title')}</h2>
        {matches.widened && (
          <span className="text-xs text-slate-400">{t('lessons.games.widened')}</span>
        )}
      </div>
      <dl className="grid grid-cols-3 gap-2 text-center">
        {(['entered', 'fell', 'lost'] as const).map((key) => (
          <div key={key} className="flex flex-col rounded-xl bg-slate-950/60 px-2 py-2">
            <dd className="font-mono text-xl font-bold text-white tabular-nums">{counts[key]}</dd>
            <dt className="text-xs text-slate-400">{t(`lessons.games.${role}.${key}`)}</dt>
          </div>
        ))}
      </dl>
      <ul className="flex flex-col divide-y divide-slate-800">
        {games.map((match) => {
          const { game, decisionPly, playedSan } = match
          const win = wins.get(game.id)
          return (
            <li key={game.id} className="flex flex-col gap-2 py-3">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span
                  className={`rounded-md px-2 py-0.5 text-xs font-bold ${outcomeStyles[game.outcome]}`}
                >
                  {t(`outcome.${game.outcome}`)}
                </span>
                <span className="font-medium text-slate-100">{opponentOf(game).username}</span>
                <span className="text-xs text-slate-400">{formatDate(game.endTime)}</span>
                {match.fell && (
                  <span className="rounded-md bg-red-500/20 px-2 py-0.5 text-xs font-semibold text-red-200">
                    {t(`lessons.games.${role}.fellBadge`)}
                  </span>
                )}
              </div>
              {playedSan && (
                <p className="text-sm text-slate-300">
                  {t(`lessons.games.${role}.played`, { move: moveNo(decisionPly), san: playedSan })}
                  {role === 'refute' && win && (
                    <>
                      {' '}
                      {t('lessons.games.win', {
                        before: formatPercent(win.before / 100),
                        after: formatPercent(win.after / 100),
                      })}
                    </>
                  )}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <button
                  type="button"
                  onClick={() => onStart(match)}
                  className="min-h-10 rounded-xl bg-emerald-600 px-4 font-semibold text-white hover:bg-emerald-500"
                >
                  {t('lessons.games.start')}
                </button>
                <a
                  href={routeHref({ name: 'game', username, id: game.id, ply: decisionPly + 1 })}
                  className="inline-flex min-h-10 items-center rounded-xl border border-slate-700 px-3 text-slate-200 hover:border-slate-500"
                >
                  {t('lessons.games.open')}
                </a>
                <a
                  href={routeHref({
                    name: 'rivals',
                    username,
                    tab: 'nemesis',
                    fen: entry.entryFen,
                    color,
                  })}
                  className="inline-flex min-h-10 items-center rounded-xl border border-slate-700 px-3 text-slate-200 hover:border-slate-500"
                >
                  {t('lessons.games.bot')}
                </a>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
