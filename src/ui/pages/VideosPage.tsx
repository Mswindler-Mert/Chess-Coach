import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { normalizeUsername } from '../../core/api/username'
import { compileVideoLesson, lessonProgressId, roleColor } from '../../core/lessons/compile'
import {
  countsForReview,
  defaultRole,
  NEW_LESSON_DAYS,
  roleAttempt,
  startedLessons,
} from '../../core/lessons/progress'
import type { LessonGame, RangedMatches } from '../../core/lessons/match'
import type { LessonIndexEntry, LessonRole, VideoLesson } from '../../core/lessons/types'
import { lessonRequestUrl, videoIdFromLink } from '../../core/lessons/videos'
import { opponentOf } from '../../core/games/model'
import { intervalDays, recordAttempt, type PuzzleProgress } from '../../core/training/leitner'
import { loadLessonMatches } from '../../db/lessonMatches'
import { LESSON_PROGRESS_KEY, loadLesson, loadLessonIndex } from '../../db/lessons'
import { getGuideProgress } from '../../db/openings'
import { listPuzzleProgress, savePuzzleProgress } from '../../db/puzzles'
import { t } from '../../i18n'
import { formatDate } from '../format'
import { localText, SOUNDNESS_STYLES } from '../lessonStyles'
import { MiniBoard } from '../MiniBoard'
import { LessonGames } from '../LessonGames'
import { OpeningTrainer, type LineResult } from '../OpeningTrainer'
import { navigate, routeHref } from '../router'

const ROLES: readonly LessonRole[] = ['refute', 'attack']
const TRAINER_ID = 'lesson-trainer'

export function VideosPage({
  username: rawUsername,
  lessonId,
  role,
}: {
  username: string
  lessonId: string | null
  role: LessonRole | null
}) {
  // Retrying after a failed load mounts the page again.
  const [attempt, setAttempt] = useState(0)
  const retry = () => setAttempt((n) => n + 1)
  const username = normalizeUsername(rawUsername)
  if (!username) return <p className="text-rose-400">{t('home.username.invalid')}</p>
  return lessonId ? (
    <LessonDetail
      key={`${lessonId}:${attempt}`}
      username={username}
      id={lessonId}
      role={role}
      onRetry={retry}
    />
  ) : (
    <LessonList key={attempt} username={username} onRetry={retry} />
  )
}

function LoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-rose-300">{t('lessons.error')}</p>
      <button
        type="button"
        onClick={onRetry}
        className="min-h-11 rounded-xl border border-slate-600 px-4 text-sm font-semibold text-slate-200 hover:border-emerald-400"
      >
        {t('lessons.retry')}
      </button>
    </div>
  )
}

interface ListData {
  lessons: LessonIndexEntry[]
  started: Set<string>
  progress: Map<string, PuzzleProgress>
}

function LessonList({ username, onRetry }: { username: string; onRetry: () => void }) {
  const [now] = useState(() => Date.now())
  const [data, setData] = useState<ListData | 'error' | null>(null)
  const [matches, setMatches] = useState<Map<string, RangedMatches>>(new Map())

  useEffect(() => {
    let active = true
    Promise.all([
      loadLessonIndex(),
      getGuideProgress(LESSON_PROGRESS_KEY),
      listPuzzleProgress(username),
    ]).then(
      ([lessons, lines, progress]) => {
        if (!active) return
        setData({ lessons, progress, started: startedLessons(Object.keys(lines), progress) })
        // The cards do not wait for the user's games.
        void loadLessonMatches(username, lessons, now).then((found) => {
          if (active) setMatches(found)
        })
      },
      () => {
        if (active) setData('error')
      },
    )
    return () => {
      active = false
    }
  }, [username, now])

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight">{t('lessons.title')}</h1>
        <p className="max-w-2xl text-sm text-slate-300">{t('lessons.intro')}</p>
      </header>
      {data === null ? (
        <p className="text-slate-400">{t('app.loading')}</p>
      ) : data === 'error' ? (
        <LoadError onRetry={onRetry} />
      ) : data.lessons.length === 0 ? (
        <p className="text-slate-400">{t('lessons.empty')}</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {data.lessons.map((lesson) => (
            <li key={lesson.id}>
              <LessonCard
                username={username}
                lesson={lesson}
                data={data}
                matches={matches.get(lesson.id)}
                now={now}
              />
            </li>
          ))}
        </ul>
      )}
      <LessonRequest />
    </div>
  )
}

