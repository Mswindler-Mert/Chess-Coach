import { useEffect, useMemo, useState } from 'react'
import { normalizeUsername } from '../../core/api/username'
import {
  compilePlan,
  compileVideoLesson,
  lessonProgressId,
  partColor,
  roleColor,
} from '../../core/lessons/compile'
import {
  countsForReview,
  defaultPart,
  defaultRole,
  NEW_LESSON_DAYS,
  partsOf,
  roleAttempt,
  startedLessons,
} from '../../core/lessons/progress'
import type { LessonGame, RangedMatches } from '../../core/lessons/match'
import {
  isPlan,
  type Lesson,
  type LessonEntry,
  type LessonIndexEntry,
  type LessonRole,
  type PlanLesson,
  type VideoLesson,
} from '../../core/lessons/types'
import type { OpeningGuide } from '../../core/openings/guides'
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
import { LessonRequest } from '../LessonRequest'
import { OpeningTrainer, type LineResult } from '../OpeningTrainer'
import { navigate, routeHref } from '../router'

const ROLES: readonly LessonRole[] = ['refute', 'attack']
const TRAINER_ID = 'lesson-trainer'

export function VideosPage({
  username: rawUsername,
  lessonId,
  role,
  request,
}: {
  username: string
  lessonId: string | null
  role: LessonRole | null
  /** Video to ask a lesson for, from the share sheet. */
  request: string | null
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
    <LessonList key={attempt} username={username} request={request} onRetry={retry} />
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
  lessons: LessonEntry[]
  started: Set<string>
  progress: Map<string, PuzzleProgress>
}

function LessonList({
  username,
  request,
  onRetry,
}: {
  username: string
  request: string | null
  onRetry: () => void
}) {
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
        const traps = lessons.filter((lesson): lesson is LessonIndexEntry => !isPlan(lesson))
        void loadLessonMatches(username, traps, now).then((found) => {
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

  const form = (
    <LessonRequest
      username={username}
      videoId={request}
      lessons={data && data !== 'error' ? data.lessons : []}
    />
  )

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold tracking-tight">{t('lessons.title')}</h1>
        <p className="max-w-2xl text-sm text-slate-300">{t('lessons.intro')}</p>
      </header>
      {request && form}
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
      {!request && form}
    </div>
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
  lesson: LessonEntry
  data: ListData
  matches: RangedMatches | undefined
  now: number
}) {
  const due = partsOf(lesson).some((part) => {
    const progress = data.progress.get(lessonProgressId(lesson.id, part))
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
        <MiniBoard fen={lesson.entryFen} orientation={partColor(lesson, defaultPart(lesson))} />
      </span>
      <span className="flex min-w-0 flex-col gap-1.5">
        <span className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
          <span className="rounded-md border border-slate-600 px-2 py-0.5 text-slate-200">
            {t(isPlan(lesson) ? 'lessons.kind.plan' : 'lessons.kind.trap')}
          </span>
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
          {isPlan(lesson)
            ? t('openings.guide.playAs', { color: t(`color.${lesson.side}`) })
            : t('lessons.trapBy', { color: t(`color.${lesson.trapSide}`) })}{' '}
          · {lesson.channel ?? t('lessons.classic')}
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
    { lesson: Lesson; progress: Map<string, PuzzleProgress> } | 'error' | null
  >(null)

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
  const review: ReviewState = {
    username,
    progress,
    onProgress: (next) =>
      setLoaded({ lesson, progress: new Map(progress).set(next.puzzleId, next) }),
  }
  return (
    <div className="flex flex-col gap-5">
      {back}
      <LessonHeader lesson={lesson} />
      {isPlan(lesson) ? (
        <PlanDetail lesson={lesson} review={review} />
      ) : (
        <TrapDetail
          lesson={lesson}
          role={routeRole ?? defaultRole(lesson.soundness)}
          review={review}
        />
      )}
    </div>
  )
}

interface ReviewState {
  username: string
  progress: ReadonlyMap<string, PuzzleProgress>
  onProgress: (next: PuzzleProgress) => void
}

function PlanDetail({ lesson, review }: { lesson: PlanLesson; review: ReviewState }) {
  const guide = useMemo(() => compilePlan(lesson), [lesson])
  const puzzleId = lessonProgressId(lesson.id, 'plan')
  return (
    <LessonTrainer
      guide={guide}
      puzzleId={puzzleId}
      username={review.username}
      progress={review.progress.get(puzzleId)}
      onProgress={review.onProgress}
    />
  )
}

function TrapDetail({
  lesson,
  role,
  review,
}: {
  lesson: VideoLesson
  role: LessonRole
  review: ReviewState
}) {
  const { username, progress, onProgress } = review
  const [started, setStarted] = useState<{ match: LessonGame; run: number } | null>(null)
  const ownGame = started?.match.role === role ? started.match : null
  const guide = useMemo(
    () => compileVideoLesson(lesson, { fromEntry: ownGame !== null })[role],
    [lesson, role, ownGame],
  )
  // Open the line about the very move they had to find in that game.
  const ownLine =
    ownGame && role === 'refute'
      ? lesson.refute.find((b) => (b.fromPly ?? lesson.setup.length) === ownGame.decisionPly)
      : undefined
  const startFromGame = (match: LessonGame) => {
    setStarted({ match, run: (started?.run ?? 0) + 1 })
    document.getElementById(TRAINER_ID)?.scrollIntoView({ behavior: 'smooth' })
  }
  return (
    <>
      <RolePicker username={username} lesson={lesson} role={role} />
      <LessonGames username={username} lesson={lesson} role={role} onStart={startFromGame} />
      <LessonTrainer
        key={`${role}:${ownGame ? started?.run : 0}`}
        guide={guide}
        puzzleId={lessonProgressId(lesson.id, role)}
        username={username}
        progress={progress.get(lessonProgressId(lesson.id, role))}
        onProgress={onProgress}
        ownGame={ownGame}
        initialLineId={ownLine?.id}
        onFullLesson={() => setStarted(null)}
      />
    </>
  )
}

function LessonHeader({ lesson }: { lesson: Lesson }) {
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
          {isPlan(lesson)
            ? t(lesson.soundness === 'sound' ? 'lessons.plan.sound' : 'lessons.plan.risky')
            : t(`lessons.soundness.${lesson.soundness}.text`)}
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

/** The trainer for one part of a lesson, plus its place in the review schedule. */
function LessonTrainer({
  guide,
  puzzleId,
  username,
  progress,
  onProgress,
  ownGame = null,
  initialLineId = null,
  onFullLesson,
}: {
  guide: OpeningGuide
  puzzleId: string
  username: string
  progress: PuzzleProgress | undefined
  onProgress: (next: PuzzleProgress) => void
  /** Set when practising from the position of one of the user's games. */
  ownGame?: LessonGame | null
  initialLineId?: string | null
  onFullLesson?: () => void
}) {
  // Only the state at the start decides the mode; saving a result must not switch it.
  const [startMode] = useState<LineResult['mode']>(progress || ownGame ? 'practice' : 'learn')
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
        initialLineId={initialLineId}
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
