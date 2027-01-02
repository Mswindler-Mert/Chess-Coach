import { useEffect, useRef, useState } from 'react'
import { adviceFor } from '../../core/kids/advice'
import { journeyOf, type Journey, type Mark, type StopReport } from '../../core/kids/signals'
import type { WrongTry } from '../../core/kids/visits'
import { listKidVisits } from '../../db/kids'
import { formatNumber, t } from '../../i18n'
import { BackupPanel } from '../BackupPanel'
import {
  adviceCode,
  leftAt,
  markText,
  placeName,
  playedText,
  questionName,
  shareText,
  summaryText,
  triedText,
} from '../journeyText'
import { keepStorage } from '../kids/keep'
import { MiniBoard } from '../MiniBoard'
import { hasRecordings } from '../kids/voice'
import { navigate, routeHref, type Route } from '../router'

// Calm for what went well: the themes turn emerald into their own colour, some of them into red.
const MARK_STYLES: Record<Mark, string> = {
  easy: 'bg-slate-700/50 text-slate-200',
  stuck: 'bg-rose-500/15 text-rose-300',
  bored: 'bg-amber-500/15 text-amber-300',
}
const MAX_BOARDS = 3

const lookAt = (code: string): Route => ({ name: 'kids', view: 'look', id: code })
/** The full address, for a message to another phone. */
const linkTo = (code: string): string =>
  new URL(import.meta.env.BASE_URL + routeHref(lookAt(code)), window.location.origin).href

/** How the kids mode is going, for the grown-up: where it was hard, where it was dull. */
export function JourneyPage() {
  const [journey, setJourney] = useState<Journey | null>(null)
  const [kept, setKept] = useState(true)
  const [voiced, setVoiced] = useState(false)

  useEffect(() => {
    let current = true
    void listKidVisits()
      // No database (private window): the same as nothing played.
      .catch(() => [])
      .then((visits) => current && setJourney(journeyOf(visits, Date.now())))
    void keepStorage().then((keeps) => current && setKept(keeps))
    const leave = new AbortController()
    void hasRecordings(leave.signal).then((found) => current && setVoiced(found))
    return () => {
      current = false
      leave.abort()
    }
  }, [])

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <header className="flex items-center gap-3">
        <button
          type="button"
          aria-label={t('phone.back')}
          onClick={() =>
            window.history.length > 1 ? window.history.back() : navigate({ name: 'home' })
          }
          className="grid size-11 shrink-0 place-items-center rounded-xl border border-slate-700 text-xl text-slate-200 hover:border-slate-500"
        >
          <span aria-hidden="true">←</span>
        </button>
        <h1 className="text-2xl font-bold text-slate-50">{t('journey.title')}</h1>
      </header>

      {journey &&
        (journey.stops.length === 0 ? (
          <p className="text-slate-300">{t('journey.empty')}</p>
        ) : (
          <>
            <section className="flex flex-col items-start gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
              <p className="text-lg leading-7 text-slate-100">{summaryText(journey)}</p>
              <ShareButton text={shareText(journey, linkTo)} />
            </section>
            <ul className="flex flex-col gap-2">
              {journey.stops.map((report) => (
                <li key={report.stopId}>
                  <Place report={report} />
                </li>
              ))}
            </ul>
          </>
        ))}
      {/* Without a Chess.com name this page is the only way to the backup. */}
      {journey && (
        <section className="flex flex-col gap-3">
          {journey.stops.length > 0 && !kept && (
            <p className="text-sm text-slate-300">{t('journey.keep')}</p>
          )}
          <BackupPanel onImported={() => window.location.reload()} />
        </section>
      )}
      <p className="text-sm text-slate-400">
        {t('journey.private')} {voiced && t('journey.voice')}
      </p>
    </div>
  )
}

function ShareButton({ text }: { text: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'manual'>('idle')
  const area = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (state === 'manual') area.current?.select()
  }, [state])

  async function onShare() {
    // Neither of the two exists on a plain http address.
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ text })
        return
      } catch (error) {
        // Closed without sending: that was a choice.
        if (error instanceof DOMException && error.name === 'AbortError') return
      }
    }
    try {
      await navigator.clipboard.writeText(text)
      setState('copied')
    } catch {
      setState('manual')
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void onShare()}
        className="min-h-11 rounded-xl bg-emerald-600 px-5 font-semibold text-slate-950 transition-colors hover:bg-emerald-500"
      >
        {t('journey.share')}
      </button>
      <p role="status" className="text-sm text-slate-300 empty:hidden">
        {state === 'copied' && t('journey.copied')}
        {state === 'manual' && t('journey.copyYourself')}
      </p>
      {state === 'manual' && (
        <textarea
          ref={area}
          readOnly
          aria-label={t('journey.share')}
          value={text}
          rows={Math.min(12, text.split('\n').length + 1)}
          className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm text-slate-200"
        />
      )}
    </>
  )
}