/** Paste a YouTube link: opens a prefilled GitHub issue, which starts the lesson workflow. */
function LessonRequest() {
  const [link, setLink] = useState('')
  const [invalid, setInvalid] = useState(false)

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    const id = videoIdFromLink(link)
    setInvalid(id === null)
    if (id) window.open(lessonRequestUrl(id), '_blank', 'noopener,noreferrer')
  }

  return (
    <details className="rounded-xl border border-slate-800 bg-slate-900 p-4 text-sm">
      <summary className="cursor-pointer font-semibold select-none">
        {t('lessons.request.title')}
      </summary>
      <form onSubmit={onSubmit} className="mt-3 flex flex-col gap-3">
        <p className="text-slate-400">{t('lessons.request.intro')}</p>
        <div className="flex flex-wrap gap-2">
          <input
            value={link}
            onChange={(e) => {
              setLink(e.target.value)
              setInvalid(false)
            }}
            inputMode="url"
            autoComplete="off"
            placeholder="https://youtu.be/…"
            aria-label={t('lessons.request.label')}
            aria-invalid={invalid}
            className="min-h-10 min-w-0 flex-1 basis-56 rounded-lg border border-slate-600 bg-slate-950 px-3"
          />
          <button
            type="submit"
            className="min-h-10 rounded-lg bg-emerald-600 px-4 font-semibold text-white hover:bg-emerald-500"
          >
            {t('lessons.request.send')}
          </button>
        </div>
        {invalid && (
          <p className="text-rose-400" role="alert">
            {t('lessons.request.invalid')}
          </p>
        )}
      </form>
    </details>
  )
}

function LessonCard({
  username,
  lesson,
  data,
  matches,
  now,
}: {
  username: string
  lesson: LessonIndexEntry
  data: ListData
  matches: RangedMatches | undefined
  now: number
}) {
  const due = ROLES.some((role) => {
    const progress = data.progress.get(lessonProgressId(lesson.id, role))
    return progress !== undefined && progress.dueAt <= now
  })
  const started = data.started.has(lesson.id)
  const isNew = !started && now - Date.parse(lesson.addedAt) < NEW_LESSON_DAYS * 24 * 60 * 60 * 1000
  const status = due ? 'due' : started ? 'started' : isNew ? 'new' : null
  return (
    <a
      href={routeHref({ name: 'videos', username, lesson: lesson.id })}
      className="flex h-full gap-4 rounded-2xl border border-slate-800 bg-slate-900/90 p-4 transition-colors hover:border-red-400/60"
    >
      <span className="w-28 shrink-0">
        <MiniBoard
          fen={lesson.entryFen}
          orientation={roleColor(lesson.trapSide, defaultRole(lesson.soundness))}
        />
      </span>
      <span className="flex min-w-0 flex-col gap-1.5">
        <span className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
          <span className={`rounded-md border px-2 py-0.5 ${SOUNDNESS_STYLES[lesson.soundness]}`}>
            {t(`lessons.soundness.${lesson.soundness}`)}
          </span>
          {status && (
            <span
              className={`rounded-md px-2 py-0.5 ${
                status === 'started' ? 'bg-slate-800 text-slate-300' : 'bg-red-500/20 text-red-200'
              }`}
            >
              {t(`lessons.${status}`)}
            </span>
          )}
        </span>
        <span className="text-base leading-snug font-semibold text-white">
          {localText(lesson.title)}
        </span>
        <span className="text-xs text-slate-400">{localText(lesson.opening)}</span>
        {matches && matches.counts.refute.entered > 0 && (
          <span className="text-xs font-semibold text-red-200">
            {t('lessons.card.met', {
              entered: matches.counts.refute.entered,
              fell: matches.counts.refute.fell,
            })}
          </span>
        )}
        <span className="mt-auto text-xs text-slate-400">
          {t('lessons.trapBy', { color: t(`color.${lesson.trapSide}`) })} ·{' '}
          {lesson.channel ?? t('lessons.classic')}
        </span>
      </span>
    </a>
  )
}

