import { useEffect, useState } from 'react'
import { opponentOf, type Game, type Outcome } from '../../core/games/model'
import { isAbortError } from '../../core/util/chunked'
import { listAnalysisSummaries, type AnalysisSummary } from '../../db/analyses'
import { listShownGames } from '../../db/phone'
import { analysisRunner } from '../../engine/runner'
import { t } from '../../i18n'
import { routeHref } from '../router'
import { Notice, ScreenHeader } from './parts'
import type { GameSync } from './useGameSync'

const PAGE_SIZE = 20

const OUTCOME_COLOR: Record<Outcome, string> = {
  win: 'text-(--ph-win)',
  loss: 'text-(--ph-loss)',
  draw: 'text-(--ph-muted)',
}

/** Every game before the latest one, newest first. */
export function HistoryScreen({ username, sync }: { username: string; sync: GameSync }) {
  const [data, setData] = useState<{
    games: Game[]
    summaries: Map<string, AnalysisSummary>
  } | null>(null)
  const [limit, setLimit] = useState(PAGE_SIZE)

  const { subscribe } = sync
  useEffect(() => {
    const controller = new AbortController()
    const load = () => {
      Promise.all([
        listShownGames(username, Date.now()),
        listAnalysisSummaries(username, { signal: controller.signal }),
      ])
        .then(([games, summaries]) => {
          if (!controller.signal.aborted) setData({ games: games.slice(1), summaries })
        })
        .catch((error: unknown) => {
          if (!isAbortError(error)) throw error
        })
    }
    load()
    const unsubscribeSync = subscribe(load)
    const unsubscribe = analysisRunner.onSavedThrottled(load, 5_000)
    return () => {
      controller.abort()
      unsubscribeSync()
      unsubscribe()
    }
  }, [username, subscribe])

  return (
    <>
      <ScreenHeader title={t('phone.history')} backHref={routeHref({ name: 'games', username })} />
      {!data ? (
        <Notice title={t('phone.loading')} />
      ) : data.games.length === 0 ? (
        <Notice title={t('phone.history.none')} />
      ) : (
        <main className="flex flex-col gap-4 px-5 pt-1 pb-6">
          <ul className="flex flex-col gap-4">
            {data.games.slice(0, limit).map((game) => (
              <li key={game.id}>
                <GameCard
                  game={game}
                  href={routeHref({ name: 'history', username, id: game.id })}
                  summary={data.summaries.get(game.id)}
                />
              </li>
            ))}
          </ul>
          {data.games.length > limit && (
            <button
              type="button"
              onClick={() => setLimit((n) => n + PAGE_SIZE)}
              className="ph-btn min-h-14!"
            >
              {t('games.showMore')}
            </button>
          )}
        </main>
      )}
    </>
  )
}

function GameCard({
  game,
  href,
  summary,
}: {
  game: Game
  href: string
  summary: AnalysisSummary | undefined
}) {
  const counts = summary?.counts[game.userColor]
  const mistakes = counts ? counts.mistake + counts.blunder : null
  return (
    <a
      href={href}
      className="flex min-h-[84px] items-center justify-between gap-3 rounded-[22px] bg-(--ph-card) px-5 shadow-[0_6px_0_var(--ph-shadow)]"
    >
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-[21px] leading-[27px] font-extrabold">
          {opponentOf(game).username}
        </span>
        <span className={`text-[17px] leading-[23px] font-bold ${OUTCOME_COLOR[game.outcome]}`}>
          {t(`phone.outcome.${game.outcome}`)}
        </span>
      </span>
      {mistakes !== null && (
        <span
          className={`shrink-0 text-lg font-bold ${mistakes ? 'text-(--ph-main)' : 'text-(--ph-win)'}`}
        >
          {mistakes ? t('phone.game.mistakes', { count: mistakes }) : t('phone.game.clean')}
        </span>
      )}
    </a>
  )
}