function Place({ report }: { report: StopReport }) {
  const { stopId, playedMs, mark } = report
  const [open, setOpen] = useState(false)
  return (
    <details
      className="rounded-xl border border-slate-800 bg-slate-900"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="flex min-h-14 cursor-pointer items-center gap-3 px-4 py-2 select-none">
        <span className="min-w-0 flex-1 font-semibold text-slate-100">{placeName(stopId)}</span>
        {mark && (
          <span
            className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${MARK_STYLES[mark]}`}
          >
            {markText(mark)}
          </span>
        )}
        <span className="min-w-14 shrink-0 text-right text-sm whitespace-nowrap text-slate-400 tabular-nums">
          {playedText(playedMs)}
        </span>
      </summary>
      {open && <Details report={report} />}
    </details>
  )
}

function Details({ report }: { report: StopReport }) {
  const { stopId, visits, reason, tooEasy, leaves, replays, questions, results } = report
  const hard = questions.filter((q) => q.wrongs + q.hints > 0)
  const others = questions.length - hard.length
  const lights = visits.reduce((sum, v) => sum + v.lights, 0)
  const undos = visits.reduce((sum, v) => sum + v.undos, 0)
  const facts = [
    results.length > 0 &&
      t('journey.rounds', { results: results.map((r) => t(`journey.result.${r}`)).join(', ') }),
    lights > 0 && t('journey.lights', { count: lights }),
    undos > 0 && t('journey.undos', { count: undos }),
    leaves.length > 0 && t('journey.left', { place: leftAt(stopId, leaves.at(-1)!) }),
    visits.some((v) => v.skip) && t('journey.skip', { button: t('kids.offer.skip') }),
    replays > 0 && t('journey.replays', { count: replays }),
  ].filter((fact) => fact !== false)

  return (
    <div className="flex flex-col gap-4 border-t border-slate-800 px-4 py-4 text-sm text-slate-300">
      {reason && (
        <p className="text-base text-slate-100">
          {t(`journey.reason.${reason}`)} {tooEasy && t('journey.tooEasy')}
        </p>
      )}
      <Hint report={report} />
      {facts.length > 0 && (
        <ul className="flex flex-col gap-1">
          {facts.map((fact) => (
            <li key={fact}>{fact}</li>
          ))}
        </ul>
      )}
      {hard.map((q) => (
        <section key={q.id} className="flex flex-col gap-2">
          <h2 className="font-semibold text-slate-100">{questionName(stopId, q.id)}</h2>
          <p>
            {[
              q.wrongs > 0 && t('journey.wrongs', { count: q.wrongs }),
              q.hints > 0 && t('journey.hints', { count: q.hints }),
              q.firstMs !== null &&
                t('journey.firstAnswer', { count: formatNumber(Math.round(q.firstMs / 1000)) }),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          {q.tries.length > 0 && (
            <ul className="grid max-w-md grid-cols-3 gap-3">
              {different(q.tries).map((tried) => (
                <li key={`${tried.board} ${tried.move}`}>
                  <Tried stopId={stopId} id={q.id} tried={tried} />
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
      {others > 0 && (
        <p>
          {hard.length > 0
            ? t('journey.others', { count: others })
            : t('journey.allRight', { count: others })}
        </p>
      )}
    </div>
  )
}

/** What may be behind it, one question to ask and one position to set up. */
function Hint({ report }: { report: StopReport }) {
  const advice = adviceFor(report)
  if (!advice) return null
  const { slip, example } = advice
  const code = adviceCode(report.stopId, advice)
  return (
    <section className="flex flex-col gap-2 rounded-lg bg-slate-800/60 p-4 text-base">
      <p className="text-slate-100">{t(`journey.see.${slip}`)}</p>
      <p>{t('journey.advice.ask', { question: t(`journey.try.${slip}`) })}</p>
      {example && (
        <figure className="flex flex-col gap-2">
          <figcaption>{t('journey.advice.board')}</figcaption>
          <div className="max-w-64">
            <MiniBoard
              fen={example.tried.board}
              orientation="white"
              lights={example.tried.lights}
            />
          </div>
        </figure>
      )}
      {code && (
        <a
          href={routeHref(lookAt(code))}
          className="self-start rounded-lg border border-slate-600 px-4 py-2.5 font-semibold text-slate-100 hover:border-slate-400"
        >
          {t('journey.advice.open')}
        </a>
      )}
    </section>
  )
}

/** The same mistake twice is shown once. */
const different = (tries: readonly WrongTry[]): WrongTry[] =>
  [...new Map(tries.map((tried) => [`${tried.board} ${tried.move}`, tried])).values()].slice(
    0,
    MAX_BOARDS,
  )

/** The position and the move that was tried in it. */
function Tried({ stopId, id, tried }: { stopId: string; id: string; tried: WrongTry }) {
  const text = triedText(stopId, id, tried.move)
  return (
    <figure className="flex flex-col gap-1" aria-label={`${questionName(stopId, id)}: ${text}`}>
      <MiniBoard
        fen={tried.board}
        orientation="white"
        lights={tried.lights}
        {...(tried.move === 'over' ? {} : { move: tried.move })}
      />
      <figcaption className="text-xs text-slate-400">{text}</figcaption>
    </figure>
  )
}