function LessonDetail({
  username,
  id,
  role: routeRole,
  onRetry,
}: {
  username: string
  id: string
  role: LessonRole | null
  onRetry: () => void
}) {
  const [loaded, setLoaded] = useState<
    { lesson: VideoLesson; progress: Map<string, PuzzleProgress> } | 'error' | null
  >(null)
  const [ownGame, setOwnGame] = useState<{ match: LessonGame; run: number } | null>(null)

  useEffect(() => {
    let active = true
    Promise.all([loadLesson(id), listPuzzleProgress(username)]).then(
      ([lesson, progress]) => {
        if (active) setLoaded({ lesson, progress })
      },
      () => {
        if (active) setLoaded('error')
      },
    )
    return () => {
      active = false
    }
  }, [id, username])

  const back = (
    <a
      href={routeHref({ name: 'videos', username })}
      className="self-start text-sm font-medium text-emerald-400 hover:underline"
    >
      ← {t('lessons.back')}
    </a>
  )
  if (loaded === null || loaded === 'error') {
    return (
      <div className="flex flex-col gap-4">
        {back}
        {loaded === null ? (
          <p className="text-slate-400">{t('app.loading')}</p>
        ) : (
          <LoadError onRetry={onRetry} />
        )}
      </div>
    )
  }
  const { lesson, progress } = loaded
  const startFromGame = (match: LessonGame) => {
    setOwnGame({ match, run: (ownGame?.run ?? 0) + 1 })
    document.getElementById(TRAINER_ID)?.scrollIntoView({ behavior: 'smooth' })
  }
  const role = routeRole ?? defaultRole(lesson.soundness)
  return (
    <div className="flex flex-col gap-5">
      {back}
      <LessonHeader lesson={lesson} />
      <RolePicker username={username} lesson={lesson} role={role} />
      <LessonGames username={username} lesson={lesson} role={role} onStart={startFromGame} />
      <RoleTrainer
        key={`${role}:${ownGame?.match.role === role ? ownGame.run : 0}`}
        ownGame={ownGame?.match.role === role ? ownGame.match : null}
        onFullLesson={() => setOwnGame(null)}
        username={username}
        lesson={lesson}
        role={role}
        progress={progress.get(lessonProgressId(lesson.id, role))}
        onProgress={(next) =>
          setLoaded({ lesson, progress: new Map(progress).set(next.puzzleId, next) })
        }
      />
    </div>
  )
}

function LessonHeader({ lesson }: { lesson: VideoLesson }) {
  const { video, verification } = lesson
  const seconds = lesson.setup.at(-1)?.timestampSec
  return (
    <header className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight">{localText(lesson.title)}</h1>
        <p className="text-sm text-slate-300">{localText(lesson.opening)}</p>
      </div>
      <section
        className={`flex flex-col gap-2 rounded-2xl border px-4 py-3 text-sm ${SOUNDNESS_STYLES[lesson.soundness]}`}
      >
        <p>
          <strong>{t(`lessons.soundness.${lesson.soundness}`)}.</strong>{' '}
          {t(`lessons.soundness.${lesson.soundness}.text`)}
        </p>
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-300">
          {video ? (
            <>
              <a
                href={`https://www.youtube.com/watch?v=${video.id}${seconds ? `&t=${seconds}` : ''}`}
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-red-300 hover:underline"
              >
                ▶ {t('lessons.video.open', { title: video.title })} ↗
              </a>
              <span>{t('lessons.video.channel', { channel: video.channel })}</span>
            </>
          ) : (
            <span>{t('lessons.classic')}</span>
          )}
          <span>
            {t('lessons.checked', { engine: verification.engine, depth: verification.depth })}
          </span>
        </p>
      </section>
    </header>
  )
}

function RolePicker({
  username,
  lesson,
  role,
}: {
  username: string
  lesson: VideoLesson
  role: LessonRole
}) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {ROLES.map((option) => {
        const active = option === role
        return (
          <button
            key={option}
            type="button"
            aria-pressed={active}
            onClick={() => navigate({ name: 'videos', username, lesson: lesson.id, role: option })}
            className={`flex min-h-16 flex-col gap-0.5 rounded-xl border p-3 text-left transition-colors ${
              active
                ? 'border-emerald-500 bg-emerald-600/15 text-white'
                : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-600'
            }`}
          >
            <span className="flex flex-wrap items-center gap-2 text-base font-semibold">
              {option === 'refute' ? '🛡️' : '🎣'} {t(`lessons.role.${option}`)}
              {option === 'refute' && lesson.soundness !== 'sound' && (
                <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
                  {t('lessons.role.recommended')}
                </span>
              )}
            </span>
            <span className="text-xs text-slate-400">
              {t(`lessons.role.${option}As`, {
                color: t(`color.${roleColor(lesson.trapSide, option)}`),
              })}
            </span>
          </button>
        )
      })}
    </div>
  )
}

/** The trainer for one role, plus its place in the review schedule. */
function RoleTrainer({
  username,
  lesson,
  role,
  progress,
  onProgress,
  ownGame,
  onFullLesson,
}: {
  username: string
  lesson: VideoLesson
  role: LessonRole
  progress: PuzzleProgress | undefined
  onProgress: (next: PuzzleProgress) => void
  /** Set when practising from the position of one of the user's games. */
  ownGame: LessonGame | null
  onFullLesson: () => void
}) {
  const guide = useMemo(
    () => compileVideoLesson(lesson, { fromEntry: ownGame !== null })[role],
    [lesson, role, ownGame],
  )
  // Only the state at the start decides the mode; saving a result must not switch it.
  const [startMode] = useState<LineResult['mode']>(progress || ownGame ? 'practice' : 'learn')
  // Open the line about the very move they had to find in that game.
  const ownLine =
    ownGame && role === 'refute'
      ? lesson.refute.find((b) => (b.fromPly ?? lesson.setup.length) === ownGame.decisionPly)
      : undefined
  const [solved, setSolved] = useState<ReadonlySet<string>>(new Set())
  const [practised, setPractised] = useState(false)

  function onLineResult({ lineId, mode, clean }: LineResult) {
    // With the arrow on the board nothing was recalled, so guided runs do not touch the schedule.
    if (mode !== 'practice') return
    setPractised(true)
    const attempt = roleAttempt(
      guide.lines.map((l) => l.id),
      solved,
      lineId,
      clean,
    )
    setSolved(attempt.solved)
    const now = Date.now()
    if (attempt.result === null || !countsForReview(progress, attempt.result, now)) return
    const puzzleId = lessonProgressId(lesson.id, role)
    const next = recordAttempt(progress, { puzzleId, username }, attempt.result, now)
    onProgress(next)
    void savePuzzleProgress(next)
  }

  return (
    <div id={TRAINER_ID} className="flex scroll-mt-4 flex-col gap-4">
      {ownGame && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-600/60 bg-sky-950/35 px-4 py-3 text-sm text-sky-100">
          <p>
            {t('lessons.games.from', {
              opponent: opponentOf(ownGame.game).username,
              date: formatDate(ownGame.game.endTime),
            })}
          </p>
          <button
            type="button"
            onClick={onFullLesson}
            className="font-semibold text-sky-300 hover:underline"
          >
            {t('lessons.games.full')}
          </button>
        </div>
      )}
      {practised && (
        <p role="status" className="text-sm text-slate-300">
          🔁{' '}
          {progress && solved.size === 0
            ? t('lessons.review.saved', { days: intervalDays(progress.box) })
            : t('lessons.review.more')}
        </p>
      )}
      <OpeningTrainer
        initialGuideId={guide.id}
        initialLineId={ownLine?.id ?? null}
        guides={[guide]}
        progressKey={LESSON_PROGRESS_KEY}
        embedded
        variationsText={t('lessons.lines')}
        offbookText={t('lessons.rule')}
        initialMode={startMode}
        onLineResult={onLineResult}
      />
    </div>
  )
}
